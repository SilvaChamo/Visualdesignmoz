// Os temas das contas que quem entrou pode ver, lidos de uma vez e enviados com os dados do painel: ao entrar numa conta,
// as cores dela estão lá na primeira pintura (antes ficava o tema de origem, vermelho, até o pedido do tema responder —
// Silva, 2/12/2026).
import { executeServerCommand } from '@/lib/server-ssh-exec';
import { VHOST_DIR } from '@/lib/vhost-email-scripts';
import { temasDasContas, type TemaConta } from '@/lib/vhost-tema-conta';
import type { DadosServidor } from '@/components/vhost/servidor';
import type { lerRegisto } from '@/lib/vhost-dados';

// o nome vai dentro do comando: só estes caracteres
const CHAVE = /^(uid|conta)-[A-Za-z0-9_-]+$/;
const lidos = new Map<string, { at: number; saida: string }>();

/** A última leitura serve logo; passado um minuto, lê-se outra por trás (o painel confirma o tema em /api/vhost/tema-conta) */
async function correr(comando: string): Promise<string> {
  const antes = lidos.get(comando);
  if (antes && Date.now() - antes.at < 60_000) return antes.saida;
  const nova = executeServerCommand(comando, { timeoutMs: 5_000 }).then((saida) => {
    lidos.set(comando, { at: Date.now(), saida });
    return saida;
  });
  if (!antes) return nova;
  nova.catch(() => {});
  return antes.saida;
}

export async function lerTemasDasContas(
  dados: DadosServidor,
  reg: Awaited<ReturnType<typeof lerRegisto>>,
  sessao: { userId: string; role: string },
): Promise<Record<string, TemaConta>> {
  // só quem gere (administrador e revendedor) entra noutras contas
  const gere = sessao.role === 'admin' || sessao.role === 'reseller';
  const contas = (gere ? Object.keys(dados.contas) : [dados.me])
    .map((conta) => {
      // o mesmo dono que /api/vhost/tema-conta usa para o nome do ficheiro
      const uid = conta === dados.me ? sessao.userId : reg.contas.get(conta)?.authUserId || [...reg.perfis.values()].find((p) => p.conta === conta)?.userId;
      return { conta, chave: uid ? 'uid-' + uid : 'conta-' + conta, pacote: dados.contas[conta]?.pkg || '' };
    })
    .filter((c) => CHAVE.test(c.chave));
  const nomes = ['temas-planos.json', ...new Set(contas.map((c) => `temas-conta/${c.chave}.json`))];
  const saida = await correr(
    `cd '${VHOST_DIR}' 2>/dev/null && for f in ${nomes.join(' ')}; do [ -f "$f" ] && echo "$f $(base64 < "$f" | tr -d '\\n')"; done; true`,
  );
  const ficheiros: Record<string, unknown> = {};
  for (const linha of saida.split('\n')) {
    const [nome, b64] = linha.split(' ');
    if (!b64) continue;
    try {
      ficheiros[nome] = JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));
    } catch {}
  }
  return temasDasContas(contas, ficheiros);
}
