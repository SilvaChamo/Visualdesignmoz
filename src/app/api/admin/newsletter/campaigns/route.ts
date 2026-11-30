import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { requireAdminOrReseller } from '@/lib/panel-api-auth';
import { cleanRecipients, extractEmail } from '@/lib/fila-de-envio';
import { allRows, EnqueueError, enqueueCampaign } from '@/lib/fila-de-envio-servidor';
import { getMarketingFromEmail } from '@/lib/smtp-mail';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);

// a newsletter é da VisualDesign: um revendedor não vê as campanhas de todos nem envia aos subscritores
async function requireAdmin() {
    const auth = await requireAdminOrReseller();
    if ('error' in auth) return auth;
    if (auth.user.role !== 'admin') return { error: NextResponse.json({ error: 'Acesso restrito a administradores' }, { status: 403 }) };
    return auth;
}

export async function GET() {
    const auth = await requireAdmin();
    if ('error' in auth) return auth.error;

    const { data, error } = await supabaseAdmin
        .from('email_campaigns')
        .select('*, content_html, sender_email, target_audiences, total_recipients, successful_sends, failed_sends')
        .order('created_at', { ascending: false });
        
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json(data);
}

export async function POST(request: Request) {
    const auth = await requireAdmin();
    if ('error' in auth) return auth.error;

    try {
        const body = await request.json();
        const { subject, content_html, send_now } = body;
        
        if (!subject || !content_html) {
            return NextResponse.json({ error: 'Subject and Content are required' }, { status: 400 });
        }
        const senderEmail = extractEmail(body.sender_email || getMarketingFromEmail());

        if (send_now) {
            // vai pela fila, só para os subscritores da própria newsletter (painel «admin»)
            const subscribers = await allRows<{ email: string }>((from, to) =>
                supabaseAdmin.from('newsletter_subscribers').select('email').eq('metadata->>panel', 'admin').order('id').range(from, to));
            const recipients = cleanRecipients(subscribers.map((s) => s.email));
            if (!recipients.length) return NextResponse.json({ error: 'Sem subscritores.' }, { status: 400 });
            const campaign = await enqueueCampaign({
                subject,
                content: content_html,
                recipients,
                senderEmail,
                senderName: 'VisualDesign',
                ownerEmail: auth.user.email || senderEmail,
            });
            return NextResponse.json({
                success: true,
                queued: true,
                campaign_id: campaign.id,
                stats: { total: campaign.queued, success: 0, fail: 0, skipped: campaign.skipped }
            });
        }

        const { data: campaign, error: campaignError } = await supabaseAdmin
            .from('email_campaigns')
            .insert({
                subject,
                content_html,
                status: 'draft',
                sender_email: senderEmail,
                target_audiences: body.target_audiences || [],
                created_at: new Date().toISOString()
            })
            .select()
            .single();

        if (campaignError) return NextResponse.json({ error: campaignError.message }, { status: 500 });
        return NextResponse.json(campaign);
    } catch (error: any) {
        return NextResponse.json({ error: error.message }, { status: error instanceof EnqueueError ? 400 : 500 });
    }
}
