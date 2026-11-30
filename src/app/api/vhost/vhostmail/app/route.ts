import { NextRequest, NextResponse } from 'next/server';
import { requirePanelBootstrapAccess } from '@/lib/panel-api-auth';
import { createClient } from '@/utils/supabase/server';
import { desligarAplicacao, ligarAplicacao, retirarAplicacoes } from '@/lib/vhostmail/app-sessao';

export const dynamic = 'force-dynamic';

/**
 * POST /api/vhost/vhostmail/app  { acao }  — a sessão própria da aplicação VhostMail instalada (ver lib/vhostmail/app-sessao.ts)
 *  • 'ligar'   (com a sessão do painel): este navegador recebe a sessão da aplicação
 *  • 'sair'    : este navegador deixa de a ter («Sair» dentro da aplicação)
 *  • 'revogar' (com sessão iniciada): as aplicações dos outros aparelhos deixam de entrar (palavra-passe mudada, outras sessões)
 */
export async function POST(req: NextRequest) {
  const origem = req.headers.get('sec-fetch-site');
  if (origem && origem !== 'same-origin') return NextResponse.json({ erro: 'Pedido recusado.' }, { status: 403 });
  const { acao } = (await req.json().catch(() => ({}))) as { acao?: unknown };
  if (acao === 'sair') {
    await desligarAplicacao();
    return NextResponse.json({ ok: true });
  }
  if (acao !== 'ligar' && acao !== 'revogar') return NextResponse.json({ erro: 'Pedido inválido.' }, { status: 400 });
  const recusa = (status: number) => NextResponse.json({ erro: 'Inicie sessão no painel.' }, { status });
  try {
    if (acao === 'ligar') {
      const auth = await requirePanelBootstrapAccess();
      if ('error' in auth) return recusa(auth.error.status);
      await ligarAplicacao(auth.user.id);
    } else {
      // sem os 2 passos de propósito: retirar nunca dá acesso a ninguém, e a nova palavra-passe define-se antes do código
      const { data } = await (await createClient()).auth.getUser();
      if (!data.user) return recusa(401);
      await retirarAplicacoes(data.user.id, true);
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ erro: 'O painel está ocupado. Tente outra vez dentro de instantes.' }, { status: 503 });
  }
}
