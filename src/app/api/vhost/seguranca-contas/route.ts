import { NextRequest, NextResponse } from 'next/server';
import { requirePanelBootstrapAccess } from '@/lib/panel-api-auth';
import { contaEClientes, contaVista } from '@/lib/seguranca-contas-acesso';
import { lerRelatorio, lerRelatorioAoVivo, verificarContas } from '@/lib/seguranca-contas';

export const dynamic = 'force-dynamic';

/**
 * /api/vhost/seguranca-contas — menu «Segurança das contas» do painel.
 * GET  → { relatorio, emCurso, escopo }: o administrador vê todas as contas e o servidor; com ?conta= (painel de uma revenda), só os
 *        sites dessa conta e dos seus clientes, mais o separador Servidor igual ao do administrador (Silva, 11/12/2026)
 * POST → começa uma verificação agora (continua em segundo plano): o administrador no seu painel verifica todas as contas; a revenda, ou o
 *        administrador ao "entrar como" ela (?conta=), só a conta que está a ver, sem mexer nas outras
 */
export async function GET(req: NextRequest) {
  const auth = await requirePanelBootstrapAccess();
  if ('error' in auth) return NextResponse.json({ erro: 'Inicie sessão no site.' }, { status: auth.error.status });
  const cab = { 'Cache-Control': 'no-store' };
  const pedida = req.nextUrl.searchParams.get('conta') || '';
  // sem `conta`, o administrador vê todas as contas e o servidor; com `conta` (painel de uma revenda, mesmo ao "entrar como"
  // nela), só os sites dessa conta e das dos seus clientes — nunca a lista das outras contas
  if (!pedida && auth.user.role === 'admin') return NextResponse.json({ ...(await lerRelatorioAoVivo()), escopo: 'admin' }, { headers: cab });
  if (auth.user.role !== 'admin' && auth.user.role !== 'reseller') return NextResponse.json({ erro: 'Só o administrador ou o revendedor vê esta página.' }, { status: 403 });
  const alvo = await contaVista(auth.user.id, pedida);
  if ('erro' in alvo) return alvo.erro;
  const meus = await contaEClientes(alvo.sb, alvo.conta);
  const { relatorio, emCurso } = await lerRelatorioAoVivo();
  const minhas = relatorio ? relatorio.contas.filter((c) => meus.has(c.conta)) : [];
  const propria = minhas.find((c) => c.conta === alvo.conta);
  return NextResponse.json({ relatorio: relatorio ? { ...relatorio, geradoEm: propria?.geradoEm || relatorio.geradoEm, contas: minhas } : null, emCurso, escopo: 'revenda' }, { headers: cab });
}

const ultimaPorConta = new Map<string, number>();

export async function POST(req: NextRequest) {
  const auth = await requirePanelBootstrapAccess();
  if ('error' in auth) return NextResponse.json({ erro: 'Inicie sessão no site.' }, { status: auth.error.status });
  if (auth.user.role !== 'admin' && auth.user.role !== 'reseller') return NextResponse.json({ erro: 'Só o administrador ou o revendedor faz esta verificação.' }, { status: 403 });
  const pedida = req.nextUrl.searchParams.get('conta') || '';
  // a revenda (e o administrador ao "entrar como" ela) verifica só a conta que está a ver; só o administrador, no seu painel, verifica todas
  let conta: string | undefined;
  if (pedida || auth.user.role !== 'admin') {
    const alvo = await contaVista(auth.user.id, pedida);
    if ('erro' in alvo) return alvo.erro;
    conta = alvo.conta;
    if (Date.now() - (ultimaPorConta.get(conta) || 0) < 5 * 60_000) return NextResponse.json({ erro: 'Esta conta foi verificada há pouco. Espere alguns minutos.' }, { status: 429 });
    ultimaPorConta.set(conta, Date.now());
  }
  if ((await lerRelatorio()).emCurso) return NextResponse.json({ erro: 'Já está a correr uma verificação.' }, { status: 409 });
  void verificarContas(conta);
  return NextResponse.json({ ok: true, iniciado: true }, { status: 202 });
}
