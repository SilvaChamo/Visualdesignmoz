import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// a função vive no texto do JavaScript do VhostMail: tira-se daí e corre-se com um tradutor de faz-de-conta
const js = readFileSync(new URL('./vhostmail/cliente.ts', import.meta.url), 'utf8');
const fonte = js.slice(js.indexOf('function noAparelho('), js.indexOf('function textoDe('));
const carrega = (window) => new Function('window', fonte + ';return noAparelho')(window);

const falso = (lingua, pedidos = [], confidence = 0.99) => ({
  LanguageDetector: { create: async () => ({ detect: async () => [{ detectedLanguage: lingua, confidence }] }) },
  Translator: { create: async () => ({ translate: async (t) => (pedidos.push(t), t.toUpperCase()) }) },
});

test('traduz no aparelho a mensagem inteira, sem limite, e mantém os parágrafos', async () => {
  const pedidos = [];
  const comprida = 'word '.repeat(3000).trim(); // 15 000 caracteres numa só linha
  const r = await carrega(falso('en', pedidos))('hello', 'first\n\n' + comprida + '\nLast');
  assert.equal(r.idioma, 'en');
  assert.deepEqual(r.traducoes, ['HELLO', 'FIRST\n\n' + comprida.toUpperCase() + '\nLAST']);
  assert.ok(pedidos.every((p) => p.length <= 2000));
});

test('junta as frases partidas a meio da linha, mas não os parágrafos', async () => {
  const a = 'this is a long plain text line that was wrapped by the sender';
  const r = await carrega(falso('en'))('', a + '\r\nand goes on here.\r\nNew line');
  assert.equal(r.traducoes[1], (a + ' and goes on here.\nNew line').toUpperCase());
});

test('já em português não traduz; sem tradutor ou sem língua passa ao servidor', async () => {
  assert.deepEqual(await carrega(falso('pt'))('Olá', 'Bom dia'), { idioma: 'pt' });
  await assert.rejects(carrega({})('a', 'b'));
  await assert.rejects(carrega(falso('und'))('a', 'b'));
  await assert.rejects(carrega(falso('so', [], 0.2))('', 'Ok, thanks'));
});
