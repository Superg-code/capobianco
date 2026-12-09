-- ============================================================
-- Schema Capobianco CRM — Supabase (PostgreSQL)
-- Esegui questo file nel SQL Editor di Supabase
-- ============================================================

-- USERS
CREATE TABLE IF NOT EXISTS users (
  id            BIGSERIAL PRIMARY KEY,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'salesperson'
                CHECK (role IN ('admin','salesperson')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- CONTACTS
CREATE TABLE IF NOT EXISTS contacts (
  id                      BIGSERIAL PRIMARY KEY,
  first_name              TEXT NOT NULL,
  last_name               TEXT NOT NULL,
  email                   TEXT,
  phone                   TEXT,
  company                 TEXT,
  city                    TEXT,
  notes                   TEXT,
  created_by_id           BIGINT REFERENCES users(id),
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- n8n fields
  n8n_managed             BOOLEAN DEFAULT FALSE,
  n8n_session_id          TEXT,
  pipeline_stage          TEXT DEFAULT 'Lead',
  lead_score              INTEGER,
  agente1_interesse       TEXT,
  agente1_sentiment       TEXT,
  agente1_bisogno_emergente TEXT,
  agente2_categoria       TEXT,
  agente2_descrizione     TEXT,
  urgenza                 TEXT,
  disponibilita_economica TEXT,
  interesse_acquisto      TEXT,
  richiede_incentivi      BOOLEAN DEFAULT FALSE,
  note_commerciali        TEXT,
  appointment_date        TIMESTAMPTZ,
  appointment_status      TEXT,
  outcome_appuntamento    TEXT,
  motivo_chiusura         TEXT,
  prossimo_followup       TIMESTAMPTZ,
  wa_contact_id           TEXT,
  ultima_interazione      TIMESTAMPTZ,
  fonte                   TEXT,
  provincia               TEXT
);

-- SALES
CREATE TABLE IF NOT EXISTS sales (
  id             BIGSERIAL PRIMARY KEY,
  contact_id     BIGINT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  salesperson_id BIGINT NOT NULL REFERENCES users(id),
  status         TEXT NOT NULL DEFAULT 'lead'
                 CHECK (status IN ('lead','prospect','trattativa','vinto','perso')),
  product        TEXT,
  value          NUMERIC,
  notes          TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ACTIVITIES
CREATE TABLE IF NOT EXISTS activities (
  id          BIGSERIAL PRIMARY KEY,
  sale_id     BIGINT NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  user_id     BIGINT NOT NULL REFERENCES users(id),
  description TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- INTERACTIONS (n8n)
CREATE TABLE IF NOT EXISTS interactions (
  id             BIGSERIAL PRIMARY KEY,
  contact_id     BIGINT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  tipo           TEXT NOT NULL,
  agente         TEXT,
  contenuto      TEXT,
  session_id     TEXT,
  prodotti_json  TEXT,
  incentivi_json TEXT,
  timestamp      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- PRODUCTS (n8n catalog)
CREATE TABLE IF NOT EXISTS products (
  id          BIGSERIAL PRIMARY KEY,
  nome        TEXT NOT NULL,
  categoria   TEXT NOT NULL,
  prezzo      NUMERIC,
  descrizione TEXT,
  provincia   TEXT,
  attivo      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- NOTIFICATION QUEUE (n8n)
CREATE TABLE IF NOT EXISTS notification_queue (
  id           BIGSERIAL PRIMARY KEY,
  tipo         TEXT NOT NULL,
  destinatario TEXT NOT NULL,
  oggetto      TEXT,
  corpo        TEXT,
  stato        TEXT NOT NULL DEFAULT 'pending',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sent_at      TIMESTAMPTZ
);

-- APPOINTMENTS
CREATE TABLE IF NOT EXISTS appointments (
  id                BIGSERIAL PRIMARY KEY,
  contact_id        BIGINT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  salesperson_id    BIGINT REFERENCES users(id) ON DELETE SET NULL,
  title             TEXT,
  scheduled_at      TIMESTAMPTZ NOT NULL,
  duration_minutes  INT NOT NULL DEFAULT 60,
  notes             TEXT,
  status            TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','completed','cancelled')),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE appointments DISABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_appointments_contact     ON appointments(contact_id);
CREATE INDEX IF NOT EXISTS idx_appointments_salesperson ON appointments(salesperson_id);
CREATE INDEX IF NOT EXISTS idx_appointments_scheduled   ON appointments(scheduled_at);

-- MIGRATIONS: run manually in Supabase SQL Editor if tables already exist
-- ALTER TABLE contacts ADD COLUMN IF NOT EXISTS conversation_summary TEXT;
-- ALTER TABLE users ADD COLUMN IF NOT EXISTS zona TEXT;
-- ALTER TABLE users ADD COLUMN IF NOT EXISTS activation_token TEXT;

-- ============================================================
-- MIGRATION v2: Cartelle contatti, Tag, RSA/NR
-- Esegui nel SQL Editor di Supabase se le tabelle esistono già
-- ============================================================

-- CARTELLE CONTATTI
CREATE TABLE IF NOT EXISTS contact_folders (
  id            BIGSERIAL PRIMARY KEY,
  name          TEXT NOT NULL,
  created_by_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE contact_folders DISABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_contact_folders_created_by ON contact_folders(created_by_id);

-- TAG
CREATE TABLE IF NOT EXISTS tags (
  id            BIGSERIAL PRIMARY KEY,
  name          TEXT NOT NULL UNIQUE,
  color         TEXT NOT NULL DEFAULT '#6b7280',
  created_by_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE tags DISABLE ROW LEVEL SECURITY;

-- CONTATTO ↔ TAG (many-to-many)
CREATE TABLE IF NOT EXISTS contact_tags (
  contact_id BIGINT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  tag_id     BIGINT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (contact_id, tag_id)
);
ALTER TABLE contact_tags DISABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_contact_tags_tag ON contact_tags(tag_id);

-- CARTELLA ↔ TAG (many-to-many)
CREATE TABLE IF NOT EXISTS folder_tags (
  folder_id BIGINT NOT NULL REFERENCES contact_folders(id) ON DELETE CASCADE,
  tag_id    BIGINT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (folder_id, tag_id)
);
ALTER TABLE folder_tags DISABLE ROW LEVEL SECURITY;

-- Aggiunge folder_id ai contatti
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS folder_id BIGINT REFERENCES contact_folders(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_contacts_folder ON contacts(folder_id);

-- INDEXES
CREATE INDEX IF NOT EXISTS idx_contacts_email    ON contacts(email);
CREATE INDEX IF NOT EXISTS idx_contacts_phone    ON contacts(phone);
CREATE INDEX IF NOT EXISTS idx_sales_salesperson ON sales(salesperson_id);
CREATE INDEX IF NOT EXISTS idx_sales_status      ON sales(status);
CREATE INDEX IF NOT EXISTS idx_interactions_contact ON interactions(contact_id);
CREATE INDEX IF NOT EXISTS idx_products_categoria   ON products(categoria);

-- ============================================================
-- Disabilita RLS (Row Level Security) su tutte le tabelle
-- L'auth è gestita dalla nostra applicazione via JWT
-- ============================================================
ALTER TABLE users               DISABLE ROW LEVEL SECURITY;
ALTER TABLE contacts            DISABLE ROW LEVEL SECURITY;
ALTER TABLE sales               DISABLE ROW LEVEL SECURITY;
ALTER TABLE activities          DISABLE ROW LEVEL SECURITY;
ALTER TABLE interactions        DISABLE ROW LEVEL SECURITY;
ALTER TABLE products            DISABLE ROW LEVEL SECURITY;
ALTER TABLE notification_queue  DISABLE ROW LEVEL SECURITY;

-- ============================================================
-- Funzione RPC: Leaderboard venditori
-- ============================================================
CREATE OR REPLACE FUNCTION get_leaderboard(date_from TIMESTAMPTZ DEFAULT NULL)
RETURNS TABLE (
  id               BIGINT,
  name             TEXT,
  vendite_vinte    BIGINT,
  valore_totale    NUMERIC,
  trattative_totali BIGINT,
  chiuse           BIGINT,
  tasso_conversione NUMERIC
)
LANGUAGE sql
SECURITY DEFINER
AS $$
  SELECT
    u.id,
    u.name,
    COUNT(CASE WHEN s.status = 'vinto' THEN 1 END)::BIGINT            AS vendite_vinte,
    COALESCE(SUM(CASE WHEN s.status = 'vinto' THEN s.value END), 0)   AS valore_totale,
    COUNT(s.id)::BIGINT                                                AS trattative_totali,
    COUNT(CASE WHEN s.status IN ('vinto','perso') THEN 1 END)::BIGINT AS chiuse,
    ROUND(
      100.0 * COUNT(CASE WHEN s.status = 'vinto' THEN 1 END)
      / NULLIF(COUNT(CASE WHEN s.status IN ('vinto','perso') THEN 1 END), 0),
      1
    )                                                                  AS tasso_conversione
  FROM users u
  LEFT JOIN sales s
    ON s.salesperson_id = u.id
   AND (date_from IS NULL OR s.updated_at >= date_from)
  WHERE u.role IN ('salesperson','admin')
  GROUP BY u.id, u.name
  ORDER BY vendite_vinte DESC, valore_totale DESC;
$$;

-- ============================================================
-- MIGRATION v3 — Clienti contattati
-- ============================================================
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS ricontattare_dopo BOOLEAN DEFAULT FALSE;
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS contattato_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_contacts_contattato ON contacts(contattato_at);
CREATE INDEX IF NOT EXISTS idx_sales_contact ON sales(contact_id);

-- ============================================================
-- MIGRATION v4 — Campagne WhatsApp (Manutenzione / Eventi)
-- Esegui nel SQL Editor di Supabase
-- ============================================================
CREATE TABLE IF NOT EXISTS campaigns (
  id            BIGSERIAL PRIMARY KEY,
  tipo          TEXT NOT NULL CHECK (tipo IN ('manutenzione','eventi')),
  titolo        TEXT NOT NULL,
  ai_prompt     TEXT,
  target_type   TEXT NOT NULL DEFAULT 'all' CHECK (target_type IN ('all','folder','tag')),
  target_id     BIGINT,
  status        TEXT NOT NULL DEFAULT 'bozza' CHECK (status IN ('bozza','inviata')),
  created_by_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sent_at       TIMESTAMPTZ
);
ALTER TABLE campaigns DISABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_campaigns_tipo ON campaigns(tipo);

-- File allegati (locandine, PDF...) inviati dopo la prima risposta del cliente
CREATE TABLE IF NOT EXISTS campaign_files (
  id           BIGSERIAL PRIMARY KEY,
  campaign_id  BIGINT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  file_name    TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  public_url   TEXT NOT NULL,
  mime_type    TEXT NOT NULL,
  size_bytes   BIGINT NOT NULL DEFAULT 0,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE campaign_files DISABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_campaign_files_campaign ON campaign_files(campaign_id);

-- Destinatari: un record per contatto a cui è stato inviato il template
CREATE TABLE IF NOT EXISTS campaign_recipients (
  campaign_id   BIGINT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  contact_id    BIGINT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  status        TEXT NOT NULL DEFAULT 'inviato' CHECK (status IN ('inviato','errore','risposto')),
  error         TEXT,
  wa_message_id TEXT,
  session_id    TEXT,
  sent_at       TIMESTAMPTZ,
  replied_at    TIMESTAMPTZ,   -- impostato da n8n alla prima risposta
  files_sent_at TIMESTAMPTZ,   -- impostato da n8n dopo l'invio degli allegati
  PRIMARY KEY (campaign_id, contact_id)
);
ALTER TABLE campaign_recipients DISABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_campaign_recipients_contact ON campaign_recipients(contact_id);

-- Campagna attiva sul contatto (n8n "00 WhatsApp Ingresso" instrada le risposte
-- in base al prefisso "camp_" di n8n_session_id). Azzerata da start-whatsapp.
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS active_campaign_id BIGINT REFERENCES campaigns(id) ON DELETE SET NULL;

-- Storage: bucket pubblico (WhatsApp scarica i media da URL pubblico)
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('campaign-files', 'campaign-files', true, 52428800)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "campaign_files_insert" ON storage.objects;
DROP POLICY IF EXISTS "campaign_files_select" ON storage.objects;
DROP POLICY IF EXISTS "campaign_files_delete" ON storage.objects;
CREATE POLICY "campaign_files_insert" ON storage.objects FOR INSERT TO anon WITH CHECK (bucket_id = 'campaign-files');
CREATE POLICY "campaign_files_select" ON storage.objects FOR SELECT TO anon USING (bucket_id = 'campaign-files');
CREATE POLICY "campaign_files_delete" ON storage.objects FOR DELETE TO anon USING (bucket_id = 'campaign-files');
