// Envio interceptado: a base de dados e os dois caminhos de envio são de faz-de-conta. Nada sai daqui.
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import nodemailer from 'nodemailer';
import {
  allowance, campaignStatus, cleanRecipients, dailyLimit, DKIM_HEADERS, HOURLY_LIMIT, isDeadAddress, parseMailLog, PostponeError,
  processQueue, RETRY_MINUTES, routeFor, senderDnsProblem, spfAllows, unsubscribeHeaders, unsubscribeUrl, withUnsubscribeFooter,
  accountDailyLimit, parseDsn, pickFairly, planDailyLimit, warmupSeeds,
} from './fila-de-envio.ts';
import { semMailmarketing } from './email-plans.ts';

/** Fila em memória com um relógio que se pode adiantar. */
function fakeStore(rows, clock = { now: Date.parse('2026-12-01T00:00:00+02:00') }) {
  const day = (t) => Math.floor((t + 2 * 3600_000) / 86_400_000); // dia em hora de Maputo
  const suppressed = new Set();
  const set = (r, v) => Object.assign(rows.find((x) => x.id === r.id), v);
  return {
    rows, clock, suppressed,
    async counts() {
      const out = rows.filter((r) => r.sentAt != null);
      const server = out.filter((r) => r.route === 'server');
      const today = day(clock.now);
      return {
        sendingDaysBefore: new Set(server.map((r) => day(r.sentAt)).filter((d) => d < today)).size,
        serverToday: server.filter((r) => day(r.sentAt) === today).length,
        serverLastHour: server.filter((r) => r.sentAt > clock.now - 3600_000).length,
        relayToday: out.filter((r) => r.route === 'relay' && day(r.sentAt) === today).length,
      };
    },
    async claim(route, limit) {
      return rows.filter((r) => r.route === route && r.status === 'pending' && r.next <= clock.now).slice(0, limit)
        .map((r) => ({ ...Object.assign(r, { status: 'sending', sentAt: clock.now }) }));
    },
    async isSuppressed(r) { return suppressed.has(r.email); },
    async sent(r, ref) { set(r, { status: 'sent', ref }); },
    async skipped(r) { set(r, { status: 'skipped', sentAt: null }); },
    async retry(r, minutes, attempts, error) { set(r, { status: 'pending', sentAt: null, attempts, error, next: clock.now + minutes * 60_000 }); },
    async failed(r, attempts, error) { set(r, { status: 'failed', sentAt: null, attempts, error }); },
  };
}
const queue = (n, route = 'server', prefix = 'a') => Array.from({ length: n }, (_, i) => ({
  id: `${prefix}${i}`, campaign_id: 'c', email: `${prefix}${i}@exemplo.test`, domain: 'exemplo.test', route, attempts: 0, status: 'pending', next: 0, sentAt: null,
}));

/** Corre a tarefa de 2 em 2 minutos durante um dia inteiro; devolve os instantes de cada envio pelo servidor. */
async function runDay(store, send) {
  const times = [];
  const start = store.clock.now;
  for (let t = 0; t < 24 * 60; t += 2) {
    store.clock.now = start + t * 60_000;
    await processQueue(store, async (r) => { if (r.route === 'server') times.push(store.clock.now); return send ? send(r) : 'ref'; });
  }
  store.clock.now = start + 24 * 3600_000;
  return times;
}

test('as fases do aquecimento são 20, 50, 100, 250 e 500 (15.º dia); depois 1000 (22.º) e 2400 (29.º, 100 por hora)', () => {
  assert.deepEqual([1, 2, 3, 4, 7, 8, 14, 15, 21, 22, 28, 29, 200].map(dailyLimit), [20, 50, 50, 100, 100, 250, 250, 500, 500, 1000, 1000, 2400, 2400]);
});

test('em 18 dias a fila cumpre cada fase e nunca passa de 100 por hora', async () => {
  const store = fakeStore(queue(4300));
  const perDay = [];
  const all = [];
  for (let d = 0; d < 18; d++) {
    const times = await runDay(store);
    perDay.push(times.length);
    all.push(...times);
  }
  assert.deepEqual(perDay, [20, 50, 50, 100, 100, 100, 100, 250, 250, 250, 250, 250, 250, 250, 500, 500, 500, 500]);
  for (let i = 0; i < all.length; i++) {
    let j = i;
    while (j < all.length && all[j] - all[i] < 3600_000) j++;
    assert.ok(j - i <= HOURLY_LIMIT, `${j - i} numa hora`);
  }
  assert.equal(new Set(store.rows.filter((r) => r.status === 'sent').map((r) => r.id)).size, all.length);
});

test('mesmo que a tarefa seja chamada sem parar, o tecto da hora aguenta', async () => {
  const sent = Array.from({ length: 99 }, (_, i) => ({ ...queue(1, 'server', `x${i}`)[0], status: 'sent', sentAt: Date.parse('2026-11-30T23:30:00+02:00') }));
  const store = fakeStore([...sent, ...queue(50)]);
  for (let i = 0; i < 30; i++) await processQueue(store, async () => 'ref');
  assert.equal((await store.counts()).serverLastHour, HOURLY_LIMIT);
});

test('uma pausa não faz avançar o aquecimento', () => {
  assert.equal(allowance({ sendingDaysBefore: 0, serverToday: 20, serverLastHour: 0, relayToday: 0 }).server, 0);
  assert.equal(allowance({ sendingDaysBefore: 14, serverToday: 499, serverLastHour: 0, relayToday: 0 }).server, 1);
  assert.equal(allowance({ sendingDaysBefore: 14, serverToday: 0, serverLastHour: 100, relayToday: 0 }).server, 0);
});

test('a Microsoft vai pelo serviço externo, com o seu tecto diário, e não conta para o aquecimento', async () => {
  for (const e of ['a@hotmail.com', 'a@outlook.pt', 'a@live.co.uk', 'a@msn.com', 'a@HOTMAIL.com.br']) assert.equal(routeFor(e), 'relay', e);
  for (const e of ['a@gmail.com', 'a@outlook.empresa.co.mz', 'a@alive.com']) assert.equal(routeFor(e), 'server', e);
  assert.equal(routeFor('a@hotmail.com', true), 'server');
  const store = fakeStore([...queue(300, 'relay', 'm'), ...queue(300)]);
  let relay = 0;
  const times = [];
  for (let t = 0; t < 24 * 60; t += 2) {
    store.clock.now = Date.parse('2026-12-01T00:00:00+02:00') + t * 60_000;
    await processQueue(store, async (r) => { if (r.route === 'relay') relay++; else times.push(1); return 'ref'; }, 40);
  }
  assert.equal(relay, 40);
  assert.equal(times.length, 20);
});

test('o que falha volta a ser tentado, e só depois fica «falhado»', async () => {
  const store = fakeStore(queue(1));
  let calls = 0;
  const refuse = async () => { calls++; throw new Error('recusado'); };
  for (let i = 0; i <= RETRY_MINUTES.length; i++) {
    await processQueue(store, refuse);
    store.clock.now += 25 * 3600_000;
  }
  assert.equal(calls, RETRY_MINUTES.length + 1);
  assert.equal(store.rows[0].status, 'failed');
});

test('uma falha do servidor ou da quota espera sem gastar tentativas e não conta para os tectos', async () => {
  const store = fakeStore(queue(2));
  for (let i = 0; i < 10; i++) {
    await processQueue(store, async () => { throw new PostponeError('quota esgotada'); });
    store.clock.now += 3600_000;
  }
  assert.ok(store.rows.every((r) => r.status === 'pending' && r.attempts === 0 && r.sentAt === null));
});

test('quem anulou entretanto não recebe', async () => {
  const store = fakeStore(queue(2));
  store.suppressed.add('a0@exemplo.test');
  const got = [];
  await processQueue(store, async (r) => { got.push(r.email); return null; });
  assert.deepEqual(got, ['a1@exemplo.test']);
  assert.equal(store.rows[0].status, 'skipped');
});

test('se só a gravação falhar depois de enviar, não se envia segunda vez', async () => {
  const store = fakeStore(queue(1));
  store.sent = async () => { throw new Error('base de dados em baixo'); };
  await assert.rejects(processQueue(store, async () => 'ref'));
  assert.equal(store.rows[0].status, 'sending');
});

test('só os endereços que não existem saem das listas; bloqueios do IP ficam', () => {
  const remote = (r) => `R=dnslookup T=remote_smtp H=mx.antispam.test [192.0.2.1]: SMTP error from remote mail server after RCPT TO:<a@b.test>: ${r}`;
  for (const r of [
    '550 5.1.1 <a@b.test>: Recipient address rejected: User unknown',
    '550-5.1.1 The email account that you tried to reach does not exist.',
    '550-5.2.1 The email account that you tried to reach is disabled.',
    '550 5.4.1 Recipient address rejected: Access denied.',
    '550 No such user here',
  ]) assert.equal(isDeadAddress(remote(r)), true, r);
  assert.equal(isDeadAddress('R=localuser: Unrouteable address'), true);
  for (const r of [
    '550 5.7.1 Unfortunately, messages from [192.0.2.1] weren\'t sent. S3150',
    '550-5.7.26 Your email has been blocked because the sender is unauthenticated.',
    '554 5.7.1 Service unavailable; client host blocked using a blacklist',
    '552 5.2.2 Mailbox full',
  ]) assert.equal(isDeadAddress(remote(r)), false, r);
  assert.equal(isDeadAddress(': retry timeout exceeded'), false);
});

test('o registo do servidor liga cada devolução à linha da fila', () => {
  const id = '0b8f7d2a-1111-4222-8333-123456789abc';
  const log = [
    `2026-12-01 10:00:00 1xY5fW-00000008JsT-2Fnz <= geral@exemplo.test U=conta P=local S=900 id=vdq.${id}@exemplo.test`,
    `2026-12-01 10:00:01 1xZZZZ-000000000aa-0000 <= x@fora.test H=mx [192.0.2.9] P=esmtp S=900 id=vdq.${id}@fora.test`,
    '2026-12-01 10:00:03 1xY5fW-00000008JsT-2Fnz ** A@b.test R=dnslookup T=remote_smtp: SMTP error from remote mail server after RCPT TO:<a@b.test>: 550 5.1.1 no',
    '2026-12-01 10:00:04 1xY5fW-00000008JsT-2Fnz Completed',
  ].join('\n');
  const r = parseMailLog(log);
  assert.deepEqual([...r.accepted], [[id, '1xY5fW-00000008JsT-2Fnz']]);
  assert.equal(r.failed.length, 1);
  assert.equal(r.failed[0].email, 'a@b.test');
  assert.equal(isDeadAddress(r.failed[0].reason), true);
});

test('os destinatários limpam-se e nunca passam por opção do sendmail', () => {
  assert.deepEqual(cleanRecipients([' A@B.test ', 'a@b.test', '-oQ@b.test', 'sem-arroba', 'a b@c.test', 'x@y.test\nBcc: z@w.test', null]), ['a@b.test']);
  assert.deepEqual(cleanRecipients('a@b.test'), []);
});

test('cada mensagem leva a ligação e os cabeçalhos do «um clique», cobertos pelo DKIM', async () => {
  const url = unsubscribeUrl('https://site.test/', 'abc');
  assert.equal(url, 'https://site.test/api/anular-subscricao?id=abc');
  assert.match(withUnsubscribeFooter('<html><body><p>Olá</p></body></html>', url), /<p>Olá<\/p><p [^>]*>.*abc.*<\/p><\/body><\/html>$/);
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
  const composer = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'unix', dkim: { domainName: 'exemplo.test', keySelector: 'mail', privateKey, headerFieldNames: DKIM_HEADERS } });
  const { message } = await composer.sendMail({
    from: { name: 'Teste\r\nBcc: intruso@x.test', address: 'geral@exemplo.test' }, to: 'a@b.test', subject: 'Olá\r\nBcc: intruso@x.test', html: '<p>Olá</p>',
    headers: Object.fromEntries(Object.entries(unsubscribeHeaders(url)).map(([k, value]) => [k, { prepared: true, value }])),
  });
  const head = message.toString().split('\n\n')[0].replace(/\n[ \t]+/g, ' ');
  assert.match(head, /^List-Unsubscribe: <https:\/\/site\.test\/api\/anular-subscricao\?id=abc>$/m);
  assert.match(head, /^List-Unsubscribe-Post: List-Unsubscribe=One-Click$/m);
  assert.doesNotMatch(head, /^Bcc:/m);
  const signed = /^DKIM-Signature:.*\bh=([^;]+);/m.exec(head)[1].replace(/\s/g, '').toLowerCase().split(':');
  assert.ok(signed.includes('list-unsubscribe') && signed.includes('list-unsubscribe-post'), signed.join(','));
});

const zone = (records) => ({
  txt: async (n) => records.txt?.[n] || [], a: async (n) => records.a?.[n] || [], mx: async (n) => records.mx?.[n] || [],
});

test('SPF, DKIM e DMARC têm de estar certos para o domínio enviar', async () => {
  const ok = {
    txt: {
      'd.test': ['v=spf1 include:relay.test ip4:192.0.2.10 ~all'], 'relay.test': ['v=spf1 ip4:198.51.100.0/24 -all'],
      'mail._domainkey.d.test': ['v=DKIM1; k=rsa; p=ABC DEF'], '_dmarc.d.test': ['v=DMARC1; p=none'],
    },
  };
  const input = { domain: 'd.test', selector: 'mail', publicKey: 'ABCDEF', ip: '192.0.2.10' };
  assert.equal(await senderDnsProblem(input, zone(ok)), null);
  assert.match(await senderDnsProblem({ ...input, ip: '203.0.113.1' }, zone(ok)), /SPF/);
  assert.match(await senderDnsProblem({ ...input, publicKey: 'OUTRA' }, zone(ok)), /DKIM/);
  assert.match(await senderDnsProblem(input, zone({ txt: { ...ok.txt, '_dmarc.d.test': [] } })), /DMARC/);
  assert.equal(await spfAllows('d.test', '198.51.100.7', zone(ok)), true);
  assert.equal(await spfAllows('m.test', '192.0.2.10', zone({ txt: { 'm.test': ['v=spf1 mx -all'] }, mx: { 'm.test': ['mx.m.test'] }, a: { 'mx.m.test': ['192.0.2.10'] } })), true);
  assert.equal(await spfAllows('t.test', '192.0.2.10', zone({ txt: { 't.test': ['v=spf1 -ip4:192.0.2.10 +all'] } })), false);
  assert.equal(await spfAllows('2.test', '192.0.2.10', zone({ txt: { '2.test': ['v=spf1 +all', 'v=spf1 +all'] } })), false);
});

test('o estado da campanha vem da fila', () => {
  const n = { pending: 0, sending: 0, sent: 0, failed: 0, bounced: 0 };
  assert.equal(campaignStatus({ ...n, pending: 5 }), 'waiting');
  assert.equal(campaignStatus({ ...n, pending: 5, sent: 1 }), 'sending');
  assert.equal(campaignStatus({ ...n, sent: 5 }), 'sent');
  assert.equal(campaignStatus({ ...n, sent: 5, bounced: 1 }), 'partial_failed');
  assert.equal(campaignStatus({ ...n, failed: 2 }), 'failed');
});

test('só os planos com Mail Marketing passam (nomes reais dos pacotes)', () => {
  for (const p of ['Email-Basico', 'VHost-Basico', 'Pro-Basico', 'oeconomico__VHost-Basico', 'VD-Email-Premium', 'Email Enterprise']) assert.equal(semMailmarketing(p), true, p);
  for (const p of ['VHost-Pro', 'VHost-Premium', 'default']) assert.equal(semMailmarketing(p), false, p);
});

test('limite diário por plano (nomes reais dos pacotes), sem passar o travão do servidor', () => {
  assert.deepEqual(['VHost-Pro', 'VHost-Business', 'VHost-Premium', 'Pro-Business', 'conta__VHost-Pro', 'default', ''].map(planDailyLimit),
    [500, 1000, Infinity, 1000, 500, Infinity, 500]);
  assert.deepEqual(['VHost-Pro', 'VHost-Business', 'default'].map(accountDailyLimit), [500, 500, 500]);
});

test('cada conta pára no seu limite sem tirar a vez às outras', () => {
  const waiting = [{ account: 'a', ids: ['a1', 'a2', 'a3'] }, { account: 'a', ids: ['a4'] }, { account: 'b', ids: ['b1', 'b2'] }];
  assert.deepEqual(pickFairly(waiting, 5, new Map([['a', 2], ['b', 9]])), ['a1', 'a4', 'b1', 'b2']);
  assert.deepEqual(pickFairly(waiting, 3, new Map([['b', 1]])), ['b1']);
});

test('envio das 18h: só endereços de fora, um por pessoa por dia, até ao que falta do lote', () => {
  const emails = ['A@gmail.com', 'a@gmail.com', 'ja@yahoo.com', 'x@hotmail.com', 'info@casa.test', 'lixo', 'b@gmail.com', 'c@gmail.com'];
  const opts = { room: 2, skip: new Set(['ja@yahoo.com']), isLocal: (d) => d === 'casa.test' };
  assert.deepEqual(warmupSeeds(emails, opts), ['a@gmail.com', 'b@gmail.com']);
  assert.deepEqual(warmupSeeds(emails, { ...opts, room: -3 }), []);
});

const row = '0b1f6a52-9c1e-4f3a-8d2b-7a6c5e4d3f21';
const dsn = (recipient, { action = 'failed', status = '5.1.1', diagnostic = '550-5.1.1 The email account that you tried to reach does not exist.', id = row } = {}) => [
  'From: Mail Delivery Subsystem <mailer-daemon@googlemail.com>',
  'Content-Type: multipart/report; report-type=delivery-status;',
  ' boundary="x"',
  'Message-ID: <relatorio@mx.google.com>',
  '', '--x', 'Content-Type: text/plain', '', 'Address not found', '',
  '--x', 'Content-Type: message/delivery-status', '',
  'Reporting-MTA: dns; googlemail.com', '',
  `Final-Recipient: rfc822; ${recipient}`, `Action: ${action}`, `Status: ${status}`, 'Diagnostic-Code: smtp;', ` ${diagnostic}`, '',
  '--x', 'Content-Type: message/rfc822', '', `Message-ID:`, ` <vdq.${id}@exemplo.test>`, 'Subject: Ola', '', '--x--', '',
].join('\r\n');

test('devolução tardia: lê o destinatário, o motivo e a linha da fila', () => {
  const [found] = parseDsn(dsn('Nao.Existe@Gmail.com'));
  assert.equal(found.rowId, row);
  assert.equal(found.email, 'nao.existe@gmail.com');
  assert.equal(isDeadAddress(found.reason), true);
  const [policy] = parseDsn(dsn('a@outlook.test', { status: '5.7.1', diagnostic: '550 5.7.1 blocked using block list (S3150)' }));
  assert.equal(isDeadAddress(policy.reason), false);
});

test('devolução tardia: avisos de atraso, mensagens normais e as que não são da fila não contam', () => {
  assert.deepEqual(parseDsn(dsn('a@gmail.com', { action: 'delayed', status: '4.4.1' })), []);
  assert.deepEqual(parseDsn(dsn('a@gmail.com', { id: 'outra-coisa' })), []);
  assert.deepEqual(parseDsn(dsn('a@gmail.com').replace(/^Content-Type: multipart\/report.*\r\n.*\r\n/m, 'Content-Type: text/plain\r\n')), []);
});

