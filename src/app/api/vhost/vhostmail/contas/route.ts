import { NextRequest, NextResponse } from 'next/server';
import { requirePanelBootstrapAccess } from '@/lib/panel-api-auth';
import { caixasDaSessao, EMAIL_RE } from '@/lib/vhostmail/acesso';

export const dynamic = 'force-dynamic';

/**
 * GET /api/vhost/vhostmail/contas?aberta=<caixa aberta>&ver=<a@x,b@y> — sem senha: a sessão do painel já vê as caixas.
 *  • `contas`: as caixas da conta a que a caixa aberta pertence (para «Adicionar conta»; nunca as de outras contas nem as do servidor)
 *  • `dominios`: os domínios com e-mail dessas contas (para «Criar um novo e-mail»)
 *  • `validas`: dos endereços de `ver` (lembrados neste navegador, que pode ter sido usado por outra conta), os que esta sessão pode abrir
 */
export async function GET(req: NextRequest) {
  const auth = await requirePanelBootstrapAccess();
  if ('error' in auth) return NextResponse.json({ erro: 'Inicie sessão no painel.' }, { status: auth.error.status });
  const sp = req.nextUrl.searchParams;
  const aberta = (sp.get('aberta') || '').trim().toLowerCase();
  const ver = (sp.get('ver') || '').split(',').map((x) => x.trim().toLowerCase()).filter((x) => EMAIL_RE.test(x)).slice(0, 30);
  try {
    const { suas, dominios, todas } = await caixasDaSessao({ userId: auth.user.id, email: auth.user.email || '', role: auth.user.role }, EMAIL_RE.test(aberta) ? aberta : '');
    return NextResponse.json({ contas: suas.map((c) => c.end), dominios, validas: ver.filter((x) => todas.has(x)) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ erro: 'O painel está ocupado. Tente outra vez dentro de instantes.' }, { status: 503 });
  }
}
