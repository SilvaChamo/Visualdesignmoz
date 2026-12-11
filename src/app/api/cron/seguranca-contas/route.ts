import { NextRequest, NextResponse } from 'next/server';
import { verificarContas } from '@/lib/seguranca-contas';

/**
 * Cron (todos os dias à 01:00): verificação de segurança de todas as contas. Responde logo; a verificação continua
 * em segundo plano e o relatório fica em /var/lib/visualdesign. Ver src/lib/seguranca-contas.ts.
 *
 * Header obrigatório: Authorization: Bearer ${CRON_SECRET}
 */
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: 'CRON_SECRET não configurado — seguranca-contas desactivado por segurança.' }, { status: 503 });
  if (req.headers.get('authorization') !== `Bearer ${secret}`) return NextResponse.json({ error: 'A sua sessão expirou. Entre novamente para realizar esta acção.' }, { status: 401 });
  void verificarContas();
  return NextResponse.json({ ok: true, iniciado: true }, { status: 202 });
}
