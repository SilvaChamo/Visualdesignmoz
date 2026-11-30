// Fila de envio das campanhas: regras, agendador e leitura das devoluções. Sem base de dados nem servidor aqui,
// para tudo se testar com `npm test` e o envio interceptado. A ligação ao servidor está em fila-de-envio-servidor.ts.

/** Nunca mais de 100 por hora, no servidor inteiro (não por conta). */
export const HOURLY_LIMIT = 100;
/** Por passagem da tarefa (de 2 em 2 minutos): 90 por hora, folga para não disparar o travão do próprio servidor. */
export const PER_RUN = 3;
/** Tecto diário do serviço externo (Microsoft): o plano é partilhado com os e-mails do site e do painel. */
export const RELAY_DAILY_DEFAULT = 100;
/** Esperas entre tentativas, em minutos; esgotadas, o destinatário fica «falhado». */
export const RETRY_MINUTES = [15, 120, 720, 1440];

/** Aquecimento: a partir de que dia vale cada tecto diário do servidor. Depois dos 500 sobe pelos valores dos planos
 * (Silva, 01/12/2026) até ao que cabe num dia a 100 por hora. */
export const WARMUP_PHASES = [
  { day: 1, limit: 20 },
  { day: 2, limit: 50 },
  { day: 4, limit: 100 },
  { day: 8, limit: 250 },
  { day: 15, limit: 500 },
  { day: 22, limit: 1000 },
  { day: 29, limit: 24 * HOURLY_LIMIT },
];
/** A partir deste dia o aquecimento acabou. */
export const WARMUP_DONE_DAY = WARMUP_PHASES[WARMUP_PHASES.length - 1].day;

// ---------- planos ----------

/** O travão do servidor retém o que uma conta enviar acima disto por dia: sobe-se aqui só depois de o subir lá. */
export const BRAKE_PER_ACCOUNT_DAILY = 500;

/** E-mails de Mail Marketing por dia que o plano promete (página de preços), pelo nome do pacote no servidor. */
export function planDailyLimit(pkg: string): number {
  const name = pkg.split('__').pop()!.trim(); // «conta__VHost-Pro» é um VHost-Pro com limites próprios
  if (name === 'default' || /premium|enterprise|revenda/i.test(name)) return Infinity; // «default»: os domínios da casa
  return /business/i.test(name) ? 1000 : 500;
}

export const accountDailyLimit = (pkg: string) => Math.min(planDailyLimit(pkg), BRAKE_PER_ACCOUNT_DAILY);

/** Escolhe até `limit` destinatários, um de cada campanha à vez, sem passar o que resta a cada conta. */
export function pickFairly(waiting: { account: string; ids: string[] }[], limit: number, room: Map<string, number>): string[] {
  const left = new Map(room);
  const picked: string[] = [];
  for (let i = 0; picked.length < limit && waiting.some((w) => w.ids[i]); i++) {
    for (const w of waiting) {
      const free = left.get(w.account) ?? 0;
      if (picked.length >= limit || !w.ids[i] || free < 1) continue;
      picked.push(w.ids[i]);
      left.set(w.account, free - 1);
    }
  }
  return picked;
}

export type Route = 'server' | 'relay';

export type Counts = {
  /** Dias anteriores a hoje (hora de Maputo) em que saiu algo pelo servidor. Conta dias com envios e não dias de
   * calendário: uma pausa longa não faz o IP «aquecer» sozinho. */
  sendingDaysBefore: number;
  serverToday: number;
  serverLastHour: number;
  relayToday: number;
};

export function dailyLimit(day: number): number {
  return [...WARMUP_PHASES].reverse().find((p) => day >= p.day)?.limit ?? WARMUP_PHASES[0].limit;
}

/** Quantos podem sair agora por cada caminho. */
export function allowance(c: Counts, relayCap = RELAY_DAILY_DEFAULT, perRun = PER_RUN): Record<Route, number> {
  const day = c.sendingDaysBefore + 1;
  return {
    server: Math.max(0, Math.min(perRun, HOURLY_LIMIT - c.serverLastHour, dailyLimit(day) - c.serverToday)),
    relay: Math.max(0, Math.min(perRun, relayCap - c.relayToday)),
  };
}

export const isMicrosoft = (email: string) => /@(hotmail|outlook|live|msn)\.[a-z]{2,3}(\.[a-z]{2})?$/i.test(email);

export const routeFor = (email: string, microsoftDirect = false): Route => (!microsoftDirect && isMicrosoft(email) ? 'relay' : 'server');

// só endereços simples, nunca algo que o sendmail leia como opção
const EMAIL = /^(?!-)[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/;

export const isEmail = (email: string) => email.length <= 254 && EMAIL.test(email);

/** Quem recebe o envio das 18h: endereços de fora do servidor (o que fica nele não aquece o IP), sem os da Microsoft (vão
 * pelo serviço externo), no máximo um por endereço por dia. */
export function warmupSeeds(emails: string[], opts: { room: number; skip: Set<string>; isLocal: (domain: string) => boolean }): string[] {
  return cleanRecipients(emails)
    .filter((email) => !opts.skip.has(email) && !isMicrosoft(email) && !opts.isLocal(email.split('@')[1]))
    .slice(0, Math.max(0, opts.room));
}

export function cleanRecipients(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  return [...new Set(list.map((e) => String(e || '').trim().toLowerCase()).filter(isEmail))];
}

/** «Nome <a@b.c>» → a@b.c */
export function extractEmail(input: string): string {
  const trimmed = (input || '').trim();
  return (trimmed.match(/<([^>]+)>/)?.[1] || trimmed).trim().toLowerCase();
}

// ---------- devoluções ----------

/** true só quando o endereço não existe (ou está desactivado). Recusas por política (5.7.x, listas negras, S3150) são do
 * IP ou da mensagem: tirar endereços por isso apagava listas inteiras. */
export function isDeadAddress(reason: string): boolean {
  // só a resposta do outro servidor: o nome da máquina e o próprio endereço não decidem nada
  const cut = reason.indexOf('SMTP error');
  const text = (cut >= 0 ? reason.slice(cut) : reason).replace(/<[^>]*>|\S+@\S+/g, ' ');
  if (/\b5\.7\.\d+|S3150|block ?list|black ?list|spam|reputation/i.test(text)) return false;
  return /\b5\.1\.(1|2|3|6|10)\b|\b5\.2\.1\b|5\.4\.1 recipient address rejected|user unknown|unknown user|no such (user|recipient|mailbox|address)|(user|mailbox|recipient|account)\b[^.;:]{0,60}(does not exist|doesn't exist|not found)|mailbox unavailable|unrouteable (address|mail domain)/i.test(text);
}

const LOG_ID = /^\S+ \S+ (?:\[\d+\] )?([0-9A-Za-z]+-[0-9A-Za-z]+-[0-9A-Za-z]+) (<=|\*\*) (.*)$/;

/** Lê o registo do correio do servidor: que número deu o servidor a cada mensagem da fila e que entregas falharam de vez. */
export function parseMailLog(text: string) {
  const accepted = new Map<string, string>(); // linha da fila → número no servidor
  const failed: { ref: string; email: string; reason: string }[] = [];
  for (const line of text.split('\n')) {
    const m = LOG_ID.exec(line);
    if (!m) continue;
    const [, ref, mark, rest] = m;
    if (mark === '<=') {
      const row = / P=local .*\bid=vdq\.([0-9a-f-]{36})@/.exec(rest);
      if (row) accepted.set(row[1], ref);
    } else {
      const email = rest.split(/\s/)[0].replace(/:$/, '').toLowerCase();
      failed.push({ ref, email, reason: rest.slice(email.length).trim() });
    }
  }
  return { accepted, failed };
}

/** Devolução que chega mais tarde à caixa de quem enviou (relatório de entrega, RFC 3464). Só conta a falha definitiva de
 * uma mensagem da fila: o identificador `vdq.<linha>` é aleatório e só quem a recebeu o conhece. */
export function parseDsn(message: string): { rowId: string; email: string; reason: string }[] {
  const text = message.replace(/\r\n/g, '\n');
  const head = text.split('\n\n', 1)[0].replace(/\n[ \t]+/g, ' ');
  if (!/^content-type:\s*multipart\/report\b.*report-type="?delivery-status/im.test(head)) return [];
  const rowId = /^message-id:\s*<vdq\.([0-9a-f-]{36})@/im.exec(text)?.[1];
  if (!rowId) return [];
  const out: { rowId: string; email: string; reason: string }[] = [];
  // os campos de cada destinatário formam um bloco separado por uma linha em branco
  for (const block of text.split(/\n[ \t]*\n/)) {
    const fields = block.replace(/\n[ \t]+/g, ' ');
    const field = (name: string) => new RegExp(`^${name}:\\s*(.*)$`, 'im').exec(fields)?.[1].trim() || '';
    const email = field('Final-Recipient').split(';').pop()!.trim().replace(/^<|>$/g, '').toLowerCase();
    const status = field('Status');
    if (!email || !/^failed\b/i.test(field('Action')) || !status.startsWith('5')) continue;
    out.push({ rowId, email, reason: `${status} ${field('Diagnostic-Code')}`.trim() });
  }
  return out;
}

// ---------- anulação da subscrição ----------

export const unsubscribeUrl = (origin: string, rowId: string) => `${origin.replace(/\/$/, '')}/api/anular-subscricao?id=${rowId}`;

export function withUnsubscribeFooter(html: string, url: string): string {
  const footer = `<p style="margin:24px 0 0;font-family:Arial,sans-serif;font-size:12px;color:#71717a;text-align:center">Não quer receber mais estes e-mails? <a href="${url}" style="color:#71717a;text-decoration:underline">Anular a subscrição</a></p>`;
  const end = html.toLowerCase().lastIndexOf('</body>');
  return end < 0 ? html + footer : html.slice(0, end) + footer + html.slice(end);
}

/** Cabeçalhos do «um clique» (RFC 8058). */
export const unsubscribeHeaders = (url: string) => ({
  'List-Unsubscribe': `<${url}>`,
  'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
});

/** O DKIM tem de cobrir os dois cabeçalhos do «um clique»; a lista por omissão do servidor não cobre o segundo. */
export const DKIM_HEADERS = 'From:Sender:Reply-To:Subject:Date:Message-ID:To:MIME-Version:Content-Type:Content-Transfer-Encoding:List-Unsubscribe:List-Unsubscribe-Post';

// ---------- SPF, DKIM e DMARC do domínio remetente ----------

export type Dns = {
  txt: (name: string) => Promise<string[]>;
  a: (name: string) => Promise<string[]>;
  mx: (name: string) => Promise<string[]>;
};

const ipNumber = (ip: string) => ip.split('.').reduce((n, part) => n * 256 + Number(part), 0);

function inRange(ip: string, base: string, bits = 32): boolean {
  const size = 2 ** (32 - bits);
  return Math.floor(ipNumber(ip) / size) === Math.floor(ipNumber(base) / size);
}

/** O SPF do domínio autoriza este IPv4? (ip4, a, mx, include e redirect; o resto não autoriza) */
export async function spfAllows(domain: string, ip: string, dns: Dns, depth = 0): Promise<boolean> {
  if (depth > 8) return false;
  const records = (await dns.txt(domain)).filter((r) => /^v=spf1(\s|$)/i.test(r));
  if (records.length !== 1) return false;
  let redirect = '';
  for (const term of records[0].trim().split(/\s+/).slice(1)) {
    if (/^redirect=/i.test(term)) { redirect = term.slice(9); continue; }
    const m = /^([+\-~?]?)([a-z0-9]+)(?::([^/]+))?(?:\/(\d+))?$/i.exec(term);
    if (!m) continue;
    const [, qualifier, name, value, bits] = m;
    const mechanism = name.toLowerCase();
    const prefix = bits ? Number(bits) : 32;
    let match = false;
    if (mechanism === 'all') match = true;
    else if (mechanism === 'ip4' && value) match = inRange(ip, value, prefix);
    else if (mechanism === 'include' && value) match = await spfAllows(value, ip, dns, depth + 1);
    else if (mechanism === 'a') match = (await dns.a(value || domain)).some((a) => inRange(ip, a, prefix));
    else if (mechanism === 'mx') {
      for (const host of await dns.mx(value || domain)) {
        if ((await dns.a(host)).some((a) => inRange(ip, a, prefix))) { match = true; break; }
      }
    }
    if (match) return !qualifier || qualifier === '+';
  }
  return redirect ? spfAllows(redirect, ip, dns, depth + 1) : false;
}

/** null = pode enviar; senão, o que está mal (para mostrar a quem envia). */
export async function senderDnsProblem(input: { domain: string; selector: string; publicKey: string; ip: string }, dns: Dns): Promise<string | null> {
  const { domain, selector, publicKey, ip } = input;
  if (!(await spfAllows(domain, ip, dns))) return `O SPF de ${domain} não autoriza o servidor (ou há mais do que um registo).`;
  const dkim = (await dns.txt(`${selector}._domainkey.${domain}`)).join('').replace(/\s/g, '');
  if (!dkim.includes(`p=${publicKey}`)) return `O DKIM de ${domain} falta ou não corresponde à chave do servidor.`;
  const parent = domain.split('.').length > 2 ? domain.slice(domain.indexOf('.') + 1) : '';
  let dmarc = (await dns.txt(`_dmarc.${domain}`)).filter((r) => /^v=DMARC1/i.test(r));
  if (!dmarc.length && parent) dmarc = (await dns.txt(`_dmarc.${parent}`)).filter((r) => /^v=DMARC1/i.test(r));
  if (dmarc.length !== 1) return `O DMARC de ${domain} falta ou está repetido.`;
  return null;
}

// ---------- agendador ----------

export type QueueRow = { id: string; campaign_id: string; email: string; domain: string; route: Route; attempts: number };

export type QueueStore = {
  counts: () => Promise<Counts>;
  /** Reserva até `limit` destinatários por enviar (passam a «a enviar» e contam logo para os tectos). */
  claim: (route: Route, limit: number) => Promise<QueueRow[]>;
  isSuppressed: (row: QueueRow) => Promise<boolean>;
  sent: (row: QueueRow, ref: string | null) => Promise<void>;
  skipped: (row: QueueRow) => Promise<void>;
  /** Volta à fila daqui a `minutes`; deixa de contar para os tectos. */
  retry: (row: QueueRow, minutes: number, attempts: number, error: string) => Promise<void>;
  failed: (row: QueueRow, attempts: number, error: string) => Promise<void>;
};

/** Falha que não é do destinatário (servidor, quota, DNS do domínio): espera-se sem gastar tentativas. */
export class PostponeError extends Error {}

export type Send = (row: QueueRow) => Promise<string | null>;

export async function processQueue(store: QueueStore, send: Send, relayCap = RELAY_DAILY_DEFAULT) {
  const result = { sent: 0, failed: 0, postponed: 0, skipped: 0, campaigns: new Set<string>() };
  const room = allowance(await store.counts(), relayCap);
  for (const route of ['server', 'relay'] as const) {
    if (!room[route]) continue;
    for (const row of await store.claim(route, room[route])) {
      result.campaigns.add(row.campaign_id);
      let ref: string | null;
      try {
        if (await store.isSuppressed(row)) {
          await store.skipped(row);
          result.skipped++;
          continue;
        }
        ref = await send(row);
      } catch (err) {
        const error = (err instanceof Error ? err.message : String(err)).slice(0, 500);
        if (err instanceof PostponeError) {
          await store.retry(row, 30, row.attempts, error);
          result.postponed++;
        } else if (row.attempts < RETRY_MINUTES.length) {
          await store.retry(row, RETRY_MINUTES[row.attempts], row.attempts + 1, error);
          result.postponed++;
        } else {
          await store.failed(row, row.attempts + 1, error);
          result.failed++;
        }
        continue;
      }
      // fora do try: se só a gravação falhar, a mensagem já saiu e não se volta a enviar
      await store.sent(row, ref);
      result.sent++;
    }
  }
  return result;
}

/** Estado de uma campanha a partir do que está na fila. */
export function campaignStatus(n: { pending: number; sending: number; sent: number; failed: number; bounced: number }) {
  if (n.pending + n.sending > 0) return n.sent + n.failed + n.bounced + n.sending > 0 ? 'sending' : 'waiting';
  if (n.failed + n.bounced === 0) return 'sent';
  return n.sent ? 'partial_failed' : 'failed';
}
