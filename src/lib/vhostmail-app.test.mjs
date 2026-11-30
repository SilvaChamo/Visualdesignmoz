import test from 'node:test';
import assert from 'node:assert/strict';
import { aindaVale, assinar, ler } from './vhostmail/app-chave.ts';
import { ROTAS_DA_APP, emailNaApp } from './vhostmail/app-rotas.ts';

const S = 'segredo-de-teste';
const a = { u: 'utilizador-1', v: 0, f: 0 };

test('a sessão da aplicação só vale com a assinatura do servidor', () => {
  const valor = assinar(a, S);
  assert.deepEqual(ler(valor, S), a);
  assert.equal(ler(valor, 'outro segredo'), null);
  assert.equal(ler(valor, ''), null);
  const [, marca] = valor.split('.');
  assert.equal(ler(Buffer.from(JSON.stringify({ ...a, u: 'outro' })).toString('base64url') + '.' + marca, S), null);
  for (const lixo of ['', 'a', 'a.b', valor + '.x', valor.slice(0, -2)]) assert.equal(ler(lixo, S), null);
});

test('deixa de valer quando é retirada, a conta é suspensa ou liga os 2 passos', () => {
  assert.equal(aindaVale(a, { app_metadata: {} }, false), true);
  assert.equal(aindaVale(a, { app_metadata: { vm_app_v: 1 } }, false), false);
  assert.equal(aindaVale({ ...a, v: 1 }, { app_metadata: { vm_app_v: 1 } }, false), true);
  assert.equal(aindaVale(a, { banned_until: new Date(Date.now() + 60_000).toISOString() }, false), false);
  assert.equal(aindaVale(a, {}, true), false);
  assert.equal(aindaVale({ ...a, f: 1 }, {}, true), true);
});

test('só vale nas rotas do correio; em /api/vhost/email só criar caixa e ver a cópia', () => {
  for (const r of ['/api/vhost/vhostmail', '/api/vhost/vhostmail/caixa', '/api/vhost/vhostmail/contas', '/api/vhost/vhostmail/ia', '/api/vhost/push', '/api/vhost/traduzir', '/api/vhost/email'])
    assert.ok(ROTAS_DA_APP.test(r), r);
  for (const r of ['/api/vhost', '/api/vhost/acoes', '/api/vhost/perfil', '/api/vhost/dados', '/api/admin/clientes', '/api/vhost/email/outra', '/api/vhost/vhostmailx'])
    assert.ok(!ROTAS_DA_APP.test(r), r);
  const q = (t) => new URLSearchParams(t);
  assert.equal(emailNaApp.GET(q('conta=a&d=b.mz&migracoes=1')), true);
  assert.equal(emailNaApp.GET(q('conta=a&d=b.mz')), false);
  assert.equal(emailNaApp.GET(q('conta=a&d=b.mz&migracoes=1&webmail=geral')), false);
  assert.equal(emailNaApp.POST('conta-criar'), true);
  for (const acao of ['conta-apagar', 'conta-senha', 'migracao-iniciar', undefined]) assert.equal(emailNaApp.POST(acao), false);
});
