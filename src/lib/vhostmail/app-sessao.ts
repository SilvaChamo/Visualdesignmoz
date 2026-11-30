// A sessão própria da aplicação VhostMail instalada (Silva, 30/11/2026: «basta se instalar o app deve ficar sem ser afectado com acções
// automáticas do painel, mas sempre ligado»). A aplicação partilha os cookies com o navegador, por isso qualquer saída do painel a
// desligava. Ao abrir como aplicação, com a sessão do painel válida, recebe um cookie só dela (assinado pelo servidor, que o código da
// página não lê, e só enviado para /api/vhost), aceite pelas rotas do correio quando já não há sessão do painel. Sai com o «Sair» da
// própria aplicação; deixa de valer quando se muda a palavra-passe, em «Terminar as outras sessões», ou se a conta é apagada ou suspensa.
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { papelDoUtilizador, requirePanelBootstrapAccess, type PanelBootstrapAuthSuccess } from '@/lib/panel-api-auth';
import { temDoisPassos } from '@/lib/mfa-sessao';
import { aindaVale, assinar, ler } from './app-chave';
import { COOKIE_APP } from './app-rotas';

const segredo = () => process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const servidor = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, segredo(), { auth: { persistSession: false, autoRefreshToken: false } });

/** 400 dias é o máximo que os navegadores guardam; cada abertura da aplicação volta a contá-los */
const opcoes = (maxAge = 400 * 86_400) => ({ httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' as const, path: '/api/vhost', maxAge });

/** a conta confirma-se no servidor de autenticação e o resultado guarda-se 5 minutos */
const guardados = new Map<string, { ate: number; user: PanelBootstrapAuthSuccess['user'] }>();

async function daAplicacao(valor: string): Promise<PanelBootstrapAuthSuccess | null> {
  const a = ler(valor, segredo());
  if (!a) return null;
  const g = guardados.get(valor);
  if (g && g.ate > Date.now()) return { user: g.user };
  const sb = servidor();
  const { data, error } = await sb.auth.admin.getUserById(a.u);
  // conta apagada: recusa; servidor de autenticação em baixo: erro (a aplicação tenta outra vez, não se dá por desligada)
  if (error && error.status !== 404) throw error;
  const conta = data?.user;
  if (!conta || !aindaVale(a, conta, temDoisPassos(conta))) return null;
  const role = await papelDoUtilizador(sb, conta);
  if (!role) return null;
  const user = { id: conta.id, email: (conta.email || '').toLowerCase(), role };
  if (guardados.size > 500) guardados.clear();
  guardados.set(valor, { ate: Date.now() + 5 * 60_000, user });
  return { user };
}

/** Para as rotas do correio: a sessão do painel; sem ela (terminada ou a meio dos 2 passos), a da aplicação instalada */
export async function acessoCorreio(): Promise<PanelBootstrapAuthSuccess | { error: NextResponse }> {
  const jar = await cookies();
  const valor = jar.get(COOKIE_APP)?.value;
  if (!valor) return requirePanelBootstrapAccess();
  const temPainel = jar.getAll().some((c) => /^sb-.+-auth-token(\.\d+)?$/.test(c.name));
  const painel = temPainel ? await requirePanelBootstrapAccess() : null;
  if (painel && !('error' in painel)) return painel;
  try {
    const app = await daAplicacao(valor);
    if (app) return app;
  } catch {
    return { error: NextResponse.json({ erro: 'O painel está ocupado. Tente outra vez dentro de instantes.' }, { status: 503 }) };
  }
  return painel ?? requirePanelBootstrapAccess();
}

/** Dá (ou renova) a sessão da aplicação a quem tem a do painel válida */
export async function ligarAplicacao(userId: string): Promise<void> {
  const { data, error } = await servidor().auth.admin.getUserById(userId);
  if (error || !data.user) throw error || new Error('Conta não encontrada.');
  const valor = assinar({ u: userId, v: Number(data.user.app_metadata?.vm_app_v) || 0, f: temDoisPassos(data.user) ? 1 : 0 }, segredo());
  (await cookies()).set(COOKIE_APP, valor, opcoes());
}

/** Ao abrir a aplicação: os 400 dias contam outra vez */
export async function renovarAplicacao(): Promise<void> {
  const jar = await cookies();
  const valor = jar.get(COOKIE_APP)?.value;
  if (valor && ler(valor, segredo())) jar.set(COOKIE_APP, valor, opcoes());
}

export async function desligarAplicacao(): Promise<void> {
  (await cookies()).set(COOKIE_APP, '', opcoes(0));
}

/** Retira a sessão a todas as aplicações desta conta; a deste navegador, se for da mesma conta e `manterEsta`, volta a ser dada */
export async function retirarAplicacoes(userId: string, manterEsta = false): Promise<void> {
  const sb = servidor();
  const { data, error } = await sb.auth.admin.getUserById(userId);
  if (error || !data.user) throw error || new Error('Conta não encontrada.');
  // só continua ligada a que ainda valia antes (retirar nunca volta a dar uma sessão já retirada, nem sobe o nível dela)
  const a = ler((await cookies()).get(COOKIE_APP)?.value || '', segredo());
  const mantem = manterEsta && a?.u === userId && aindaVale(a, data.user, temDoisPassos(data.user)) ? a : null;
  const v = (Number(data.user.app_metadata?.vm_app_v) || 0) + 1;
  const gravado = await sb.auth.admin.updateUserById(userId, { app_metadata: { ...data.user.app_metadata, vm_app_v: v } });
  if (gravado.error) throw gravado.error;
  guardados.clear();
  if (mantem) (await cookies()).set(COOKIE_APP, assinar({ ...mantem, v }, segredo()), opcoes());
}
