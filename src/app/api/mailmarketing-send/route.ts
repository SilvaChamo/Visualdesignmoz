import { NextRequest, NextResponse } from 'next/server';
import { requireAdminOrReseller } from '@/lib/panel-api-auth';
import { getMarketingFromEmail } from '@/lib/smtp-mail';
import { isBrevoApiConfigured } from '@/lib/brevo-mail';
import { getDefaultFromForDomain } from '@/lib/email-domains';
import { cleanRecipients, extractEmail, isEmail } from '@/lib/fila-de-envio';
import { EnqueueError, enqueueCampaign, queueStatus, runQueue } from '@/lib/fila-de-envio-servidor';
import { topUpWarmup } from '@/lib/aquecimento-diario';
import { domainAllowed, normalizeDomain, requireMailSession } from '@/lib/mailmarketing-acesso';
import { clientContacts, contactLists } from '@/lib/mailmarketing-contactos';

// Todo o envio em massa passa pela fila (src/lib/fila-de-envio.ts): esta rota só confirma quem envia e põe na fila;
// quem envia é a tarefa do servidor, com o aquecimento e os tectos.
const MAIL_QUEUE_SECRET = process.env.MAILMARKETING_QUEUE_SECRET || '';
const CRON_SECRET = process.env.CRON_SECRET || '';

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function POST(req: NextRequest) {
  const auth = await requireMailSession();
  if ('error' in auth) return auth.error;
  const { session } = auth;

  try {
    const body = await req.json();
    const subject = String(body.subject || '').trim();
    const content = String(body.content || '');
    if (!subject || !content.trim()) return fail('Assunto e conteúdo são obrigatórios');

    const clientEmail = String(body.clientEmail || '');
    const domain = normalizeDomain(body.domain || clientEmail.split('@')[1]);
    if (!domain) return fail('Domínio não especificado.');
    if (!domainAllowed(session, domain)) return fail('Domínio fora do seu acesso.', 403);

    // o remetente tem de ser do domínio (é o domínio que assina a mensagem)
    const fallback = [getDefaultFromForDomain(domain), getMarketingFromEmail()].map(extractEmail).find((e) => e.endsWith(`@${domain}`));
    const senderEmail = extractEmail(String(body.sender || fallback || `marketing@${domain}`));
    if (!isEmail(senderEmail) || senderEmail.split('@')[1] !== domain) {
      return fail(`O remetente tem de ser um endereço de ${domain}.`);
    }

    let recipients: string[] = [];
    if (Array.isArray(body.lists) && body.lists.length) {
      const wanted = new Set(body.lists.map(String));
      recipients = cleanRecipients((await clientContacts(domain)).filter((c) => contactLists(c).some((l) => wanted.has(l))).map((c) => c.email));
    } else if (session.isAdmin) {
      // endereços soltos só o administrador (contas das encomendas)
      recipients = cleanRecipients(body.to);
    } else {
      return fail('Escolha pelo menos uma lista de destinatários.');
    }
    if (!recipients.length) return fail('Nenhum destinatário encontrado na sua lista de emails.');

    const campaign = await enqueueCampaign({
      subject,
      content,
      recipients,
      senderEmail,
      senderName: String(body.senderName || (getDefaultFromForDomain(domain) ? 'Osher Collective' : 'VisualDesign')),
      ownerEmail: session.email,
    });

    const message = campaign.skipped
      ? `Campanha na fila para ${campaign.queued} contactos; ${campaign.skipped} ficaram de fora (anularam ou foram devolvidos).`
      : `Campanha na fila para ${campaign.queued} contactos.`;
    return NextResponse.json({
      success: true,
      queued: true,
      campaignId: campaign.id,
      message,
      details: { success: 0, failed: 0, queued: campaign.queued, skipped: campaign.skipped },
    });
  } catch (error) {
    if (error instanceof EnqueueError) return fail(error.message);
    console.error('[mailmarketing-send]', error instanceof Error ? error.message : error);
    return fail('Erro interno no servidor', 500);
  }
}

/** GET: números reais da fila; com action=process-queue, uma passagem da fila; com action=warmup-topup, o envio das 18h que
 * completa o lote do aquecimento (as duas são tarefas do servidor, ou o administrador). */
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const action = searchParams.get('action');
    if (action === 'process-queue' || action === 'warmup-topup') {
      const secret = searchParams.get('secret');
      const authHeader = req.headers.get('authorization') || '';
      const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
      const authorizedBySecret = [MAIL_QUEUE_SECRET, CRON_SECRET].some((s) => !!s && (secret === s || bearer === s));
      if (!authorizedBySecret) {
        const auth = await requireAdminOrReseller();
        if ('error' in auth) return auth.error;
        if (auth.user.role !== 'admin') return fail('Acesso restrito a administradores', 403);
      }
      const result = action === 'process-queue' ? await runQueue() : await topUpWarmup();
      return NextResponse.json({ success: true, mode: action, ...result });
    }

    const auth = await requireMailSession();
    if ('error' in auth) return auth.error;
    if (!auth.session.isAdmin && !auth.session.allowedDomains.size) return fail('O seu plano não inclui Mail Marketing.', 403);

    const reputation = await queueStatus().catch((e) => {
      console.error('[mailmarketing-send] estado da fila:', e.message);
      return null;
    });
    return NextResponse.json({
      success: true,
      brevo: { status: isBrevoApiConfigured() ? 'connected' : 'error' },
      reputation,
    });
  } catch (error) {
    console.error('[mailmarketing-send]', error instanceof Error ? error.message : error);
    return fail('Erro interno no servidor', 500);
  }
}
