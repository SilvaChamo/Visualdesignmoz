export const GENERAL_INACTIVITY_MS = 45 * 60 * 1000
/** Painel: só deslogar após 45 min sem actividade real (Silva, 30/11/2026; antes eram 30) */
export const PANEL_INACTIVITY_MS = 45 * 60 * 1000

export const LAST_ACTIVITY_STORAGE_KEY = 'vd_panel_last_activity_at'

const PANEL_ROUTE_PREFIXES = ['/vhost:2026', '/vhost', '/dashboard', '/cliente', '/revendedor'] as const

export function isPanelRoute(pathname: string): boolean {
  return PANEL_ROUTE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  )
}

/** A hora da última actividade é uma só para todos os separadores (e para o VhostMail dentro do painel): um separador parado não
 *  pode terminar a sessão de quem está a trabalhar noutro */
export function touchPanelActivity(): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(LAST_ACTIVITY_STORAGE_KEY, String(Date.now()))
  } catch {
    /* armazenamento indisponível */
  }
}

export function getIdleMs(): number {
  if (typeof window === 'undefined') return 0
  let raw: string | null = null
  try {
    raw = localStorage.getItem(LAST_ACTIVITY_STORAGE_KEY)
  } catch {
    /* armazenamento indisponível */
  }
  if (!raw) {
    touchPanelActivity()
    return 0
  }
  return Date.now() - Number(raw)
}

/** Terminar a sessão por inactividade (site e painel; pedido do Silva a 26/10/2026). Esteve desligado desde 13/10/2026 enquanto se
 *  corrigia o login; religado a 24/10/2026, a pedido do Silva. No painel volta à entrada do próprio painel (VisualHostApp). */
export const SAIR_POR_INATIVIDADE_ATIVO = true

export function isIdleBeyond(limitMs: number): boolean {
  if (!SAIR_POR_INATIVIDADE_ATIVO) return false
  return getIdleMs() >= limitMs
}

export function clearPanelActivity(): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.removeItem(LAST_ACTIVITY_STORAGE_KEY)
  } catch {
    /* armazenamento indisponível */
  }
}

export function getInactivityConfig(pathname: string) {
  const isPanel = isPanelRoute(pathname)
  return {
    limitMs: isPanel ? PANEL_INACTIVITY_MS : GENERAL_INACTIVITY_MS,
    minutes: (isPanel ? PANEL_INACTIVITY_MS : GENERAL_INACTIVITY_MS) / 60_000,
    reason: isPanel ? 'panel_inactivity' : 'inactivity',
  } as const
}
