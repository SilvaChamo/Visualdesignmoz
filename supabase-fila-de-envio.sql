-- Fila de envio das campanhas: uma linha por destinatário e a lista de quem já não recebe.
-- Só acrescenta (pode correr-se várias vezes); o deploy aplica-o antes de pôr o código novo no ar.

BEGIN;

CREATE TABLE IF NOT EXISTS email_queue (
    -- o identificador é aleatório: é ele que vai na ligação de anular a subscrição
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    campaign_id UUID REFERENCES email_campaigns(id) ON DELETE SET NULL,
    email TEXT NOT NULL,
    domain TEXT NOT NULL,
    route TEXT NOT NULL CHECK (route IN ('server', 'relay')),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sending', 'sent', 'failed', 'bounced', 'skipped')),
    attempts INTEGER NOT NULL DEFAULT 0,
    next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    sent_at TIMESTAMPTZ,
    ref TEXT,
    error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_email_queue_campaign_email ON email_queue (campaign_id, email);
CREATE INDEX IF NOT EXISTS idx_email_queue_campaign_status ON email_queue (campaign_id, status);
CREATE INDEX IF NOT EXISTS idx_email_queue_status ON email_queue (status, sent_at);
CREATE INDEX IF NOT EXISTS idx_email_queue_sent ON email_queue (route, sent_at) WHERE sent_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_email_queue_ref ON email_queue (ref) WHERE ref IS NOT NULL;

-- domain '*' = o endereço não existe (não recebe de ninguém); senão, anulou a subscrição desse domínio
CREATE TABLE IF NOT EXISTS email_suppressions (
    email TEXT NOT NULL,
    domain TEXT NOT NULL,
    reason TEXT NOT NULL CHECK (reason IN ('unsubscribed', 'bounced', 'complaint')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (email, domain)
);

-- só o servidor do site (service_role) lê e escreve
ALTER TABLE email_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE email_suppressions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON email_queue, email_suppressions FROM anon, authenticated;
GRANT ALL ON email_queue, email_suppressions TO service_role;

-- contadores dos tectos, com o dia em hora de Maputo
CREATE OR REPLACE FUNCTION email_queue_counts()
RETURNS JSON
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  WITH today AS (SELECT date_trunc('day', now() AT TIME ZONE 'Africa/Maputo') AT TIME ZONE 'Africa/Maputo' AS start)
  SELECT json_build_object(
    'sendingDaysBefore', (SELECT count(DISTINCT (sent_at AT TIME ZONE 'Africa/Maputo')::date) FROM email_queue, today WHERE route = 'server' AND sent_at < today.start),
    'serverToday', (SELECT count(*) FROM email_queue, today WHERE route = 'server' AND sent_at >= today.start),
    'serverLastHour', (SELECT count(*) FROM email_queue WHERE route = 'server' AND sent_at > now() - interval '1 hour'),
    'relayToday', (SELECT count(*) FROM email_queue, today WHERE route = 'relay' AND sent_at >= today.start)
  );
$$;
REVOKE ALL ON FUNCTION email_queue_counts() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION email_queue_counts() TO service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';
