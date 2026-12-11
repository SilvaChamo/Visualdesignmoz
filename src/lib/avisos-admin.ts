/**
 * Avisos aos administradores: uma mensagem no painel (Mensagens) e, se pedido, um e-mail pelo envio já configurado
 * do site. Usado pelos avisos de força bruta e pela verificação de segurança das contas.
 */
import { sendEmail } from '@/lib/email-service';
import { getSupabaseAdmin } from '@/lib/supabase-admin';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export async function avisarAdmins(title: string, message: string, opcoes: { email?: boolean; painel?: boolean; tipo?: 'warning' | 'error' | 'info' } = {}): Promise<{ ok: boolean; erro?: string; avisados: number; emails: number }> {
  const sb = getSupabaseAdmin();
  if (!sb) return { ok: false, erro: 'Supabase indisponível', avisados: 0, emails: 0 };
  // user_id das notificações aponta para auth.users (ver error-log.ts): é o profiles.user_id
  const { data: admins, error } = await sb.from('profiles').select('user_id, email').eq('role', 'admin');
  if (error) return { ok: false, erro: 'Não foi possível ler os administradores', avisados: 0, emails: 0 };
  const ids = [...new Set((admins || []).map((a) => a.user_id).filter(Boolean))];
  let avisados = 0;
  if (ids.length && opcoes.painel !== false) {
    const { error: e2 } = await sb.from('notifications').insert(ids.map((user_id) => ({ user_id, title, message, type: opcoes.tipo || 'warning', category: 'system' })));
    if (e2) return { ok: false, erro: 'Não foi possível gravar a mensagem', avisados: 0, emails: 0 };
    avisados = ids.length;
  }
  let emails = 0;
  if (opcoes.email) {
    const para = [...new Set((admins || []).map((a) => String(a.email || '').trim().toLowerCase()).filter((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)))];
    if (para.length) {
      try {
        await sendEmail({
          to: para,
          subject: title,
          text: message,
          html: `<div style="font-family:Verdana,sans-serif;font-size:14px;line-height:1.6;color:#1f2937"><h2 style="font-size:18px;margin:0 0 12px">${esc(title)}</h2><p style="white-space:pre-line;margin:0">${esc(message)}</p></div>`,
        });
        emails = para.length;
      } catch (e) {
        console.error('[avisos-admin] e-mail:', e instanceof Error ? e.message : e);
      }
    }
  }
  return { ok: true, avisados, emails };
}
