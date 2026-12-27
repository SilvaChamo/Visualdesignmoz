// Ligação da fila de envio à base de dados, ao correio do servidor e ao serviço externo. As regras estão em fila-de-envio.ts.
import { spawn } from 'node:child_process';
import { createPublicKey } from 'node:crypto';
import { Resolver } from 'node:dns/promises';
import { closeSync, constants, existsSync, fstatSync, openSync, readdirSync, readFileSync, readlinkSync, readSync, statSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import nodemailer from 'nodemailer';
import { isBrevoApiConfigured, listBrevoEvents, sendBrevoTransactionalEmail } from '@/lib/brevo-mail';
import { cacheService } from '@/lib/cache-service';
import {
  accountDailyLimit, allowance, campaignStatus, dailyLimit, DKIM_HEADERS, HOURLY_LIMIT, isDeadAddress, isEmail, parseDsn,
  parseMailLog, pickFairly, PostponeError, processQueue, RELAY_DAILY_DEFAULT, routeFor, senderDnsProblem, unsubscribeHeaders,
  unsubscribeUrl, withUnsubscribeFooter,
  type Counts, type Dns, type QueueRow, type QueueStore,
} from '@/lib/fila-de-envio';

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL || '', process.env.SUPABASE_SERVICE_ROLE_KEY || '');

// Nunca usar VERCEL_URL — geraria links visualdesigne-*.vercel.app no email.
const SITE_ORIGIN = (process.env.NEXT_PUBLIC_SITE_URL || 'https://visualdesignmoz.com').replace(/\/$/, '');
const MAIL_HOSTNAME = process.env.MAIL_SERVER_HOSTNAME || 'host.visualdesignmoz.com';
const DOMAINS_DIR = '/etc/exim4/domains';
const MAIL_LOGS = ['/var/log/exim4/mainlog.1', '/var/log/exim4/mainlog'];
/** A fila só se processa no servidor: o projecto local usa a mesma base de dados e não pode enviar nem marcar nada. */
const ON_SERVER = existsSync(DOMAINS_DIR);

const relayCap = () => {
  const n = Number(process.env.MAIL_RELAY_DAILY_CAP || RELAY_DAILY_DEFAULT);
  return Number.isFinite(n) && n >= 0 ? n : RELAY_DAILY_DEFAULT;
};

const chunks = <T,>(list: T[], size: number) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

function check<T extends { error: { message: string } | null }>(res: T): T {
  if (res.error) throw new Error(res.error.message);
  return res;
}

/** Todas as linhas de uma consulta: a base de dados corta cada resposta (1000 por omissão). */
export async function allRows<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (;;) {
    const { data } = check(await page(out.length, out.length + 999));
    if (!data?.length) return out;
    out.push(...data);
  }
}

// ---------- domínio remetente ----------

const resolver = new Resolver({ timeout: 5000, tries: 2 });
const none = (e: NodeJS.ErrnoException): string[] => {
  if (e.code === 'ENOTFOUND' || e.code === 'ENODATA') return [];
  throw e;
};
const dns: Dns = {
  txt: (n) => resolver.resolveTxt(n).then((r) => r.map((parts) => parts.join(''))).catch(none),
  a: (n) => resolver.resolve4(n).catch(none),
  mx: (n) => resolver.resolveMx(n).then((r) => r.map((m) => m.exchange)).catch(none),
};

/** A conta do servidor a que pertence o e-mail de um domínio. */
export function ownerOf(domain: string): string {
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain)) return '';
  try {
    return /^\/home\/([a-z0-9_.-]+)\/conf\/mail\//i.exec(readlinkSync(`${DOMAINS_DIR}/${domain}`))?.[1] || '';
  } catch {
    return '';
  }
}

function accountPackage(owner: string): string {
  try {
    return /^PACKAGE='([^']*)'/m.exec(readFileSync(`/usr/local/hestia/data/users/${owner}/user.conf`, 'utf8'))?.[1] || '';
  } catch {
    return ''; // desconhecido: vale o limite mais baixo dos planos com Mail Marketing
  }
}

/** O remetente tem caixa (ou reencaminhamento) neste servidor? Sem isso as devoluções perdem-se. */
function hasMailbox(address: string): boolean {
  const [local, domain] = address.split('@');
  return ['passwd', 'aliases'].some((file) => {
    try {
      return readFileSync(`${DOMAINS_DIR}/${domain}/${file}`, 'utf8').split('\n').some((line) => {
        const name = line.split(':')[0].trim().toLowerCase();
        return name === local || name === address;
      });
    } catch {
      return false;
    }
  });
}

type SenderDomain = { problem: string } | { problem: null; owner: string; selector: string; privateKey: string };
const domainCache = new Map<string, { until: number; value: SenderDomain }>();

async function readSenderDomain(domain: string): Promise<SenderDomain> {
  if (!ON_SERVER) return { problem: 'O envio de campanhas só funciona no site online.' };
  const dir = `${DOMAINS_DIR}/${domain}`;
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain) || !existsSync(`${dir}/dkim.pem`)) {
    return { problem: `O e-mail de ${domain} não está neste servidor.` };
  }
  // a mensagem entrega-se com a conta dona do domínio, para passar pelo travão do servidor (o root está isento)
  const owner = ownerOf(domain);
  if (!owner || owner === 'root') return { problem: `Não foi possível saber a que conta pertence ${domain}.` };
  const privateKey = readFileSync(`${dir}/dkim.pem`, 'utf8');
  const publicKey = createPublicKey(privateKey).export({ type: 'spki', format: 'der' }).toString('base64');
  const selector = (existsSync(`${dir}/selector`) && /selector:?\s*([A-Za-z0-9._-]+)/.exec(readFileSync(`${dir}/selector`, 'utf8'))?.[1]) || 'mail';
  const [ip] = await dns.a(MAIL_HOSTNAME);
  if (!ip) return { problem: 'Não foi possível saber o endereço do servidor.' };
  const problem = await senderDnsProblem({ domain, selector, publicKey, ip }, dns);
  return problem ? { problem } : { problem: null, owner, selector, privateKey };
}

export async function checkSenderDomain(domain: string): Promise<SenderDomain> {
  const hit = domainCache.get(domain);
  if (hit && hit.until > Date.now()) return hit.value;
  const value = await readSenderDomain(domain).catch((): SenderDomain => ({ problem: `Não foi possível verificar o DNS de ${domain}.` }));
  domainCache.set(domain, { until: Date.now() + (value.problem ? 5 : 60) * 60_000, value });
  return value;
}

// ---------- envio ----------

type Campaign = { subject: string; content_html: string; target_audiences: Record<string, unknown> | null };

// O conteúdo composto no painel pode ter imagens/links por caminho relativo (ex.: /assets/logo.png): um cliente de e-mail não
// tem «origem» para os resolver. E o espaço «[O seu logótipo aqui]» do editor não pode sair num e-mail real.
const prepareHtml = (html: string) =>
  html
    .replace(/<span[^>]*>\s*\[O seu logótipo aqui\]\s*<\/span>/g, '')
    .replace(/((?:src|href)=["'])\/(?!\/)/g, `$1${SITE_ORIGIN}/`);

function parts(row: QueueRow, campaign: Campaign) {
  const meta = campaign.target_audiences || {};
  const address = String(meta.senderEmail || '');
  if (!isEmail(address) || address.split('@')[1] !== row.domain) throw new PostponeError('Remetente da campanha inválido.');
  const name = String(meta.senderName || row.domain).replace(/[\r\n"<>]/g, ' ').trim() || row.domain;
  const url = unsubscribeUrl(SITE_ORIGIN, row.id);
  const pixel = `<img src="${SITE_ORIGIN}/api/mailmarketing-abriu?id=${row.id}" width="1" height="1" alt="">`;
  return { address, name, html: withUnsubscribeFooter(prepareHtml(campaign.content_html) + pixel, url), headers: unsubscribeHeaders(url) };
}

/** Entrega ao correio do servidor, como o dono do domínio. */
function deliver(owner: string, address: string, to: string, message: Buffer) {
  return new Promise<void>((resolve, reject) => {
    // sem shell e sem as variáveis do site (têm chaves)
    const child = spawn('/usr/sbin/runuser', ['-u', owner, '--', '/usr/sbin/sendmail', '-i', '-f', address, '--', to], {
      cwd: '/',
      env: { PATH: '/usr/sbin:/usr/bin:/bin', NODE_ENV: 'production' },
      stdio: ['pipe', 'ignore', 'pipe'],
      timeout: 60_000,
    });
    let stderr = '';
    child.stderr?.on('data', (d) => { stderr += d; });
    child.on('error', (e) => reject(new PostponeError(e.message)));
    child.stdin?.on('error', () => {}); // o código de saída diz o que falhou
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`O servidor recusou o envio: ${stderr.trim().slice(0, 200) || code}`))));
    child.stdin?.end(message);
  });
}

/** Resposta escrita no painel a um contacto, da caixa que a recebeu, assinada pelo domínio. */
export async function sendReply(address: string, to: string, subject: string, text: string, inReplyTo: string) {
  const domain = address.split('@')[1];
  const sender = await checkSenderDomain(domain);
  if (sender.problem !== null) throw new Error(sender.problem);
  const composer = nodemailer.createTransport({
    streamTransport: true,
    buffer: true,
    newline: 'unix',
    dkim: { domainName: domain, keySelector: sender.selector, privateKey: sender.privateKey, headerFieldNames: DKIM_HEADERS },
  });
  const { message } = await composer.sendMail({ from: address, to, subject, text, ...(inReplyTo ? { inReplyTo, references: inReplyTo } : {}), disableFileAccess: true, disableUrlAccess: true });
  await deliver(sender.owner, address, to, message as Buffer);
}

async function sendViaServer(row: QueueRow, campaign: Campaign): Promise<null> {
  const sender = await checkSenderDomain(row.domain);
  if (sender.problem !== null) throw new PostponeError(sender.problem);
  const { address, name, html, headers } = parts(row, campaign);
  const composer = nodemailer.createTransport({
    streamTransport: true,
    buffer: true,
    newline: 'unix',
    dkim: { domainName: row.domain, keySelector: sender.selector, privateKey: sender.privateKey, headerFieldNames: DKIM_HEADERS },
  });
  const { message } = await composer.sendMail({
    from: { name, address },
    to: row.email,
    subject: campaign.subject,
    html,
    messageId: `<vdq.${row.id}@${row.domain}>`,
    headers: Object.fromEntries(Object.entries(headers).map(([k, value]) => [k, { prepared: true, value }])),
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  await deliver(sender.owner, address, row.email, message as Buffer);
  return null;
}

async function sendViaRelay(row: QueueRow, campaign: Campaign): Promise<string | null> {
  if (!isBrevoApiConfigured()) throw new PostponeError('Serviço externo de envio por configurar.');
  const { address, name, html, headers } = parts(row, campaign);
  try {
    const { messageId } = await sendBrevoTransactionalEmail({ from: `${name} <${address}>`, to: row.email, subject: campaign.subject, html, headers });
    return messageId || null;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    // só um endereço recusado gasta tentativas; quota, chave ou domínio por autenticar esperam
    if (/(to|email|recipient)\b.{0,30}(not valid|invalid)|invalid.{0,20}(recipient|email)/i.test(message) && !/sender/i.test(message)) throw err;
    throw new PostponeError(message);
  }
}

// ---------- base de dados ----------

const now = () => new Date().toISOString();

async function setRow(id: string, values: Record<string, unknown>) {
  check(await db.from('email_queue').update(values).eq('id', id));
}

/** Meia-noite de hoje em Maputo (UTC+2 todo o ano). */
export function startOfToday(): string {
  const shift = 2 * 3600_000;
  return new Date(Math.floor((Date.now() + shift) / 86_400_000) * 86_400_000 - shift).toISOString();
}

/** Quantos a conta ainda pode enviar hoje, somando todos os seus domínios. */
async function accountRoom(account: string): Promise<number> {
  const domains = existsSync(DOMAINS_DIR) ? readdirSync(DOMAINS_DIR).filter((d) => ownerOf(d) === account) : [];
  const { count } = check(await db.from('email_queue').select('id', { count: 'exact', head: true })
    .in('domain', domains.length ? domains : [account]).gte('sent_at', startOfToday()));
  return Math.max(0, accountDailyLimit(accountPackage(account)) - (count || 0));
}

const store: QueueStore = {
  async counts() {
    return check(await db.rpc('email_queue_counts')).data as Counts;
  },
  async claim(route, limit) {
    // à vez: primeiro as campanhas servidas há mais tempo, um destinatário de cada; nenhuma conta passa o limite do seu plano
    const { data: campaigns } = check(await db.from('email_campaigns').select('id, target_audiences').in('status', ['waiting', 'sending']).order('updated_at', { ascending: true }).limit(200));
    const waiting: { account: string; ids: string[] }[] = [];
    const room = new Map<string, number>();
    for (const c of campaigns || []) {
      if (waiting.length >= limit) break;
      const domain = String((c.target_audiences as { domain?: string } | null)?.domain || '');
      const account = ownerOf(domain) || domain;
      if (!room.has(account)) room.set(account, await accountRoom(account));
      if (!room.get(account)) continue; // conta esgotada por hoje: não ocupa o lugar das outras
      const { data } = check(await db.from('email_queue').select('id').eq('campaign_id', c.id).eq('route', route).eq('status', 'pending')
        .lte('next_attempt_at', now()).order('created_at', { ascending: true }).limit(limit));
      if (data?.length) waiting.push({ account, ids: data.map((r) => r.id as string) });
    }
    const ids = pickFairly(waiting, limit, room);
    if (!ids.length) return [];
    const { data } = check(await db.from('email_queue').update({ status: 'sending', sent_at: now() }).in('id', ids).eq('status', 'pending')
      .select('id, campaign_id, email, domain, route, attempts'));
    return (data || []) as QueueRow[];
  },
  async isSuppressed(row) {
    const { count } = check(await db.from('email_suppressions').select('email', { count: 'exact', head: true }).eq('email', row.email).in('domain', ['*', row.domain]));
    return Boolean(count);
  },
  sent: (row, ref) => setRow(row.id, { status: 'sent', error: null, ...(ref ? { ref } : {}) }),
  skipped: (row) => setRow(row.id, { status: 'skipped', sent_at: null }),
  retry: (row, minutes, attempts, error) =>
    setRow(row.id, { status: 'pending', sent_at: null, attempts, error, next_attempt_at: new Date(Date.now() + minutes * 60_000).toISOString() }),
  failed: (row, attempts, error) => setRow(row.id, { status: 'failed', sent_at: null, attempts, error }),
};

/** Números reais da campanha, lidos da fila, para o histórico do painel. */
async function refreshCampaign(id: string) {
  const { data: campaign } = check(await db.from('email_campaigns').select('target_audiences').eq('id', id).maybeSingle());
  if (!campaign) return;
  const n = { pending: 0, sending: 0, sent: 0, failed: 0, bounced: 0, skipped: 0 };
  for (const status of Object.keys(n) as (keyof typeof n)[]) {
    n[status] = check(await db.from('email_queue').select('id', { count: 'exact', head: true }).eq('campaign_id', id).eq('status', status)).count || 0;
  }
  const status = campaignStatus(n);
  check(await db.from('email_campaigns').update({
    status,
    successful_sends: n.sent,
    failed_sends: n.failed + n.bounced,
    target_audiences: { ...(campaign.target_audiences as object), stats: n },
    sent_at: n.pending + n.sending ? null : now(),
    updated_at: now(),
  }).eq('id', id));
}

export async function suppress(email: string, domain: string, reason: 'unsubscribed' | 'bounced' | 'complaint') {
  check(await db.from('email_suppressions').upsert({ email: email.toLowerCase(), domain, reason }, { onConflict: 'email,domain', ignoreDuplicates: true }));
  cacheService.clearPattern('mailmarketing_subs_');
}

/** Endereços que já não recebem deste domínio (anularam ou foram devolvidos). */
export async function suppressedEmails(domain: string): Promise<Set<string>> {
  const rows = await allRows<{ email: string }>((from, to) =>
    db.from('email_suppressions').select('email').in('domain', ['*', domain]).order('email').range(from, to));
  return new Set(rows.map((r) => r.email));
}

// ---------- devoluções ----------

function tail(path: string, bytes = 4_000_000): string {
  if (!existsSync(path)) return '';
  const fd = openSync(path, 'r');
  try {
    const size = fstatSync(fd).size;
    const buffer = Buffer.alloc(Math.min(size, bytes));
    readSync(fd, buffer, 0, buffer.length, size - buffer.length);
    return buffer.toString('utf8');
  } finally {
    closeSync(fd);
  }
}

async function readServerBounces(touched: Set<string>) {
  const { accepted, failed } = parseMailLog(MAIL_LOGS.map((p) => tail(p)).join('\n'));
  // 1.º: guardar o número que o servidor deu a cada mensagem, para a reconhecer quando falhar dias depois
  const { data: unnumbered } = check(await db.from('email_queue').select('id').eq('route', 'server').eq('status', 'sent').is('ref', null)
    .gt('sent_at', new Date(Date.now() - 2 * 86_400_000).toISOString()).order('sent_at', { ascending: false }).limit(1000));
  for (const { id } of unnumbered || []) {
    const ref = accepted.get(id);
    if (ref) await setRow(id, { ref });
  }
  for (const group of chunks([...new Set(failed.map((f) => f.ref))], 100)) {
    const { data: rows } = check(await db.from('email_queue').select('id, campaign_id, email, domain, ref').eq('route', 'server').eq('status', 'sent').in('ref', group));
    for (const row of rows || []) {
      const failure = failed.find((f) => f.ref === row.ref && f.email === row.email);
      if (failure) await recordBounce(row, failure.reason, touched);
    }
  }
}

/** Uma falha confirmada: o endereço que não existe sai das listas. */
async function recordBounce(row: { id: string; email: string; campaign_id: string | null }, reason: string, touched: Set<string>) {
  const dead = isDeadAddress(reason);
  if (dead) await suppress(row.email, '*', 'bounced');
  await setRow(row.id, { status: dead ? 'bounced' : 'failed', error: reason.slice(0, 500) });
  if (row.campaign_id) touched.add(row.campaign_id);
}

/** O site corre como root e a caixa é da conta: nunca seguir atalhos que a conta lá ponha. */
export function readMessage(path: string, since: number) {
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    // o ficheiro aberto tem de ser mesmo o desse caminho (nenhuma pasta pelo meio é um atalho)
    if (readlinkSync(`/proc/self/fd/${fd}`) !== path) return null;
    const info = fstatSync(fd);
    if (!info.isFile() || info.nlink > 1 || info.mtimeMs < since || info.size > 500_000) return null;
    return { info, data: readFileSync(fd) };
  } finally {
    closeSync(fd);
  }
}

let lastMailboxRead = 0;
const readReports = new Set<string>(); // relatórios já tratados desde que o site arrancou

/** Devoluções que chegam mais tarde: ficam na caixa do remetente. Só se lê, nada se move nem se apaga. */
async function readMailboxBounces(touched: Set<string>) {
  if (Date.now() - lastMailboxRead < 10 * 60_000) return;
  lastMailboxRead = Date.now();
  const since = Date.now() - 7 * 86_400_000;
  const { data: campaigns } = check(await db.from('email_campaigns').select('target_audiences')
    .gt('updated_at', new Date(since - 7 * 86_400_000).toISOString()).order('updated_at', { ascending: false }).limit(500));
  const senders = new Set((campaigns || []).map((c) => String((c.target_audiences as { senderEmail?: string } | null)?.senderEmail || '')));
  for (const sender of senders) {
    const [local, domain] = sender.split('@');
    const owner = ownerOf(domain || '');
    if (!owner || !/^[a-z0-9_+-]+(\.[a-z0-9_+-]+)*$/.test(local)) continue;
    const box = `/home/${owner}/mail/${domain}/${local}`;
    if (!existsSync(box)) continue;
    const folders = ['', ...readdirSync(box).filter((f) => /^\.(junk|spam)$/i.test(f))];
    for (const dir of folders.flatMap((f) => ['new', 'cur'].map((s) => `${box}/${f ? `${f}/` : ''}${s}`))) {
      if (!existsSync(dir)) continue;
      for (const name of readdirSync(dir)) {
        const key = `${sender}/${name.split(':')[0]}`;
        if (readReports.has(key)) continue;
        try {
          const message = readMessage(`${dir}/${name}`, since);
          if (!message) continue;
          for (const report of parseDsn(message.data.toString('utf8'))) {
            const { data: row } = check(await db.from('email_queue').select('id, campaign_id, email, domain, status').eq('id', report.rowId).eq('route', 'server').maybeSingle());
            if (row && row.status === 'sent' && row.domain === domain && row.email === report.email) await recordBounce(row, report.reason, touched);
          }
          readReports.add(key);
        } catch (e) {
          console.error('[fila] relatório de entrega:', e instanceof Error ? e.message : e);
        }
      }
    }
  }
}

let lastRelayRead = 0;

async function readRelayBounces(touched: Set<string>) {
  if (!isBrevoApiConfigured() || Date.now() - lastRelayRead < 30 * 60_000) return;
  lastRelayRead = Date.now();
  for (const kind of ['hardBounces', 'invalid', 'spam', 'unsubscribed'] as const) {
    for (const event of await listBrevoEvents(kind)) {
      if (!event.messageId) continue;
      const { data: row } = check(await db.from('email_queue').select('id, campaign_id, email, domain, status').eq('route', 'relay').eq('ref', event.messageId).maybeSingle());
      if (!row || row.status !== 'sent') continue;
      if (kind === 'hardBounces' || kind === 'invalid') {
        await suppress(row.email, '*', 'bounced');
        await setRow(row.id, { status: 'bounced', error: event.reason || kind });
        if (row.campaign_id) touched.add(row.campaign_id);
      } else {
        await suppress(row.email, row.domain, kind === 'spam' ? 'complaint' : 'unsubscribed');
      }
    }
  }
}

// ---------- o que as rotas usam ----------

let running = false;

/** Uma passagem da fila (a tarefa do servidor chama-a de 2 em 2 minutos). O site corre num só processo, por isso o trinco chega. */
export async function runQueue() {
  if (!ON_SERVER) return { ran: false as const, reason: 'A fila só corre no site online.' };
  if (running) return { ran: false as const, reason: 'Já está a correr.' };
  running = true;
  try {
    const touched = new Set<string>();
    // reservados e nunca fechados (o site reiniciou a meio): não se repetem, para ninguém receber duas vezes
    const { data: stuck } = check(await db.from('email_queue').update({ status: 'failed', error: 'Interrompido a meio do envio; não se sabe se saiu.' })
      .eq('status', 'sending').lt('sent_at', new Date(Date.now() - 15 * 60_000).toISOString()).select('campaign_id'));
    for (const s of stuck || []) if (s.campaign_id) touched.add(s.campaign_id);
    await readServerBounces(touched).catch((e) => console.error('[fila] devoluções do servidor:', e.message));
    await readMailboxBounces(touched).catch((e) => console.error('[fila] devoluções nas caixas:', e.message));
    await readRelayBounces(touched).catch((e) => console.error('[fila] devoluções do serviço externo:', e.message));

    const cache = new Map<string, Campaign>();
    const result = await processQueue(store, async (row) => {
      let campaign = cache.get(row.campaign_id);
      if (!campaign) {
        const { data } = await db.from('email_campaigns').select('subject, content_html, target_audiences').eq('id', row.campaign_id).maybeSingle();
        if (!data) throw new PostponeError('Não foi possível ler a campanha.');
        campaign = data as Campaign;
        cache.set(row.campaign_id, campaign);
      }
      return row.route === 'relay' ? sendViaRelay(row, campaign) : sendViaServer(row, campaign);
    }, relayCap());

    for (const id of new Set([...touched, ...result.campaigns])) await refreshCampaign(id);
    if (touched.size || result.campaigns.size) cacheService.clearPattern('mailmarketing_camp_');
    return { ran: true as const, sent: result.sent, failed: result.failed, postponed: result.postponed, skipped: result.skipped };
  } finally {
    running = false;
  }
}

/** Erro de quem pede (domínio, lista vazia): a mensagem pode ir para o ecrã. */
export class EnqueueError extends Error {}

export async function enqueueCampaign(input: {
  subject: string; content: string; recipients: string[]; senderEmail: string; senderName: string; ownerEmail: string;
}) {
  const domain = input.senderEmail.split('@')[1];
  const sender = await checkSenderDomain(domain);
  if (sender.problem !== null) throw new EnqueueError(sender.problem);
  if (!hasMailbox(input.senderEmail)) {
    throw new EnqueueError(`O remetente ${input.senderEmail} não tem caixa de correio neste servidor, por isso as devoluções perdiam-se. Escolha outro.`);
  }
  const blocked = await suppressedEmails(domain);
  const list = input.recipients.filter((email) => !blocked.has(email));
  if (!list.length) throw new EnqueueError('Nenhum destinatário pode receber: todos anularam a subscrição ou foram devolvidos.');

  // «draft» até a fila estar completa; a tarefa só pega em «waiting» e «sending»
  const { data: campaign } = check(await db.from('email_campaigns').insert({
    subject: input.subject,
    content: input.content,
    content_html: input.content,
    status: 'draft',
    sender_email: input.ownerEmail,
    target_audiences: { domain, senderEmail: input.senderEmail, senderName: input.senderName },
    total_recipients: list.length,
    recipient_count: list.length,
    successful_sends: 0,
    failed_sends: 0,
  }).select('id').single());
  const id = campaign!.id as string;
  try {
    const microsoftDirect = process.env.MAIL_MICROSOFT_DIRECT === '1';
    for (const group of chunks(list, 500)) {
      check(await db.from('email_queue').insert(group.map((email) => ({ campaign_id: id, email, domain, route: routeFor(email, microsoftDirect) }))));
    }
    check(await db.from('email_campaigns').update({ status: 'waiting', updated_at: now() }).eq('id', id));
  } catch (err) {
    await db.from('email_queue').delete().eq('campaign_id', id);
    await db.from('email_campaigns').delete().eq('id', id);
    throw err;
  }
  cacheService.clearPattern('mailmarketing_camp_');
  return { id, queued: list.length, skipped: input.recipients.length - list.length };
}

/** Números reais para o painel (os tectos são do servidor inteiro). */
export async function queueStatus() {
  const counts = await store.counts();
  const day = counts.sendingDaysBefore + 1;
  const limit = dailyLimit(day);
  return {
    warmupDay: day,
    dailyLimit: limit,
    sentToday: counts.serverToday,
    remainingToday: Math.max(0, limit - counts.serverToday),
    hourlyLimit: HOURLY_LIMIT,
    sentLastHour: counts.serverLastHour,
    availableNow: allowance(counts, relayCap()).server,
    relayDailyLimit: relayCap(),
    relaySentToday: counts.relayToday,
  };
}

/** Anulação pedida pela ligação do e-mail: o identificador da linha é aleatório e só quem recebeu o conhece. */
export async function unsubscribeRow(id: string): Promise<boolean> {
  const { data: row } = check(await db.from('email_queue').select('email, domain').eq('id', id).maybeSingle());
  if (!row) return false;
  await suppress(row.email, row.domain, 'unsubscribed');
  return true;
}

export async function queueRowExists(id: string): Promise<boolean> {
  return Boolean(check(await db.from('email_queue').select('id', { count: 'exact', head: true }).eq('id', id)).count);
}
