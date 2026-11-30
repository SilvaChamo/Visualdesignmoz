import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { LAST_ACTIVITY_STORAGE_KEY, PANEL_INACTIVITY_MS, getIdleMs, isIdleBeyond, touchPanelActivity } from './session-inactivity.ts';
import { INTEGRACAO_JS } from './vhostmail/integracao.ts';

const guardado = new Map();
globalThis.window = {};
globalThis.localStorage = { getItem: (k) => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, v), removeItem: (k) => guardado.delete(k) };

test('45 minutos, e a actividade de qualquer separador conta', () => {
  assert.equal(PANEL_INACTIVITY_MS, 45 * 60 * 1000);
  guardado.set(LAST_ACTIVITY_STORAGE_KEY, String(Date.now() - 46 * 60 * 1000));
  assert.equal(isIdleBeyond(PANEL_INACTIVITY_MS), true);
  touchPanelActivity(); // outro separador
  assert.ok(getIdleMs() < 1000);
  assert.equal(isIdleBeyond(PANEL_INACTIVITY_MS), false);
});

test('o VhostMail dentro do painel grava a actividade na mesma chave', () => {
  const bloco = INTEGRACAO_JS.slice(INTEGRACAO_JS.indexOf('/* Dentro do painel, o que se faz'), INTEGRACAO_JS.indexOf('/* VhostMail como aplicação no computador'));
  const ouvidos = {};
  const gravado = {};
  const janela = { addEventListener: (e, f) => (ouvidos[e] = f) };
  vm.runInNewContext(bloco, { window: Object.assign(janela, { top: {} }), localStorage: { setItem: (k, v) => (gravado[k] = v) } });
  ouvidos.keydown();
  assert.ok(Number(gravado[LAST_ACTIVITY_STORAGE_KEY]) > 0);
});
