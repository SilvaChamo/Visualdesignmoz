// A assinatura do cookie da aplicação VhostMail (sem dependências do Next, para se poder testar).
import { createHmac, timingSafeEqual } from 'node:crypto';

/** u = utilizador · v = versão (sobe quando se retiram as autorizações) · f = a sessão que a deu tinha os 2 passos */
export type AutorizacaoApp = { u: string; v: number; f: 0 | 1 };

const marca = (corpo: string, segredo: string) =>
  createHmac('sha256', createHmac('sha256', segredo).update('vhostmail-app-v1').digest()).update(corpo).digest('base64url');

export function assinar(a: AutorizacaoApp, segredo: string): string {
  if (!segredo) throw new Error('Sem segredo no servidor.');
  const corpo = Buffer.from(JSON.stringify(a)).toString('base64url');
  return corpo + '.' + marca(corpo, segredo);
}

export function ler(valor: string, segredo: string): AutorizacaoApp | null {
  const [corpo, m, resto] = String(valor || '').split('.');
  if (!segredo || !corpo || !m || resto !== undefined) return null;
  const dada = Buffer.from(m);
  const certa = Buffer.from(marca(corpo, segredo));
  if (dada.length !== certa.length || !timingSafeEqual(dada, certa)) return null;
  try {
    const x = JSON.parse(Buffer.from(corpo, 'base64url').toString('utf8')) as Partial<AutorizacaoApp>;
    return typeof x.u === 'string' && x.u && Number.isInteger(x.v) ? { u: x.u, v: x.v as number, f: x.f ? 1 : 0 } : null;
  } catch {
    return null;
  }
}

/** A autorização continua a valer para a conta como está agora? (não retirada, não suspensa, e com os 2 passos se a conta os ligou) */
export function aindaVale(a: AutorizacaoApp, conta: { banned_until?: string | null; app_metadata?: Record<string, unknown> }, doisPassos: boolean, agora = Date.now()): boolean {
  if (conta.banned_until && Date.parse(conta.banned_until) > agora) return false;
  if ((Number(conta.app_metadata?.vm_app_v) || 0) !== a.v) return false;
  return !doisPassos || a.f === 1;
}
