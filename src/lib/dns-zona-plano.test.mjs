import test from 'node:test';
import assert from 'node:assert/strict';
import { planear } from './dns-zona-plano.ts';

const Z = 'revistaterra.co.mz';
// a zona publicada a 2/12/2026 (o essencial): A da raiz no alojamento antigo
const zona = [
  { id: '9', name: '@', type: 'A', content: '195.35.33.226' },
  { id: '10', name: 'www', type: 'CNAME', content: Z },
  { id: '15', name: '@', type: 'TXT', content: 'v=spf1 a mx ip4:169.58.148.144 -all' },
  { id: '16', name: '_dmarc', type: 'TXT', content: 'v=DMARC1; p=quarantine; pct=25' },
  { id: '17', name: '_imap._tcp', type: 'SRV', content: '0 143 mail.revistaterra.co.mz' },
  { id: '23', name: 'maisagro', type: 'A', content: '195.35.33.226' },
  { id: '25', name: 'ordem', type: 'A', content: '195.35.33.226' },
];
const por = (name, type, content) => planear(zona, Z, { name, type, content });

test('o A da raiz é corrigido sem tocar em maisagro, ordem nem SRV', () => {
  assert.deepEqual(por('@', 'A', '169.58.148.144'), { mudar: '9', apagar: [] });
});

test('www com CNAME fica como está', () => {
  assert.deepEqual(por('www', 'A', '169.58.148.144'), { apagar: [] });
});

test('o SPF é substituído, não duplicado; um TXT diferente é acrescentado', () => {
  assert.deepEqual(por(Z, 'TXT', 'v=spf1 include:spf.brevo.com ip4:169.58.148.144 ~all'), { mudar: '15', apagar: [] });
  assert.deepEqual(por('@', 'TXT', 'brevo-code:abc'), { criar: true, apagar: [] });
});

test('um DMARC estrito nunca é baixado', () => {
  assert.deepEqual(por('_dmarc', 'TXT', 'v=DMARC1; p=quarantine; pct=100'), { apagar: [] });
});

test('o que falta é criado, com o nome completo ou relativo', () => {
  assert.deepEqual(por('brevo1._domainkey.' + Z, 'CNAME', 'b1.revistaterra-co-mz.dkim.brevo.com'), { criar: true, apagar: [] });
});

test('o que já está certo não muda (com ou sem ponto final e aspas)', () => {
  assert.deepEqual(por('www', 'CNAME', Z + '.'), { apagar: [] });
  assert.deepEqual(por('@', 'TXT', '"v=spf1 a mx ip4:169.58.148.144 -all"'), { apagar: [] });
});
