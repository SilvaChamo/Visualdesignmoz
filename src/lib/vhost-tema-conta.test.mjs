import test from 'node:test';
import assert from 'node:assert/strict';
import { temasDasContas } from './vhost-tema-conta.ts';

const verde = { theme: 'light', colorPreset: 'visualweb', customPrimary: '', themeOver: {}, radius: '4px', brand: { name: 'Terra', logo: 'x' } };

test('cada conta vê o seu tema, senão o do plano, senão o de origem; sem logótipo', () => {
  const t = temasDasContas(
    [
      { conta: 'terra', chave: 'uid-1', pacote: 'P' },
      { conta: 'plano', chave: 'uid-2', pacote: 'P' },
      { conta: 'nada', chave: 'conta-nada', pacote: 'Q' },
    ],
    { 'temas-conta/uid-1.json': verde, 'temas-planos.json': { P: 'black' } },
  );
  assert.equal(t.terra.colorPreset, 'visualweb');
  assert.deepEqual(t.terra.brand, { name: 'Terra', logo: '' });
  assert.equal(t.plano.colorPreset, 'black');
  assert.equal(t.nada.colorPreset, 'visualdesign');
});
