import { NextRequest, NextResponse } from 'next/server';
import { requirePanelBootstrapAccess } from '@/lib/panel-api-auth';
import { contaVista } from '@/lib/seguranca-contas-acesso';
import { relatorioDaConta } from '@/lib/seguranca-contas';

export const dynamic = 'force-dynamic';

/**
 * /api/vhost/estado-conta — «Estado da conta» no menu do utilizador (Silva, 11/12/2026): o relatório de segurança da
 * conta que o painel mostra (sites, formulários, boas práticas), sem o resto do servidor. Vem da verificação diária das 01:00.
 * GET            a conta de quem tem a sessão
 * GET ?conta=    a conta que se está a ver ao "entrar como" (só o administrador, ou o revendedor nas dos seus clientes)
 */
export async function GET(req: NextRequest) {
  const auth = await requirePanelBootstrapAccess();
  if ('error' in auth) return NextResponse.json({ erro: 'Inicie sessão no site.' }, { status: auth.error.status });
  const alvo = await contaVista(auth.user.id, req.nextUrl.searchParams.get('conta') || '');
  if ('erro' in alvo) return alvo.erro;
  return NextResponse.json(await relatorioDaConta(alvo.conta), { headers: { 'Cache-Control': 'no-store' } });
}
