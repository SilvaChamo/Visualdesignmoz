/**
 * Segurança das contas (Silva, 10/12/2026): todos os dias à 01:00 (/api/cron/seguranca-contas) o servidor verifica cada
 * conta (WordPress e plugins, ficheiros abertos ao público, formulários, certificados, PHP…) só em leitura e guarda o
 * relatório; o menu «Segurança das contas» do painel mostra-o. Há aviso (mensagem + e-mail) quando surge um problema
 * grave novo. A verificação em si está em seguranca-contas-py.ts.
 */
import { executeServerCommand } from '@/lib/server-ssh-exec';
import { avisarAdmins } from '@/lib/avisos-admin';
import { PY_SEGURANCA } from '@/lib/seguranca-contas-py';
import { lerServidor } from '@/lib/vhost-servidor';

export type Estado = 'ok' | 'dica' | 'atencao' | 'critico';
export type Verificacao = { id: string; titulo: string; estado: Estado; detalhe: string; pratica: string };
export type Formulario = { tipo: string; onde: string; protecoes: string[]; estado: Estado; nota: string };
export type DominioRel = { dominio: string; wordpress: { versao: string; admins: string[] } | null; checks: Verificacao[]; formularios: Formulario[] };
export type ContaRel = { geradoEm?: string; conta: string; estado: 'bom' | 'atencao' | 'vulneravel'; criticos: number; atencoes: number; suspensa: boolean; dominios: DominioRel[]; checks: Verificacao[] };
export type Relatorio = { geradoEm: string; duracaoS: number; servidor: Verificacao[]; contas: ContaRel[] };

// O relatório fica no servidor. No servidor o site corre lá (a execução é local); no computador de quem desenvolve vai por SSH ao
// mesmo ficheiro: assim o painel mostra sempre o mesmo relatório, sem ficheiros de teste.
const FICHEIRO = '/var/lib/visualdesign/seguranca-contas.json';
let aCorrer = false;
let iniciadoEm = 0;

export async function lerRelatorio(): Promise<{ relatorio: Relatorio | null; emCurso: boolean }> {
  let relatorio: Relatorio | null = null;
  try {
    const txt = await executeServerCommand(`cat ${FICHEIRO} 2>/dev/null || true`, { timeoutMs: 20_000 });
    relatorio = txt.trim() ? (JSON.parse(txt) as Relatorio) : null;
  } catch {
    relatorio = null;
  }
  return { relatorio, emCurso: aCorrer };
}

/**
 * O relatório para o painel, com o espaço em disco do servidor lido da mesma leitura que os cartões do painel («Disco», no painel
 * do administrador) e com a mesma conta (GB usados de GB totais, uma casa decimal): o separador «Servidor» nunca pode mostrar
 * números diferentes dos cartões (Silva, 11/12/2026). O resto do relatório vem da verificação das 01:00.
 */
export async function lerRelatorioAoVivo(): Promise<{ relatorio: Relatorio | null; emCurso: boolean }> {
  const r = await lerRelatorio();
  if (!r.relatorio) return r;
  try {
    const { discoUsado, discoTotal } = (await lerServidor()).recursos;
    const gb = (b: number) => Math.round((b / 1024 ** 3) * 10) / 10;
    const pt = (n: number) => String(n).replace('.', ',');
    const usado = gb(discoUsado), total = gb(discoTotal);
    const pct = total ? Math.min(100, Math.round((usado / total) * 1000) / 10) : 0;
    const disco: Verificacao = {
      id: 'disco',
      titulo: 'Espaço em disco',
      estado: pct >= 95 ? 'critico' : pct >= 85 ? 'atencao' : 'ok',
      detalhe: pt(usado) + ' GB de ' + pt(total) + ' GB · ' + pt(pct) + '% usado.',
      pratica: 'Manter menos de 85% ocupado.',
    };
    const servidor = r.relatorio.servidor.some((k) => k.id === 'disco') ? r.relatorio.servidor.map((k) => (k.id === 'disco' ? disco : k)) : [...r.relatorio.servidor, disco];
    return { ...r, relatorio: { ...r.relatorio, servidor } };
  } catch {
    return r;
  }
}

/** O relatório de uma só conta (para o próprio cliente ver, sem o resto do servidor) */
export async function relatorioDaConta(conta: string): Promise<{ conta: ContaRel | null; geradoEm: string | null }> {
  const { relatorio } = await lerRelatorio();
  return { conta: relatorio?.contas.find((c) => c.conta === conta) || null, geradoEm: relatorio?.geradoEm || null };
}

const chavesGraves = (r: Relatorio | null): Set<string> => {
  const s = new Set<string>();
  if (!r) return s;
  for (const k of r.servidor || []) if (k.estado === 'critico') s.add('servidor|' + k.id);
  for (const c of r.contas) {
    for (const k of c.checks) if (k.estado === 'critico') s.add(`${c.conta}||${k.id}`);
    for (const d of c.dominios) for (const k of d.checks) if (k.estado === 'critico') s.add(`${c.conta}|${d.dominio}|${k.id}`);
  }
  return s;
};

async function executar(conta?: string): Promise<Relatorio | null> {
  const b64 = (x: string) => Buffer.from(x, 'utf8').toString('base64');
  const out = await executeServerCommand(`echo ${b64(PY_SEGURANCA)} | base64 -d | python3 - ${b64(JSON.stringify(conta ? { conta } : {}))} 2>/dev/null`, { timeoutMs: 15 * 60_000 });
  const l = out.split('\n').reverse().find((x) => x.trim().startsWith('{'));
  try {
    return l ? (JSON.parse(l) as Relatorio) : null;
  } catch {
    return null;
  }
}

/**
 * Corre a verificação (uma de cada vez), grava o relatório e avisa dos problemas graves novos. Com `conta` (a revenda a verificar a
 * sua conta; Silva, 11/12/2026) só verifica essa conta e troca-a no relatório: as outras contas e o servidor ficam como estavam.
 */
export async function verificarContas(conta?: string): Promise<{ ok: boolean; erro?: string; novos?: number }> {
  if (aCorrer && Date.now() - iniciadoEm < 20 * 60_000) return { ok: false, erro: 'Já está a correr.' };
  aCorrer = true;
  iniciadoEm = Date.now();
  try {
    const anterior = (await lerRelatorio()).relatorio;
    let r = await executar(conta);
    if (!r || !Array.isArray(r.contas)) return { ok: false, erro: 'O servidor não devolveu o relatório.' };
    if (conta) {
      const feita = r.contas.map((c) => ({ ...c, geradoEm: r!.geradoEm }));
      r = anterior
        ? { ...anterior, contas: [...anterior.contas.filter((c) => c.conta !== conta), ...feita] }
        : { ...r, contas: feita };
    }
    const b64 = Buffer.from(JSON.stringify(r), 'utf8').toString('base64');
    await executeServerCommand(`install -d -m 755 /var/lib/visualdesign && echo ${b64} | base64 -d > ${FICHEIRO}.novo && mv ${FICHEIRO}.novo ${FICHEIRO}`, { timeoutMs: 30_000 });
    const antes = chavesGraves(anterior);
    const novas = [...chavesGraves(r)].filter((k) => !antes.has(k));
    if (novas.length) {
      const linhas: string[] = [];
      for (const c of r.contas)
        for (const d of c.dominios) for (const k of d.checks) if (k.estado === 'critico' && novas.includes(`${c.conta}|${d.dominio}|${k.id}`)) linhas.push(`• ${c.conta} · ${d.dominio} — ${k.titulo}: ${k.detalhe}`);
      for (const k of r.servidor || []) if (k.estado === 'critico' && novas.includes('servidor|' + k.id)) linhas.push(`• Servidor — ${k.titulo}: ${k.detalhe}`);
      await avisarAdmins(
        `Segurança das contas: ${novas.length} problema${novas.length === 1 ? ' grave' : 's graves'} ${anterior ? 'novo' + (novas.length === 1 ? '' : 's') : 'encontrado' + (novas.length === 1 ? '' : 's')}`,
        ['A verificação diária encontrou:', '', ...linhas.slice(0, 25), '', 'Veja o relatório de cada conta em Admin › Segurança das contas.'].join('\n'),
        { email: true, tipo: 'error' },
      );
    }
    return { ok: true, novos: novas.length };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : 'Erro interno' };
  } finally {
    aCorrer = false;
  }
}
