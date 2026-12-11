import { NextResponse } from 'next/server';
import { getDaSyncAdmin } from '@/lib/da-sync-schema';
import { acessoConta, CONTA_OK } from '@/lib/vhost-conta-cliente';

/**
 * A conta cujo estado de segurança se pode ver (Silva, 11/12/2026): a de quem tem a sessão, ou a que o painel está a mostrar
 * ao "entrar como" (`?conta=`): o administrador vê qualquer uma; o revendedor, as dos seus clientes. Nunca outra.
 */
export async function contaVista(userId: string, pedida: string) {
  const sb = getDaSyncAdmin();
  if (!sb) return { erro: NextResponse.json({ erro: 'Registo do site indisponível.' }, { status: 503 }) };
  const [{ data: perfil }, { data: registo }] = await Promise.all([
    sb.from('profiles').select('da_username').eq('user_id', userId).maybeSingle(),
    sb.from('panel_users').select('username').eq('auth_user_id', userId).maybeSingle(),
  ]);
  const minha = String(perfil?.da_username || registo?.username || '').trim().toLowerCase();
  const conta = pedida.trim().toLowerCase();
  if (!conta || conta === minha) {
    if (!minha) return { erro: NextResponse.json({ erro: 'A sua conta do site ainda não está ligada a uma conta do servidor.' }, { status: 404 }) };
    return { sb, conta: minha };
  }
  if (!CONTA_OK.test(conta)) return { erro: NextResponse.json({ erro: 'Conta inválida.' }, { status: 400 }) };
  const alvo = await acessoConta(conta);
  if ('erro' in alvo) return { erro: alvo.erro };
  return { sb, conta: alvo.conta };
}

/** A conta e as contas dos clientes dela (quando é revendedora) */
export async function contaEClientes(sb: NonNullable<ReturnType<typeof getDaSyncAdmin>>, conta: string) {
  const { data } = await sb.from('panel_users').select('username, parent_username');
  const filhos = (data || []).filter((r) => String(r.parent_username || '').toLowerCase() === conta).map((r) => String(r.username).toLowerCase());
  return new Set([conta, ...filhos]);
}
