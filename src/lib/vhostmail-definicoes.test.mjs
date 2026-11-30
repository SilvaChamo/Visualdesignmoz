import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFINICOES_JS } from './vhostmail/definicoes.ts';

test('o código das definições é JavaScript válido', () => {
  assert.doesNotThrow(() => new Function(DEFINICOES_JS));
  // um seletor com um valor sem aspas a começar por algarismo rebenta no navegador em cada clique
  assert.doesNotMatch(DEFINICOES_JS, /\[data-[a-z-]+=\d/);
});

test('tirar um endereço de reencaminhamento nunca apaga a caixa', () => {
  const pedido = new Function(DEFINICOES_JS.match(/function pedidoTirar[\s\S]*?\n  }\n/)[0] + 'return pedidoTirar')();
  assert.deepEqual(pedido('geral', ['a@x.mz', 'b@x.mz'], 'a@x.mz'), { acao: 'fwd-editar', nome: 'geral', destinos: ['b@x.mz'] });
  assert.deepEqual(pedido('geral', ['a@x.mz'], 'a@x.mz'), { acao: 'fwd-apagar', nomes: ['geral'], manterCaixa: true });
  const rota = readFileSync(new URL('../app/api/vhost/email/route.ts', import.meta.url), 'utf8');
  assert.match(rota, /!c\.manterCaixa\) cmds\.push\(\['v-delete-mail-account'/);
});

// a página faz de conta: nada sai da máquina e as senhas são texto de teste
function pagina(respostas) {
  const pedidos = [], avisos = [], campos = {}, ouvintes = [];
  let fechada = false;
  const el = () => ({ value: '', disabled: false, focus() {}, click() { this.onclick?.(); } });
  const modal = () => ({
    querySelector: (s) => (campos[s === 'input' ? '#vm-s1' : s] ??= el()),
    querySelectorAll: () => [(campos['#vm-s1'] ??= el()), (campos['#vm-s2'] ??= el())],
    remove() { fechada = true; },
  });
  const fetch = async (url, o) => {
    pedidos.push({ url, corpo: o?.body && JSON.parse(o.body) });
    const [status, j] = respostas(url);
    return { status, ok: status < 300, json: async () => j };
  };
  const janela = { VM_CFG: { conta: 'Geral@Exemplo.mz' }, addEventListener: (_, f) => ouvintes.push(f) };
  const nada = () => {};
  new Function('window', 'fetch', 'modal', 'toast', 'esc', 'openSettings', 'VS', 'S', 'renderList', 'document', DEFINICOES_JS)(janela, fetch, modal, (t) => avisos.push(t), (t) => t, nada, { actions: [] }, {}, nada, { querySelectorAll: () => [] });
  ouvintes[0]({ target: { closest: (s) => s === '[data-act=chpass]' }, stopImmediatePropagation() {}, preventDefault() {} });
  const escrever = (a, b) => { campos['#vm-s1'].value = a; campos['#vm-s2'].value = b; campos['#vm-s1'].oninput(); };
  return { pedidos, avisos, campos, escrever, fechada: () => fechada, enviar: async () => { campos['[data-ok]'].click(); await new Promise((r) => setTimeout(r, 20)); } };
}
const contas = [200, { dominios: [{ conta: 'outra', d: 'outro.mz' }, { conta: 'dono', d: 'exemplo.mz' }] }];

test('alterar senha: só envia senhas iguais com 8 caracteres, para a caixa aberta', async () => {
  const p = pagina((u) => (u.includes('/contas') ? contas : [200, { ok: true }]));
  p.escrever('curta', 'curta'); await p.enviar();
  p.escrever('texto-de-teste', 'outro-de-teste'); await p.enviar();
  assert.equal(p.pedidos.length, 0);
  p.escrever('texto-de-teste', 'texto-de-teste'); await p.enviar();
  assert.deepEqual(p.pedidos[1], { url: '/api/vhost/email', corpo: { acao: 'conta-senha', user: 'geral', senha: 'texto-de-teste', conta: 'dono', dominio: 'exemplo.mz' } });
  assert.deepEqual(p.avisos, ['Senha alterada']);
  assert.ok(p.fechada());
});

test('alterar senha: sem a sessão do painel não diz que mudou', async () => {
  const p = pagina((u) => (u.includes('/contas') ? contas : [401, { erro: 'Inicie sessão no site.' }]));
  p.escrever('texto-de-teste', 'texto-de-teste'); await p.enviar();
  assert.deepEqual(p.avisos, ['Para mudar esta definição, abra o painel e inicie sessão.']);
  assert.ok(!p.fechada());
});

test('«Ações de e-mail»: a ordem guardada aplica-se e uma acção nova não se perde', () => {
  const ordenar = new Function(DEFINICOES_JS.match(/function ordenar[\s\S]*?\n  }\n/)[0] + 'return ordenar')();
  const todas = [['archive', 'Arquivar', 1], ['trash-2', 'Excluir', 1], ['pin', 'Pino', 1]];
  assert.deepEqual(ordenar(todas, [['pin', 0], ['archive', 1], ['já não existe', 1]]).map((a) => [a[0], a[2]]), [['pin', 0], ['archive', 1], ['trash-2', 1]]);
});
