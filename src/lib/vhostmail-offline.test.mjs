import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { OFFLINE_JS } from './vhostmail/offline.ts';

const janela = {};
vm.runInNewContext(OFFLINE_JS, { window: janela });
const F = janela.vmFila;
const liso = (v) => JSON.parse(JSON.stringify(v)); // os objectos vêm de outro contexto
const op = (id, acao, d, extra = {}) => ({ id, acao, d, ...extra });
const junta = (...ops) => ops.reduce((f, o) => F.junta(f, o), []);

test('mensagem já movida sem ligação: a marca vai antes e a nova mudança substitui a antiga', () => {
  const mover = op(1, 'mover', { pasta: 'INBOX', destino: 'Trash', uids: [5, 6] });
  assert.deepEqual(liso(junta(mover, op(2, 'marcar', { pasta: 'INBOX', uids: [5], juntar: ['Seen'] }))).map((o) => o.id), [2, 1]);
  const apagada = liso(junta(mover, op(3, 'apagar', { pasta: 'INBOX', uids: [5] })));
  assert.deepEqual(apagada.map((o) => [o.acao, o.d.uids]), [['mover', [6]], ['apagar', [5]]]);
  assert.deepEqual(liso(junta(mover, op(4, 'mover', { pasta: 'INBOX', destino: 'INBOX', uids: [5, 6] }))), []);
});

test('a lista guardada mostra as acções que estão à espera', () => {
  const f = junta(op(1, 'marcar', { pasta: 'INBOX', uids: [1], juntar: ['Seen'], tirar: [] }), op(2, 'mover', { pasta: 'INBOX', destino: 'Archive', uids: [2] }));
  const l = liso(F.aplica(f, 'INBOX', [{ uid: 1, lida: false }, { uid: 2, lida: false }]));
  assert.deepEqual(l, [{ uid: 1, lida: true }]);
});

function io(inicial, responde = () => null) {
  const estado = { fila: inicial, pedidos: [], avisos: [] };
  return {
    estado,
    ler: () => liso(estado.fila),
    gravar: (f) => { estado.fila = liso(f); },
    aviso: (t) => estado.avisos.push(t),
    pedir: (acao, d) => {
      estado.pedidos.push([acao, liso(d)]);
      const status = responde(acao);
      return status === null ? Promise.resolve({}) : Promise.reject(Object.assign(new Error('x'), { status }));
    },
  };
}
const envio = (extra) => op(9, 'enviar', { msg: { para: 'a@b.com', assunto: 'Olá' } }, { rasc: 'Drafts', ...extra });

test('com ligação envia por ordem, uma vez, e esvazia a fila', async () => {
  const x = io([op(1, 'marcar', { pasta: 'INBOX', uids: [1] }), envio()]);
  await F.repete(x);
  assert.deepEqual(x.estado.pedidos.map((p) => p[0]), ['marcar', 'pastas', 'enviar']);
  assert.deepEqual(x.estado.fila, []);
});

test('um envio de resultado desconhecido não se repete: passa a rascunho', async () => {
  const x = io([envio({ envio: 1 })]);
  await F.repete(x);
  assert.deepEqual(x.estado.pedidos.map((p) => p[0]), ['rascunho']);
  assert.equal(x.estado.pedidos[0][1].pastaRascunhos, 'Drafts');
  assert.equal(x.estado.avisos.length, 1);
});

test('sem rede fica tudo à espera; sem sessão também, e o envio pode repetir-se', async () => {
  const semRede = io([envio()], () => 0);
  await F.repete(semRede);
  assert.deepEqual(semRede.estado.pedidos.map((p) => p[0]), ['pastas']);
  assert.equal(semRede.estado.fila.length, 1);
  const semSessao = io([envio()], (a) => (a === 'enviar' ? 401 : null));
  await F.repete(semSessao);
  assert.equal(semSessao.estado.fila[0].acao, 'enviar');
  assert.equal(semSessao.estado.fila[0].envio, undefined);
});

test('endereço inválido: o rascunho guarda o texto sem o campo errado', () => {
  assert.deepEqual(liso(F.maus({ para: 'Ana <ana@x.com>, b@y.com', cc: 'isto não' })), ['cc']);
});

// o service worker: só guarda a página do VhostMail quando vem certa, e serve-a quando não há rede
function sw(rede) {
  const guardado = new Map();
  const ouve = {};
  const caches = {
    open: async () => ({ put: async (k, r) => guardado.set(String(k.url || k), r), match: async (k) => guardado.get(String(k.url || k)) }),
    delete: async () => (guardado.clear(), true),
  };
  vm.runInNewContext(readFileSync(new URL('../../public/vhostmail-sw.js', import.meta.url), 'utf8'), {
    self: { addEventListener: (n, f) => { ouve[n] = f; }, location: { origin: 'https://x' } },
    caches, fetch: (r) => rede(r), URL, Response,
  });
  return {
    guardado,
    pede: (url, mode = 'navigate', method = 'GET') => {
      let resposta;
      ouve.fetch({ request: { url, mode, method }, respondWith: (p) => { resposta = p; }, waitUntil() {} });
      return resposta;
    },
  };
}
const pagina = (status = 200) => {
  const r = { status, ok: status === 200, redirected: false, headers: { get: () => 'text/html; charset=utf-8' } };
  r.clone = () => r;
  return r;
};

test('service worker: guarda com rede, serve sem rede, apaga quando a sessão acaba e não toca no resto', async () => {
  let estado = 200;
  const s = sw(() => (estado ? Promise.resolve(pagina(estado)) : Promise.reject(new TypeError('sem rede'))));
  const url = 'https://x/api/vhost/vhostmail?app=1';
  await s.pede(url);
  estado = 0;
  assert.equal((await s.pede(url)).status, 200);
  assert.equal((await s.pede(url + '&instalar=1')).status, 200); // outra variante da página da aplicação
  assert.equal(s.pede('https://x/api/vhost/vhostmail/caixa', 'cors', 'POST'), undefined);
  assert.equal(s.pede('https://x/api/vhost/vhostmail/caixa?uid=1', 'navigate'), undefined);
  estado = 401;
  await s.pede(url);
  assert.equal(s.guardado.size, 0);
});
