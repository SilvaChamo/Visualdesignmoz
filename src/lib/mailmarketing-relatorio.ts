// Relatório por contacto da lista do Mailmarketing: entrega (fila), leitura (imagem invisível), resposta (caixa do remetente)
// e se a caixa existe. Só no servidor; quem chama confirma a sessão e o domínio.
import { lookup, resolveMx } from 'node:dns/promises';
import { existsSync, readdirSync } from 'node:fs';
import net from 'node:net';
import { createClient } from '@supabase/supabase-js';
import { simpleParser } from 'mailparser';
import { allRows, ownerOf, readMessage } from '@/lib/fila-de-envio-servidor';
import { clientContacts, type Contact } from '@/lib/mailmarketing-contactos';

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL || '', process.env.SUPABASE_SERVICE_ROLE_KEY || '');

/** A imagem de leitura só vai nos envios a partir daqui: antes disso não se sabe se foi lido. */
const PIXEL_SINCE = '2026-12-28';

export type Existe = 'sim' | 'nao' | 'incerto';
export type Resposta = { assunto: string; texto: string; quando: number; id: string; caixa: string };
export type Linha = { entregue: 'sim' | 'nao' | 'fila' | null; lido: boolean | null; existe: Existe | null; resposta: Resposta | null };

/** Caixas que enviaram campanhas deste domínio. */
async function senders(domain: string) {
  const { data } = await db.from('email_campaigns').select('target_audiences').order('updated_at', { ascending: false }).limit(500);
  return [...new Set((data || []).map((c) => String((c.target_audiences as { senderEmail?: string } | null)?.senderEmail || '').toLowerCase()))]
    .filter((s) => s.endsWith(`@${domain}`) && /^[a-z0-9_+-]+(\.[a-z0-9_+-]+)*@/.test(s));
}

/** Última resposta de cada contacto, lida na caixa do remetente (só se lê). */
async function replies(domain: string, known: Set<string>) {
  const out = new Map<string, Resposta>();
  const owner = ownerOf(domain);
  if (!owner) return out;
  const since = Date.now() - 60 * 86_400_000;
  for (const caixa of await senders(domain)) {
    for (const sub of ['new', 'cur']) {
      const dir = `/home/${owner}/mail/${domain}/${caixa.split('@')[0]}/${sub}`;
      if (!existsSync(dir)) continue;
      for (const name of readdirSync(dir)) {
        try {
          const message = readMessage(`${dir}/${name}`, since);
          if (!message) continue;
          const { info } = message;
          const mail = await simpleParser(message.data);
          const from = mail.from?.value[0]?.address?.toLowerCase() || '';
          const auto = String(mail.headers.get('auto-submitted') || 'no') !== 'no';
          // só conta como resposta o que responde a um envio nosso
          if (!known.has(from) || auto || !String(mail.inReplyTo || '').includes('<vdq.')) continue;
          if ((out.get(from)?.quando ?? 0) >= info.mtimeMs) continue;
          const texto = (mail.text || '').split(/\r?\n(?=>|On |Em |No dia |De:|-----)/)[0].trim().slice(0, 3000);
          out.set(from, { assunto: (mail.subject || '').slice(0, 200), texto, quando: info.mtimeMs, id: mail.messageId || '', caixa });
        } catch (e) {
          console.error('[relatorio] resposta:', e instanceof Error ? e.message : e);
        }
      }
    }
  }
  return out;
}

export async function report(domain: string): Promise<Record<string, Linha>> {
  const contacts = await clientContacts(domain);
  const rows = await allRows<{ email: string; status: string; sent_at: string | null }>((from, to) =>
    db.from('email_queue').select('email, status, sent_at').eq('domain', domain).order('created_at').order('id').range(from, to));
  const last = new Map(rows.map((r) => [r.email.toLowerCase(), r]));
  const answered = await replies(domain, new Set(contacts.map((c) => c.email.toLowerCase())));
  return Object.fromEntries(contacts.map((c) => {
    const email = c.email.toLowerCase();
    const row = last.get(email);
    const meta = (c.metadata || {}) as { lido_em?: string; existe?: Existe };
    const sent = row?.status === 'sent';
    return [email, {
      entregue: !row ? null : sent ? 'sim' : row.status === 'bounced' || row.status === 'failed' ? 'nao' : row.status === 'skipped' ? null : 'fila',
      lido: meta.lido_em || answered.has(email) ? true : sent && (row.sent_at || '') >= PIXEL_SINCE ? false : null,
      existe: row?.status === 'bounced' ? 'nao' : meta.existe ?? null,
      resposta: answered.get(email) ?? null,
    } satisfies Linha];
  }));
}

/** Junta campos aos dados dos contactos, sem apagar os que já lá estão. */
export async function mark(contacts: Contact[], values: Record<string, unknown>) {
  for (const c of contacts) {
    const { error } = await db.from('newsletter_subscribers').update({ metadata: { ...c.metadata, ...values } }).eq('id', c.id);
    if (error) throw new Error(error.message);
  }
}

export async function markRead(rowId: string) {
  const { data: row } = await db.from('email_queue').select('email, domain').eq('id', rowId).maybeSingle();
  if (!row) return;
  const contacts = (await clientContacts(row.domain)).filter((c) => c.email.toLowerCase() === row.email.toLowerCase());
  await mark(contacts.filter((c) => !(c.metadata as { lido_em?: string } | null)?.lido_em), { lido_em: new Date().toISOString() });
}

// o domínio do contacto é escrito pelo cliente: não se liga a endereços internos
const internal = new net.BlockList();
for (const [address, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16], ['224.0.0.0', 3]] as const) {
  internal.addSubnet(address, bits, 'ipv4');
}

/** Pergunta ao servidor do destinatário se a caixa existe, sem enviar nada. */
export async function checkMailbox(email: string): Promise<Existe> {
  if (!/^[^\s@<>]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email)) return 'nao';
  const domain = email.split('@')[1];
  let host: string;
  try {
    host = (await resolveMx(domain)).sort((a, b) => a.priority - b.priority)[0]?.exchange || domain;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'ENOTFOUND' ? 'nao' : 'incerto';
  }
  // o Yahoo aceita tudo nesta fase
  if (/^(yahoo|ymail|rocketmail)\./i.test(domain)) return 'incerto';
  const addresses = await lookup(host, { all: true, family: 4 }).catch(() => []);
  if (!addresses.length || addresses.some((a) => internal.check(a.address, 'ipv4'))) return 'incerto';
  return new Promise((resolve) => {
    const socket = net.connect(25, addresses[0].address);
    const commands = [`EHLO ${process.env.MAIL_SERVER_HOSTNAME || 'host.visualdesignmoz.com'}`, 'MAIL FROM:<>', `RCPT TO:<${email}>`];
    let buffer = '';
    let step = 0;
    const done = (result: Existe) => {
      socket.end('QUIT\r\n');
      resolve(result);
    };
    socket.setTimeout(10_000, () => done('incerto'));
    socket.on('error', () => resolve('incerto'));
    socket.on('data', (chunk) => {
      buffer += chunk.toString();
      const lastLine = buffer.trimEnd().split('\n').pop() ?? '';
      if (!/^\d{3} /.test(lastLine) || !buffer.endsWith('\n')) return;
      const code = Number(lastLine.slice(0, 3));
      const text = buffer.toLowerCase();
      buffer = '';
      if (step === commands.length) {
        if (code === 250 || code === 251) return done('sim');
        const missing = /5\.1\.1|5\.1\.10|user unknown|does not exist|no such user|not found|unknown user|mailbox unavailable|disabled/.test(text);
        return done(code >= 500 && missing && !/5\.7\.|block|spam|policy|denied|reputation/.test(text) ? 'nao' : 'incerto');
      }
      if (code >= 400) return done('incerto');
      socket.write(`${commands[step++]}\r\n`);
    });
  });
}
