import test from 'node:test';
import assert from 'node:assert/strict';
import { emailFora } from './email-externo.ts';

const erro = (code) => Promise.reject(Object.assign(new Error(code), { code }));
const dns = (mx, a = {}) => ({
  resolveMx: () => (typeof mx === 'string' ? erro(mx) : Promise.resolve(mx.map(([priority, exchange]) => ({ priority, exchange })))),
  resolve4: (n) => (Array.isArray(a[n]) ? Promise.resolve(a[n]) : erro(a[n] || 'ENOTFOUND')),
});
const ver = (mx, a) => emailFora('ex.co.mz', '10.0.0.1', dns(mx, a));

test('sem e-mail noutro sítio não se pergunta nada', async () => {
  assert.equal(await ver('ENODATA'), null);
  assert.equal(await ver('ENOTFOUND'), null);
  assert.equal(await ver([[0, '']]), null);
  assert.equal(await ver([[10, 'mail.ex.co.mz.']], { 'mail.ex.co.mz': ['10.0.0.1'] }), null);
  assert.equal(await ver([[10, 'mail.ex.co.mz']], {}), null); // registo partido do próprio domínio
});

test('e-mail fora: diz quem o gere', async () => {
  assert.equal((await ver([[5, 'ALT1.ASPMX.L.GOOGLE.COM.'], [1, 'aspmx.l.google.com']], { 'aspmx.l.google.com': ['1.2.3.4'] })).quem, 'Google');
  assert.equal((await ver([[0, 'ex-co-mz.mail.protection.outlook.com']], { 'ex-co-mz.mail.protection.outlook.com': ['1.2.3.4'] })).quem, 'Microsoft');
  // o MX com o nome do próprio domínio, mas noutro servidor
  assert.equal((await ver([[10, 'mail.ex.co.mz']], { 'mail.ex.co.mz': ['1.2.3.4'] })).quem, 'mail.ex.co.mz');
});

test('conta o MX principal, não o de reserva', async () => {
  assert.equal(await ver([[1, 'mail.ex.co.mz'], [50, 'reserva.outro.com']], { 'mail.ex.co.mz': ['10.0.0.1'] }), null);
});

test('DNS sem resposta: não se sabe, por isso pergunta-se', async () => {
  assert.deepEqual(await ver('ETIMEOUT'), { quem: '', mx: [] });
  assert.equal((await ver([[10, 'mail.ex.co.mz']], { 'mail.ex.co.mz': 'ESERVFAIL' })).quem, '');
});
