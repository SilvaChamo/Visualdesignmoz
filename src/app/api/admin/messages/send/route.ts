import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { getDefaultFrom } from '@/lib/smtp-mail';
import { requireAdminOrReseller } from '@/lib/panel-api-auth';
import { cleanRecipients, extractEmail } from '@/lib/fila-de-envio';
import { EnqueueError, enqueueCampaign } from '@/lib/fila-de-envio-servidor';

const supabaseAdmin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
);

/** Mensagem para muitos destinatários: vai pela fila das campanhas, como todo o envio em massa. Só o administrador. */
export async function POST(req: Request) {
    const auth = await requireAdminOrReseller();
    if ('error' in auth) return auth.error;
    if (auth.user.role !== 'admin') {
        return NextResponse.json({ error: 'Acesso restrito a administradores' }, { status: 403 });
    }
    try {
        const { to, subject, html, replyTo, targetAudiences } = await req.json();

        const recipients = cleanRecipients(to);
        if (!recipients.length) {
            return NextResponse.json({ error: 'Recipientes em falta' }, { status: 400 });
        }
        if (!subject || !html) {
            return NextResponse.json({ error: 'Assunto ou conteúdo em falta' }, { status: 400 });
        }

        const senderEmail = extractEmail(replyTo || getDefaultFrom());
        const campaign = await enqueueCampaign({
            subject: String(subject),
            content: String(html),
            recipients,
            senderEmail,
            senderName: 'VisualDesign',
            ownerEmail: `admin:${senderEmail}`,
        });

        const { error: messageError } = await supabaseAdmin.from('messages').insert({
            subject,
            content: html,
            sender_email: senderEmail,
            target_roles: targetAudiences || ['newsletter_subscribers'],
        });
        if (messageError) console.error('Erro ao registar a mensagem:', messageError.message);

        return NextResponse.json({
            success: true,
            queued: true,
            campaignId: campaign.id,
            details: { success: 0, failed: 0, queued: campaign.queued },
            stats: { total: campaign.queued, sent: 0, failed: 0 }
        });
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Erro interno';
        console.error("Erro na API de envio:", error);
        return NextResponse.json({ error: message }, { status: error instanceof EnqueueError ? 400 : 500 });
    }
}
