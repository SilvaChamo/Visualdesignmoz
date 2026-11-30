// Quem pode usar o Mailmarketing e em que domínios. Partilhado pelas ações do painel e pela rota de envio.
import { NextResponse } from 'next/server';
import { requirePanelBootstrapAccess } from '@/lib/panel-api-auth';
import { listMirrorWebsites, listMirrorWebsitesForClientUser } from '@/lib/panel-mirror-read';
import { semMailmarketing } from '@/lib/email-plans';

export const normalizeDomain = (value?: string | null) =>
  (value || '')
    .toLowerCase()
    .trim()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/^mail\./, '')
    .replace(/\/.*$/, '');

export type MailSession = { email: string; isAdmin: boolean; allowedDomains: Set<string> };

// Nunca confiar em domain/ownerEmail vindos do cliente — cada conta (admin, revendedor, "manager"/profissional ou cliente) só vê e
// usa o que é seu: a sessão autenticada e os domínios que ela realmente possui.
export async function requireMailSession(): Promise<{ session: MailSession } | { error: NextResponse }> {
  // requirePanelBootstrapAccess() é o único que também reconhece o papel "client" (contas do portal)
  const auth = await requirePanelBootstrapAccess();
  if ('error' in auth) return auth;

  const email = (auth.user.email || '').toLowerCase().trim();
  if (!email) return { error: NextResponse.json({ error: 'Acesso negado' }, { status: 403 }) };

  if (auth.user.role === 'admin') return { session: { email, isAdmin: true, allowedDomains: new Set() } };

  const sites = auth.user.role === 'reseller'
    ? await listMirrorWebsites({ role: 'reseller', userId: auth.user.id })
    : await listMirrorWebsitesForClientUser(auth.user.id, email); // 'manager' e 'client'

  const allowedDomains = new Set(
    (sites || [])
      .filter((s) => !semMailmarketing(String(s.package || '')))
      .map((s) => normalizeDomain(s.domain))
      .filter(Boolean),
  );
  return { session: { email, isAdmin: false, allowedDomains } };
}

export function domainAllowed(session: MailSession, domain: string): boolean {
  if (session.isAdmin) return true;
  return session.allowedDomains.has(normalizeDomain(domain));
}
