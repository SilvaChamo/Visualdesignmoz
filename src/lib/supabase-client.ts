'use client'

import { createBrowserClient } from '@supabase/ssr'
import type { User } from '@supabase/supabase-js'
import {
  resolveUserRole,
  type UserRole,
} from '@/lib/user-roles'
import { defaultLandingPath, isEncomendasAccount } from '@/lib/panel-origin'
import { getOAuthCallbackUrl } from '@/lib/oauth-callback'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co'
const supabaseAnonKey =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY ||
  'placeholder-key'

// Host-only (sem `domain`) — de propósito, para ficar igual ao que o
// servidor já grava (ver getSharedAuthCookieDomain em panel-origin.ts).
// `domain: '.visualdesignmoz.com'` já causou dois problemas reais: enviava o
// cookie de sessão também para host.visualdesignmoz.com (DirectAdmin),
// rebentando o limite de 4KB de headers e devolvendo erro 500 lá; e criava
// uma sessão diferente da que o browser lê depois (o cookie do servidor é
// host-only), fazendo o cliente falhar a autenticar mesmo com sessão válida.
function resolveBrowserCookieOptions() {
  if (typeof window === 'undefined') {
    return { path: '/', sameSite: 'lax' as const }
  }
  const secure = window.location.protocol === 'https:'
  return { path: '/', sameSite: 'lax' as const, secure }
}

let browserClient: ReturnType<typeof createBrowserClient> | null = null

function getBrowserClient() {
  if (typeof window === 'undefined') {
    throw new Error('Supabase browser client só está disponível no browser')
  }
  if (!browserClient) {
    browserClient = createBrowserClient(supabaseUrl, supabaseAnonKey, {
      auth: { flowType: 'pkce', detectSessionInUrl: false },
      cookieOptions: resolveBrowserCookieOptions(),
    })
  }
  return browserClient
}

/** Copia sessão OAuth para cookies do browser (UI) e do servidor (proxy). */
export async function syncCookieSessionFromOAuth(session: {
  access_token: string
  refresh_token: string
}) {
  const syncRes = await fetch('/api/auth/sync-session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({
      access_token: session.access_token,
      refresh_token: session.refresh_token,
    }),
  })
  if (!syncRes.ok) {
    const payload = (await syncRes.json().catch(() => null)) as { error?: string } | null
    throw new Error(payload?.error || 'Não foi possível guardar a sessão')
  }

  const { error } = await getBrowserClient().auth.setSession({
    access_token: session.access_token,
    refresh_token: session.refresh_token,
  })
  if (error) throw error
}

/** Cliente Supabase só no browser — evita PKCE perdido em pré-render do servidor. */
export const supabase = new Proxy({} as ReturnType<typeof createBrowserClient>, {
  get(_target, prop) {
    const client = getBrowserClient() as Record<string | symbol, unknown>
    const value = client[prop]
    return typeof value === 'function' ? value.bind(client) : value
  },
})

// Tipos para o nosso sistema
export interface Cliente {
  id: string
  nome: string
  email: string
  telefone?: string
  empresa?: string
  morada?: string
  cidade?: string
  pais: string
  status: 'active' | 'suspended' | 'inactive'
  data_cadastro: string
  ultimo_acesso?: string
  observacoes?: string
  created_at: string
  updated_at: string
}

export interface SiteCliente {
  id: string
  cliente_id: string
  dominio: string
  titulo_site?: string
  descricao?: string
  plano: 'basic' | 'premium' | 'enterprise' | 'custom'
  preco_mensal: number
  moeda: string
  data_criacao: string
  data_renovacao?: string
  status: 'active' | 'suspended' | 'expired' | 'pending'
  panel_id?: number
  ssl: boolean
  created_at: string
  updated_at: string
}

export interface Pagamento {
  id: string
  cliente_id: string
  site_id: string
  valor: number
  moeda: string
  data_pagamento?: string
  data_vencimento: string
  metodo_pagamento: 'mpesa' | 'transferencia' | 'paypal' | 'multicaixa' | 'referencia' | 'cash'
  status: 'pending' | 'paid' | 'overdue' | 'cancelled' | 'refunded'
  referencia?: string
  descricao?: string
  created_at: string
  updated_at: string
}

export interface Notificacao {
  id: string
  cliente_id?: string
  site_id?: string
  pagamento_id?: string
  tipo: string
  titulo: string
  mensagem: string
  data_envio?: string
  data_leitura?: string
  status: 'pending' | 'sent' | 'delivered' | 'read' | 'failed'
  canal: 'email' | 'sms' | 'dashboard' | 'whatsapp'
  prioridade: 'low' | 'normal' | 'high' | 'urgent'
  automatica: boolean
  template_usado?: string
  created_at: string
}

export interface EmailConta {
  id: string
  cliente_id: string
  site_id: string
  email: string
  senha_servidor?: string
  quota_mb: number
  quota_usada_mb: number
  status: 'active' | 'suspended' | 'deleted'
  tipo_conta: 'mailbox' | 'forwarder' | 'alias'
  email_encaminhamento?: string
  auto_resposta: boolean
  auto_resposta_texto?: string
  spam_protection: boolean
  created_at: string
  updated_at: string
}

export interface TicketSuporte {
  id: string
  cliente_id?: string
  site_id?: string
  assunto: string
  descricao: string
  categoria: 'general' | 'technical' | 'billing' | 'domain' | 'email' | 'ssl' | 'backup'
  prioridade: 'low' | 'normal' | 'high' | 'urgent'
  status: 'open' | 'in_progress' | 'waiting_client' | 'resolved' | 'closed'
  atribuido_a?: string
  created_at: string
  updated_at: string
  resolvido_em?: string
}

// Funções de autenticação
export class LoginRateLimitError extends Error {
  /** quanto falta para poder tentar outra vez (do `Retry-After`); 0 = não se sabe */
  segundos: number
  constructor(message: string, segundos = 0) {
    super(message)
    this.name = 'LoginRateLimitError'
    this.segundos = segundos
  }
}

/** O navegador não chegou ao servidor de login: o site abriu (passa pela Cloudflare), mas o login liga directo ao
 *  servidor — quase sempre é o IP bloqueado pela protecção do servidor (fail2ban), não a palavra-passe. */
export type FalhaLigacao = 'ip' | 'internet' | 'servidor'
export const MSG_LIGACAO: Record<FalhaLigacao, string> = {
  ip: 'Sem ligação ao servidor de login: o servidor bloqueou o acesso a partir do seu IP por demasiadas tentativas falhadas nesta rede (por exemplo, uma aplicação de e-mail com uma palavra-passe antiga). Peça ao suporte para desbloquear o IP.',
  internet: 'Sem ligação à internet. Verifique a rede e tente outra vez.',
  servidor: 'O servidor de login não está a responder. Tente outra vez daqui a um minuto.',
}

export class LoginNetworkError extends Error {
  readonly tipo: FalhaLigacao
  constructor(tipo: FalhaLigacao) {
    super(MSG_LIGACAO[tipo])
    this.name = 'LoginNetworkError'
    this.tipo = tipo
  }
}

/** Sem resposta do servidor de login (rede, IP bloqueado) ou servidor em baixo — nunca é "palavra-passe errada" */
function erroDeLigacao(e: unknown): LoginNetworkError | null {
  const err = e as { name?: string; status?: number; message?: string } | null
  const msg = String(err?.message || '')
  const semResposta = err?.status === 0 || err instanceof TypeError || /failed to fetch|load failed|networkerror|fetch failed/i.test(msg)
  if (semResposta) {
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false
    return new LoginNetworkError(offline ? 'internet' : 'ip')
  }
  if (err?.name === 'AuthRetryableFetchError') return new LoginNetworkError('servidor')
  return null
}

export const auth = {
  // Login — Auth primeiro; fallback com password guardada (ProvisualCorporate)
  async signIn(loginId: string, password: string) {
    let normalizedEmail = loginId.trim().toLowerCase();

    // Tradução de Nome de Utilizador para Email e sincronização de credenciais
    if (!normalizedEmail.includes('@')) {
      try {
        const r = await fetch('/api/vhost/entrar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ utilizador: normalizedEmail, senha: password }),
        });
        const j = (await r.json().catch(() => ({}))) as { email?: string; sessao?: boolean };
        if (j.email) {
          normalizedEmail = j.email.toLowerCase();
          // O servidor já entrou com esta palavra-passe e deixou a sessão nos cookies da resposta: usa-se essa, sem
          // voltar a entrar aqui (era a segunda espera pelo Supabase no login). Se não estiver lá, entra-se como antes.
          if (j.sessao) {
            const { data: { session } } = await supabase.auth.getSession()
            if (session?.user?.email?.toLowerCase() === normalizedEmail) return { user: session.user, session }
          }
        } else if (normalizedEmail === 'osher' || normalizedEmail === 'oshercollective') {
          normalizedEmail = 'osher@oshercollective.com';
        } else if (normalizedEmail === 'admin' || normalizedEmail === 'silvachamo') {
          normalizedEmail = 'silva.chamo@gmail.com';
        } else {
          normalizedEmail = `${normalizedEmail}@visualdesignmoz.com`;
        }
      } catch {
        if (normalizedEmail === 'osher' || normalizedEmail === 'oshercollective') {
          normalizedEmail = 'osher@oshercollective.com';
        } else if (normalizedEmail === 'admin' || normalizedEmail === 'silvachamo') {
          normalizedEmail = 'silva.chamo@gmail.com';
        } else {
          normalizedEmail = `${normalizedEmail}@visualdesignmoz.com`;
        }
      }
    }

    let primeira: Awaited<ReturnType<typeof supabase.auth.signInWithPassword>>
    try {
      primeira = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });
    } catch (e) {
      throw erroDeLigacao(e) ?? e;
    }
    const { data, error } = primeira;

    if (!error) return data;
    const ligacao = erroDeLigacao(error);
    if (ligacao) throw ligacao;

    const invalid =
      error.message?.toLowerCase().includes('invalid login credentials') ||
      error.message?.toLowerCase().includes('invalid credentials');

    if (invalid) {
      let syncRes: Response | null = null
      try {
        syncRes = await fetch('/api/auth/panel-login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: normalizedEmail, password }),
        });
      } catch {
        /* manter erro original */
      }
      if (syncRes?.status === 429) {
        const result = (await syncRes.json().catch(() => ({}))) as { error?: string }
        throw new LoginRateLimitError(result.error || 'Acesso temporariamente bloqueado por excesso de tentativas.', Number(syncRes.headers.get('Retry-After')) || 0)
      }
      if (syncRes?.ok) {
        const retry = await supabase.auth.signInWithPassword({
          email: normalizedEmail,
          password,
        });
        if (!retry.error) return retry.data;
      }
      // admin@<domínio da conta>: entra na conta de alojamento dona do domínio, com a palavra-passe dela (Silva,
      // 17/10/2026). Só quando este endereço não é ele próprio um login do site (tentado acima).
      if (/^admin@/.test(normalizedEmail)) {
        try {
          const r = await fetch('/api/vhost/entrar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ utilizador: normalizedEmail, senha: password }),
          });
          if (r.status === 429) {
            const j = (await r.json().catch(() => ({}))) as { erro?: string };
            throw new LoginRateLimitError(j.erro || 'Acesso temporariamente bloqueado por excesso de tentativas.', Number(r.headers.get('Retry-After')) || 0);
          }
          const j = (await r.json().catch(() => ({}))) as { email?: string; sessao?: boolean };
          if (j.email && j.sessao) {
            const { data: { session } } = await supabase.auth.getSession();
            if (session?.user?.email?.toLowerCase() === j.email.toLowerCase()) return { user: session.user, session };
          }
        } catch (e) {
          if (e instanceof LoginRateLimitError) throw e;
          /* fica o erro original */
        }
      }
    }

    throw error;
  },

  // Registrar novo usuário
  async signUp(email: string, password: string, metadata: { nome: string; telefone?: string }) {
    console.log('supabase-client auth.signUp: Initing signup for:', email)
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { ...metadata, role: 'guest' },
        emailRedirectTo: getOAuthCallbackUrl()
      }
    })

    if (error) {
      console.error('supabase-client auth.signUp: Error:', error)
      throw error
    }
    console.log('supabase-client auth.signUp: Success:', data.user?.email)
    return data
  },

  // Logout. `so-este` (saída por inactividade): só este navegador; sem isso um aparelho parado terminava a sessão de quem estava a
  // trabalhar noutro. O «Sair» termina em todos.
  async signOut(onde?: 'so-este') {
    const { error } = await supabase.auth.signOut(onde ? { scope: 'local' } : undefined)
    const { clearAllPanelClientCaches } = await import('@/lib/panel-session-cache-clear')
    clearAllPanelClientCaches()
    if (error) throw error
  },

  // Recuperar senha
  async resetPassword(email: string) {
    console.log('supabase-client auth.resetPassword: Sending email to:', email)
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://visualdesignmoz.com'
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${origin}/auth/confirm?next=/auth/reset-password`
    })

    if (error) {
      console.error('supabase-client auth.resetPassword: Error:', error)
      throw error
    }
    console.log('supabase-client auth.resetPassword: Email sent successfully')
  },

  // Obter usuário actual
  async getCurrentUser() {
    const { data: { user } } = await supabase.auth.getUser()
    return user
  },

  // Verificar role do utilizador (usa sessão local; evita getUser() extra após login)
  async getUserRole(userHint?: User | null): Promise<UserRole> {
    let user = userHint ?? null
    if (!user) {
      const { data: { session } } = await supabase.auth.getSession()
      user = session?.user ?? null
    }
    if (!user) return 'guest'

    const { profileAuthOrFilter } = await import('@/lib/profile-db')
    const { data: profile } = await supabase
      .from('profiles')
      .select('role, da_username')
      .or(profileAuthOrFilter(user.id))
      .maybeSingle()

    return resolveUserRole({
      email: user.email,
      userMetadata: user.user_metadata,
      appMetadata: user.app_metadata,
      profileRole: profile?.role,
      daUsername: profile?.da_username ?? null,
    })
  },


  // Manter isAdmin para compatibilidade
  async isAdmin(): Promise<boolean> {
    const role = await this.getUserRole()
    return role === 'admin'
  },

  // Redirecionamento por role — sem API pesada de produtos no momento do login
  async getRedirectPath(userHint?: User | null, cachedRole?: UserRole | null): Promise<string> {
    const role = cachedRole ?? (await this.getUserRole(userHint))

    // Conta criada no percurso das encomendas — vai para /encomendas mesmo
    // antes de ter a primeira encomenda gravada.
    let hasEncomendas = false
    if (role === 'guest') {
      let user = userHint ?? null
      if (!user) {
        const { data: { session } } = await supabase.auth.getSession()
        user = session?.user ?? null
      }
      hasEncomendas = isEncomendasAccount(user?.user_metadata)
    }
    if (role === 'guest' && !hasEncomendas) {
      try {
        const res = await fetch('/api/cotacoes', { credentials: 'include' })
        if (res.ok) {
          const data = await res.json()
          hasEncomendas = Array.isArray(data?.quotations) && data.quotations.length > 0
        }
      } catch {
        /* falha ao verificar encomendas — cai no painel guest, sem bloquear o login */
      }
    }

    return defaultLandingPath(role, hasEncomendas)
  },

  // Obter sessão actual
  async getSession() {
    const { data: { session } } = await supabase.auth.getSession()
    return session
  }
}

// Listener para mudanças de autenticação (evitar init com ?code= no callback OAuth)
if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/auth/callback')) {
  getBrowserClient().auth.onAuthStateChange((event: any, session: any) => {
    console.log('Auth state changed:', event, session?.user?.email)

    if (event === 'SIGNED_IN') {
      console.log('User signed in:', session?.user?.email)
    } else if (event === 'SIGNED_OUT') {
      console.log('User signed out')
    }
  })
}

// Função createClientInstance para compatibilidade
export function createClientInstance() {
  return getBrowserClient()
}

export default supabase
