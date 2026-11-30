import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { COPIAR_PY } from './vhost-email-scripts.ts';

// corre o programa de cópia do servidor com um IMAP de faz-de-conta (nenhuma ligação é feita)
const FALSO = `
import imaplib, json, re, sys
cena = json.load(open(sys.argv[3]))
destino = {'INBOX': []}
class M:
    def __init__(s, pastas, marcas, sep): s.p, s.marcas, s.sep, s.sel = pastas, marcas, sep, None
    def login(s, u, p): pass
    def list(s): return 'OK', [('(%s) "%s" "%s"' % (s.marcas.get(n, ''), s.sep, n)).encode() for n in s.p]
    def create(s, n): s.p.setdefault(n.strip('"'), [])
    def subscribe(s, n): pass
    def select(s, n, readonly=False): s.sel = n.strip('"'); return ('OK' if s.sel in s.p else 'NO'), []
    def uid(s, cmd, *a):
        l = s.p[s.sel]
        if cmd == 'SEARCH': return 'OK', [' '.join(str(i + 1) for i in range(len(l))).encode()]
        return 'OK', [(b'FLAGS () ', ('Message-ID: <%s>\\r\\n\\r\\ntexto' % l[int(u) - 1]).encode()) for u in a[0].split(b',')]
    def append(s, n, f, d, corpo):
        if cena.get('cheia'): return 'NO', [b'[OVERQUOTA] Quota exceeded']
        s.p[n.strip('"')].append(re.search(rb'<(.*?)>', corpo).group(1).decode()); return 'OK', []
origem = M(cena['pastas'], cena['marcas'], '/')
class Falso:
    error = imaplib.IMAP4.error
    def __new__(c, *a): return M(destino, {}, '.')
imaplib.IMAP4_SSL = lambda *a, **k: origem
imaplib.IMAP4 = Falso
codigo = open(sys.argv[1]).read()
sys.argv = [sys.argv[1], sys.argv[2]]
exec(compile(codigo, 'copiar.py', 'exec'), {'__name__': '__main__'})
print(json.dumps(destino))
`;

function correr(cena) {
  const d = mkdtempSync(join(tmpdir(), 'copiar-'));
  try {
    const lado = { host: 'x', user: 'u', senha: 's' };
    writeFileSync(join(d, 'copiar.py'), COPIAR_PY);
    writeFileSync(join(d, 'falso.py'), FALSO);
    writeFileSync(join(d, 'cena.json'), JSON.stringify(cena));
    writeFileSync(join(d, 'm.cfg'), JSON.stringify({ id: 'm', tipo: 'importar', origem: 'a', destino: 'b', servidorOrigem: 'x', servidorDestino: 'y', o: lado, d: { ...lado, local: true } }));
    const out = execFileSync('python3', ['-I', join(d, 'falso.py'), join(d, 'copiar.py'), join(d, 'm.cfg'), join(d, 'cena.json')], { encoding: 'utf8' });
    return { caixa: JSON.parse(out), estado: JSON.parse(readFileSync(join(d, 'm.json'), 'utf8')) };
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
}

const GMAIL = {
  pastas: { '[Gmail]/Important': ['b', 'c'], '[Gmail]/All Mail': ['a', 'b', 'c'], INBOX: ['a', 'b'] },
  marcas: { '[Gmail]/All Mail': '\\All \\HasNoChildren', '[Gmail]/Important': '\\Important' },
};

test('Gmail: cada mensagem é copiada uma vez e as arquivadas ficam na «All Mail»', () => {
  const { caixa, estado } = correr(GMAIL);
  assert.deepEqual(caixa, { INBOX: ['a', 'b'], '[Gmail].All Mail': ['c'], '[Gmail].Important': [] });
  assert.equal(estado.estado, 'terminada');
  assert.equal(estado.copiadas, 3);
});

test('caixa cheia: a cópia falha e diz porquê, sem contar como copiada', () => {
  const { estado } = correr({ ...GMAIL, cheia: true });
  assert.equal(estado.estado, 'falhou');
  assert.match(estado.erro, /caixa está cheia/);
  assert.equal(estado.copiadas, 0);
});
