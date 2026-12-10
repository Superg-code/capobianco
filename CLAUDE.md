# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev          # Start dev server on :3000
npm run build        # Production build (ESLint disabled, see next.config.mjs)
npm run lint         # ESLint only
npx tsc --noEmit     # Type-check without building
npm run db:seed      # Create initial users (run once after schema.sql)
```

There are no automated tests. Manual verification is done via `npm run dev`.

## Deployment

GitHub repo: `https://github.com/Superg-code/capobianco.git` → Vercel auto-deploys on push to `main` → `capobiancocrm.com`.

## Environment Variables

Required in `.env.local` (never committed):
```
SUPABASE_URL=https://...supabase.co
SUPABASE_ANON_KEY=sb_publishable_...
JWT_SECRET=<random string, 32+ chars>
CRM_API_TOKEN=<static Bearer token for n8n>
N8N_WEBHOOK_BASE_URL=https://n8n.srv1533428.hstgr.cloud  # used by start-whatsapp route
RESEND_API_KEY=re_...                                      # Resend API key for email notifications
EMAIL_FROM=Capobianco CRM <noreply@capobiancocrm.com>     # optional, this is the default
CRON_SECRET=<random string>                                 # authenticates Vercel Cron requests to /api/cron/*

# WhatsApp Business API (Meta)
WHATSAPP_ACCESS_TOKEN=<permanent System User token>
WHATSAPP_PHONE_NUMBER_ID=<phone number ID>
WHATSAPP_BUSINESS_ACCOUNT_ID=<account ID>
WHATSAPP_WEBHOOK_VERIFY_TOKEN=<string for Meta webhook verification>
```

> **Note**: n8n's `$env.*` access is blocked on the hosted instance. All n8n workflows call **Supabase REST API directly** (not CRM API routes) for DB operations. CRM API routes are only called from the browser UI.

## Architecture

### Database
**Supabase (PostgreSQL)** — schema in `scripts/schema.sql`, run once in Supabase SQL Editor.

`lib/supabase.ts` exports a typed singleton `supabase` client (`createClient<Database>`) with a `global._supabase` pattern to survive Next.js hot-reloads. The `Database` type is in `types/supabase.ts` with explicit non-circular `Row`/`Insert`/`Update` types per table — required because Supabase's generic inference collapses to `never` without them.

Core tables: `users`, `contacts`, `sales`, `activities`, `interactions`, `products`, `notification_queue`, `appointments`.

Folder/tag tables (migration v2, added via Supabase SQL Editor — see `scripts/schema.sql`):
- `contact_folders` — named folders for contacts (`id`, `name`, `created_by_id`)
- `tags` — color-coded labels (`id`, `name`, `color`)
- `contact_tags` — many-to-many join (`contact_id`, `tag_id`)
- `folder_tags` — many-to-many join (`folder_id`, `tag_id`)
- `contacts.folder_id` — FK to `contact_folders`, nullable
- `contacts.ricontattare_dopo` — `BOOLEAN DEFAULT FALSE`; set via toggle in contact detail UI or by n8n; drives the RD virtual folder

`lib/db.ts` exports only TypeScript types (`User`, `Contact`, `Sale`, `Activity`, `Appointment`, `ContactFolder`, `Tag`) — no database connection.

### Auth
- JWT stored in an **httpOnly cookie** named `crm_token` (8h expiry).
- `lib/auth.ts`: `signToken` / `verifyToken` / `getSession` (server-side, reads `next/headers`).
- `lib/api-auth.ts`: `getSessionOrToken(req)` — checks cookie JWT first, then falls back to `Authorization: Bearer <CRM_API_TOKEN>` for n8n. Returns a synthetic admin payload for the Bearer path.
- `middleware.ts`: Edge Runtime — Bearer token requests to `/api/` are passed through; all other unauthenticated requests redirect to `/login`; non-admins are blocked from `/impostazioni`. Public paths: `/login`, `/api/auth/login`, `/cancellazione-dati`, `/privacy`, `/attiva-account`, `/api/users/activate`.

### User Invite Flow
Admin creates a salesperson in `/impostazioni` with nome/cognome/zona/email — no password. The API (`POST /api/users`) generates a random `activation_token` (32-byte hex), stores it in `users.activation_token`, and returns the token so the UI can display an activation link. The salesperson visits `/attiva-account?token=<hex>` (public route), which validates the token via `GET /api/users/activate` and lets them set their password via `POST /api/users/activate`. On activation, `activation_token` is cleared from the DB. The `users.zona` field stores the salesperson's geographic zone — used for WhatsApp appointment routing.

### Route Groups
- `app/(auth)/` — unauthenticated pages (login).
- `app/(dashboard)/` — authenticated pages. `layout.tsx` calls `getSession()` server-side and renders `<Sidebar>` + `<Header>` around children.
- `app/api/` — Route Handlers. UI routes use `getSession()`; n8n-facing routes use `getSessionOrToken(req)`.

### Data Access Pattern
Server Components query Supabase directly. Client Components fetch via API routes. No shared state library — Server Components pass initial data as props (e.g., `LeaderboardClient`, `SalesKanban`, `UsersManager`, `CalendarioClient`).

Nested join results from Supabase (e.g., `contact:contacts(first_name,last_name)`, `salesperson:users!salesperson_id(name)`) come back as nested objects and are typed inline in each route.

### Contact Folders & Tags

Contacts can be organized into named folders (`contact_folders` table). Each contact has a nullable `folder_id`. Five special **virtual folders** exist as smart filters (no DB row — computed at query time):
- **RSA** — `wa_contact_id IS NOT NULL AND ultima_interazione IS NOT NULL AND appointment_date IS NULL` (replied via WA, no appointment booked)
- **NR** — `wa_contact_id IS NOT NULL AND ultima_interazione IS NULL` (never replied)
- **RD** — `ricontattare_dopo = true AND appointment_date IS NULL` (explicitly asked to be recontacted later). Toggled manually from the contact detail page via a button that calls `PATCH /api/contacts/[id]` with `{ ricontattare_dopo: bool }`. Contacts with `ricontattare_dopo = true` are automatically excluded from AP.
- **AP** — contacts with ≥ 2 `whatsapp_inbound` interactions that have real content (non-null, non-empty, ≥ 3 chars after trim — excludes a phantom NULL-content row logged automatically when a conversation is (re)started) AND `appointment_date IS NULL` AND `ricontattare_dopo IS NOT TRUE` AND `contattato_at IS NULL` AND no `sales` row with `status='vinto'`. Logic lives in `lib/ap.ts` (`getApContactIds()` / `getApCount()`), used by both `page.tsx` and the weekly digest cron below — do not duplicate this logic elsewhere.
- **CC (Clienti contattati)** — `contattato_at IS NOT NULL` OR the contact has ≥ 1 `sales` row with `status='vinto'` ("ha comprato"). Helpers in `lib/contattati.ts` (`getVendutiContactIds()`, `ccOrFilter()`). `contacts.contattato_at` (TIMESTAMPTZ, migration v3) is set by the per-row "Contattato" button in `ContactsTable.tsx`: a popup asks "Vuoi aggiungere una nota?" → `POST /api/contacts/[id]/contattato` with optional `{ nota }` (appended to `contacts.notes` as `[dd/mm/yyyy · Contattato] …`). Clicking the date badge of an already-contacted row offers undo (`DELETE` same route). Each row also shows a "Ha comprato / Non ha comprato" badge.

**Critical — `ultima_interazione` behavior**: this field is set ONLY by n8n workflow `00 WhatsApp Ingresso` when a contact replies via WA. It is NOT set at contact creation (the `POST /api/contacts` route intentionally omits it). A contact with `ultima_interazione IS NOT NULL` has genuinely replied on WhatsApp.

API routes: `GET/POST /api/folders`, `PATCH/DELETE /api/folders/[id]`, `POST/DELETE /api/folders/[id]/tags`.

Tags are color-coded labels (`GET/POST /api/tags`, `DELETE /api/tags/[id]`). Contacts can have multiple tags via `GET/POST /api/contacts/[id]/tags` and `DELETE /api/contacts/[id]/tags/[tagId]`.

`app/(dashboard)/contatti/FoldersPanel.tsx` renders the sidebar with folder list (including RSA/NR virtual entries), counts, rename/delete actions, and a per-folder bulk WhatsApp button (hover to reveal). The WA button calls `GET /api/contacts/bulk-whatsapp?folder_id=<id>` then iterates `POST /api/contacts/{id}/start-whatsapp`.

The contacts page (`app/(dashboard)/contatti/page.tsx`) reads `?folder=<id|RSA|NR>` from the URL to filter contacts. The folder + search filter lives in `lib/contacts-filter.ts` (`applyContactsFilter`, `fetchAllFilteredContacts`, paginated past the 1000-row cap) and is shared by the page, `GET /api/contacts/ids` ("Seleziona tutti i N contatti" across pages) and `GET /api/contacts/bulk-whatsapp?folder=<id|RSA|NR|RD|AP|CC>&q=` (legacy `?folder_id=` still accepted). The admin WhatsApp button in the page header is scoped to the active folder/search ("Contatta tutti in «cartella»"); with a selection, "Contatta selezionati" contacts only the selected IDs. Moving a selection uses `POST /api/contacts/bulk-move` `{ ids, folder_id }`. Pagination shows page numbers plus a "Vai a pagina" input. Tag badges for all contacts on the current page are loaded in a single `contact_tags` batch query (avoids N+1).

### Email Notifications

`lib/email.ts` wraps the **Resend API** (`resend` npm package). Domain `capobiancocrm.com` is verified on Resend with DNS records on Vercel. Default sender: `Capobianco CRM <noreply@capobiancocrm.com>`.

Email is sent in two places:
1. **Calendar creation** (`POST /api/appointments`) — sends to the assigned salesperson's `users.email` after inserting the appointment.
2. **WhatsApp booking** (`HTTP_Email_Notify` node in n8n workflow 01b) — calls Resend directly from n8n using the API key, since n8n writes appointments to Supabase directly and never calls `/api/appointments`.

`GET /api/test-email?to=<address>` (admin only) — diagnostic endpoint to verify Resend works from Vercel without creating a real appointment.

`POST /api/appointments/email-notify` (admin/Bearer auth) — standalone endpoint that accepts `{ appointment_id }`, fetches appointment + salesperson, sends email. Created for n8n use but currently n8n calls Resend directly.

### Weekly AP Digest (Cron)

`GET /api/cron/weekly-ap-digest` — triggered by Vercel Cron (`vercel.json`, schedule `0 7 * * 1`, i.e. Monday 07:00 UTC ≈ 09:00 CEST / 08:00 CET — Vercel Cron has no timezone support, so this drifts by 1h across the DST change; adjust the cron string if exact local time matters more than the DST-relative approximation). Auth: requires header `Authorization: Bearer $CRON_SECRET` (not session/Bearer-CRM_API_TOKEN like other routes — this is a separate secret since Vercel Cron calls it directly, not via the UI or n8n).

Computes the current AP count via `getApCount()` (`lib/ap.ts`). If 0, sends nothing and returns `{ skipped: true }`. Otherwise emails every `role = 'salesperson'` user (not admins) with a subject/body containing the count and a randomly-picked ironic one-liner from a fixed pool in the route file, via `sendEmail()` (`lib/email.ts`). Returns `{ apCount, sent, failed }`. Per-recipient failures are logged and don't block the rest of the batch.

Manual test locally: `curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/weekly-ap-digest`. The actual scheduled trigger only fires on the deployed Vercel production environment.

### Appointments
`/api/appointments` (GET/POST) and `/api/appointments/[id]` (PATCH/DELETE) use `getSessionOrToken` — accessible from both browser and n8n. Salespersons see only their own appointments; admins see all. POST also updates `contacts.appointment_date` and `contacts.appointment_status`. The `/calendario` page is a full monthly calendar with chip-per-day display and a chronological list below the grid.

### Leaderboard RPC
The leaderboard uses a PostgreSQL function `get_leaderboard(date_from TIMESTAMPTZ)` in `scripts/schema.sql`, called via `supabase.rpc("get_leaderboard", { date_from })`. The `GET /api/leaderboard` route accepts `?period=all|month|quarter|year` and calculates `date_from` accordingly.

### Duplicate Detection
`lib/duplicates.ts` — both functions are **async** (Supabase queries):
- `checkSingleDuplicate(email?, phone?)` — real-time form validation via `GET /api/contacts/check-duplicate`.
- `analyzeImportRows(rows[])` — import preview; detects DB conflicts and within-file conflicts via in-memory Maps.

`normalizePhone(phone)` strips Italian prefixes (`+39`, `0039`) and leading zeros before comparison.

### Excel Import Flow (2-phase)
1. `POST /api/contacts/import/preview` — parses `.xlsx` with `lib/excel-parser.ts`, runs `analyzeImportRows`, returns preview JSON (no DB writes). Column headers are detected flexibly (Italian and English aliases via `COLUMN_MAP`).
2. `POST /api/contacts/import/confirm` — bulk-inserts via `supabase.from("contacts").insert(records)`.

### Sales Pipeline
Statuses: `lead` → `prospect` → `trattativa` → `vinto` → `perso`.
`PATCH /api/sales/[id]` logs status changes to the `activities` table automatically.
`SalesKanban.tsx` uses HTML5 drag-and-drop with **optimistic UI** — local state updates immediately, reverts on API failure.

### Role-Based Access
- `admin`: all contacts and sales, can delete, manages users at `/impostazioni`.
- `salesperson`: all contacts, only their own sales and appointments.
- Enforced server-side in every API route (middleware alone is not sufficient).

### n8n Integration
API routes that n8n calls accept `Authorization: Bearer <CRM_API_TOKEN>` via `lib/api-auth.ts`. The Bearer token grants synthetic admin access. Relevant endpoints: `/api/contacts`, `/api/contacts/[id]`, `/api/interactions`, `/api/products/search`, `/api/notifications/email`.

**WhatsApp conversation start**: `POST /api/contacts/[id]/start-whatsapp` is called by the CRM UI. It always allows starting a new conversation (no 409 block for existing sessions — re-start is intentional). It POSTs to `{N8N_WEBHOOK_BASE_URL}/webhook/capobianco/avvia-conversazione` with contact data including a freshly generated `conversation_session_id` (`conv_{id}_{timestamp}`), and also sends `salesperson_id` and `created_by_id`. The `bulk-whatsapp` route returns all contacts with a phone number regardless of active session.

**WhatsApp inbound routing**: `00 WhatsApp Ingresso` receives every inbound WhatsApp message. It extracts `phone` (full E.164 without `+`, e.g. `393883856494`) and `localPhone` (without `39` prefix). It queries Supabase `contacts` with `or=(wa_contact_id.eq.{phone},phone.ilike.*{localPhone})`. If a contact is found, it updates `ultima_interazione` and triggers `01b AI Turn Handler`. If no contact is found, it creates a new one and sets `wa_contact_id`. **Phone format**: `wa_contact_id` must be stored as the full international number without `+` (e.g. `393883856494`). Workflow `01 Avvio Conversazione` sets `wa_contact_id` on the contact immediately after sending the greeting — this is what enables `00 WhatsApp Ingresso` to match the contact when the customer replies.

**Critical — session_id continuity**: `HTTP_Trigger_Agent02` in `00 WhatsApp Ingresso` passes `conversation_session_id: $json.n8n_session_id || $json.contact_id`. This must use `n8n_session_id` (the value set by workflow 01) so that `HTTP_Load_History` in 01b can find the full conversation history. If this falls back to `contact_id`, each inbound reply appears as a new conversation and context is lost.

**01b AI Turn Handler** (note: `HTTP_OpenAI_Analyze` actually calls the Anthropic API, model `claude-opus-4-7`): runs synchronously (no WAIT node). Loads interaction history from `interactions` table (scoped to the current `conversation_session_id`), calls GPT-4o, sends WA reply, then optionally creates/updates an appointment and archives a conversation summary. The `RESPOND_Ack` node fires immediately with `{"started": true}` (responseMode: responseNode) so the caller is not blocked.

**Interaction `tipo` values** (confirmed from production data): `whatsapp_inbound` (customer reply), `whatsapp_outbound` (AI reply sent), `conversation_summary` (AI-generated summary saved at end of session). These are set by n8n HTTP Request nodes — not by the CRM API.

**Contact detail page** (`/contatti/[id]`): the Server Component fetches conversation summaries (`interactions` where `tipo='conversation_summary'`) and distinct session count, passing them as props to `ContactDetailClient`. The client shows: conversation count, last contact date (`ultima_interazione`), active-session badge (`n8n_session_id`), collapsible archive of past summaries, and always-visible WhatsApp start button (re-starting is allowed).

`notification_queue` table stores outbound emails queued by `/api/notifications/email`. No SMTP sender is wired up by default.

### WhatsApp Campaigns (Manutenzione / Eventi)
Migration v4 in `scripts/schema.sql`: tables `campaigns` (`tipo` manutenzione|eventi, `titolo`, `ai_prompt`, `target_type` all|folder|tag + `target_id`, `status` bozza|inviata), `campaign_files`, `campaign_recipients` (`status` inviato|errore|risposto, `session_id`, `replied_at`, `files_sent_at`), column `contacts.active_campaign_id`, public Storage bucket `campaign-files`.

- Every campaign opens with Meta template **`capobianco_novita`** (it, MARKETING, approved), defined in `lib/whatsapp-templates.ts`. The commercial template `capobianco_crm` (workflow 01) is separate and untouched.
- Sending is done **directly from the CRM** via WhatsApp Cloud API (`lib/whatsapp.ts`), not n8n. The UI (`components/campaigns/CampaignEditor.tsx`) fetches `GET /api/campaigns/[id]/recipients` (skips contacts already reached) and loops `POST /api/campaigns/[id]/send` one contact at a time (avoids Vercel timeouts). Each send sets `contacts.n8n_session_id = camp_{campaignId}_{contactId}_{ts}`, `active_campaign_id`, `wa_contact_id`, and logs a `whatsapp_outbound` interaction with `agente = campagna_{tipo}`.
- Recipients: `lib/campaigns.ts` `resolveRecipients()` — contacts with phone, paginated past the 1000-row PostgREST cap, deduplicated by normalized WA number.
- Files are uploaded browser → Supabase Storage via signed URL (`POST /api/campaigns/[id]/files/sign`, then `POST /api/campaigns/[id]/files` to register). Limits in `lib/campaign-config.ts` (WA media limits). `public_url` is stored so n8n can send media by link.
- `POST /api/contacts/[id]/start-whatsapp` clears `active_campaign_id` (a commercial conversation takes over).
- Write actions are admin-only; salespeople see campaigns read-only.
- **Inbound routing (n8n)**: `00 WhatsApp Ingresso` has `IF_Is_Campaign` after `SET_Merge_Contact_ID`: if `n8n_session_id` starts with `camp_` it calls `HTTP_Trigger_Campaign` → webhook `capobianco/campagna-turn` (workflow 02), otherwise `HTTP_Trigger_Agent02` → 01b as before. Routing is by session prefix (not `active_campaign_id`) so 00 does not depend on migration v4.
- **Workflow 02 Campagne AI** (`fgUYabZktIhFdzmx`): `TRIGGER_Campaign_Turn → RESPOND_Ack → CODE_Init` (parses `campaign_id` from `camp_{campaignId}_{contactId}_{ts}`) `→ HTTP_Save_Inbound → HTTP_Load_Campaign` (single object with embedded `campaign_files` and this contact's `campaign_recipients`) `→ HTTP_Load_History → CODE_Build_Prompt` (system = `campaigns.ai_prompt` + fixed context/rules) `→ HTTP_Claude_Reply → CODE_Parse_Reply` (text + `---METADATA---` `{send_files, not_interested}`) `→ HTTP_WA_Send_Reply → HTTP_Save_Outbound → HTTP_Update_Recipient` (status `risposto`) `→ IF_Send_Files → CODE_File_Items → HTTP_WA_Send_Media` (image/video/document by link, batch 1) `→ CODE_Collect_Files → HTTP_Mark_Files_Sent → HTTP_Save_Files_Log`. Files are sent once per contact, only when the AI sets `send_files=true` (customer did not refuse). Agent name in interactions: `ANGELA_AI`.

### Products Search
`GET /api/products/search?categoria=...&provincia=...&budget=...` returns scored product matches. Products are stored in the `products` table.

## Dashboard pages

| Route | Description |
|---|---|
| `/dashboard` | Stats overview (Server Component) |
| `/contatti` | Contact list with folder sidebar, tags, bulk WA per folder, Excel import |
| `/vendite` | Sales Kanban (`SalesKanban` client, drag-and-drop) |
| `/classifica` | Leaderboard (`LeaderboardClient`, calls `get_leaderboard` RPC) |
| `/impostazioni` | Admin-only user management (`UsersManager` client) |
| `/calendario` | Monthly calendar for appointments (`CalendarioClient`) |
| `/manutenzione`, `/manutenzione/[id]` | Campagne WA manutenzione (lista + editor) — vedi "WhatsApp Campaigns" |
| `/eventi`, `/eventi/[id]` | Campagne WA eventi (lista + editor) — vedi "WhatsApp Campaigns" |

## n8n Workflow IDs

| Workflow | ID |
|---|---|
| `00 WhatsApp Ingresso` (inbound webhook, contact lookup, triggers 01b) | `0Y24BgIZQwpJE3br` |
| `00 WhatsApp Verify` (Meta webhook verification) | `kwmlvDjM7MayoD9E` |
| `00 WhatsApp Invio Template` (outbound template sender) | `a5aEt1j7n19EHVc8` |
| `01 Avvio Conversazione da CRM` (CRM UI → greeting → set wa_contact_id → trigger 01b) | `qvRwSaPpXCwDMSqv` |
| `01b AI Turn Handler` (history load, GPT-4o, WA reply, appointment booking) | `q0xmpvyu7PLEIDiS` |
| `02 Campagne AI` (Manutenzione/Eventi replies: campaign prompt, Claude, WA reply, attachments) | `fgUYabZktIhFdzmx` |

### Workflow 01 Avvio Conversazione node sequence (6 nodes)

```
TRIGGER_CRM_Avvio → HTTP_WA_Greeting (template) → HTTP_Save_Greeting
  → HTTP_Set_WA_Contact_ID (PATCH contacts: wa_contact_id = normalizedPhone)
  → HTTP_Trigger_AI_Turn → SET_Response_OK
```

`HTTP_Set_WA_Contact_ID` normalizes the phone from the CRM format (`+39 388 385 6494`) to E.164 without `+` (`393883856494`) and writes it to `contacts.wa_contact_id`. This is required so that `00 WhatsApp Ingresso` can match the contact when the customer replies.

### Workflow 01b node sequence (21 nodes)

```
TRIGGER_AI_Turn → RESPOND_Ack → HTTP_Save_Inbound → HTTP_Load_History
  → CODE_Fetch_Appt_Context → CODE_Build_AI_Prompt → HTTP_OpenAI_Analyze
  → CODE_Parse_Response → CODE_Set_Direct_Reply → HTTP_WA_Send_Reply
  → HTTP_Save_Outbound → IF_Appointment_Requested
      [true]  → HTTP_Get_Salesperson_By_Zone → CODE_Pick_Salesperson
                → HTTP_Delete_Old_Appointment → HTTP_Create_Appointment
                → HTTP_Email_Notify → HTTP_Update_Contact_Appointment
                → HTTP_Save_Summary → IF_Has_Summary → HTTP_Insert_Summary
      [false] → HTTP_Save_Summary → IF_Has_Summary → HTTP_Insert_Summary
```

Key implementation notes:
- `HTTP_Load_History` queries `interactions?contact_id=eq.{id}&session_id=eq.{conversation_session_id}&order=timestamp.asc` — filters by **both** contact_id AND session_id. History is scoped to the current session only.
- `CODE_Fetch_Appt_Context` runs `runOnceForAllItems` and returns empty arrays (`contact_existing_appts: [], busy_slots: []`) — HTTP calls inside Code nodes are disabled on this n8n instance (see constraint below).
- `CODE_Build_AI_Prompt` runs `runOnceForAllItems`. Injects today's date so the AI can resolve relative days ("venerdì prossimo") to exact ISO dates. System prompt includes REGOLE, CATALOGO (New Holland / JCB portals + Agriaffaires for used), and incentivi.
- AI response format: natural text first, then `---METADATA---` separator, then JSON metadata. `CODE_Parse_Response` splits on the separator. **Do not re-add `response_format: {type: "json_object"}`** — it breaks natural language output.
- `IF_Appointment_Requested` condition: `String($('CODE_Set_Direct_Reply').item.json.appointment_requested) == "true"` (string equality, reads from `CODE_Set_Direct_Reply` explicitly). **Do not use `$json.appointment_requested`** — after `HTTP_Save_Outbound` (Supabase 204) `$json` is empty. **Do not use `boolean.true` / `singleValue` operator** — it silently evaluates false from Code node output.
- `HTTP_Delete_Old_Appointment` deletes any existing `status=scheduled` appointment for the contact before creating the new one (prevents double-booking).
- `HTTP_Get_Salesperson_By_Zone` selects `id,name,zona,email` — the `email` field is used by `HTTP_Email_Notify`.
- `CODE_Pick_Salesperson` extracts `resolved_salesperson_id`, `resolved_salesperson_email`, `resolved_salesperson_name` from the matched user row.
- `HTTP_Email_Notify` calls **Resend API directly** (`POST https://api.resend.com/emails`) with the Resend API key hardcoded in the node header. Sends to `resolved_salesperson_email` (from the zone-matched user). `continueOnFail: true` — email failure does not block the workflow.
- `HTTP_Save_Outbound` and all subsequent nodes reference `$('CODE_Set_Direct_Reply').item.json.*` explicitly — **not** `$json.*`.
- Workflow 00 fetches `created_by_id` from contacts and passes it as `salesperson_id` to 01b.

### n8n Code node constraint
**NON usare HTTP calls nei Code node.** Né `$helpers.httpRequest()` né `fetch()` sono disponibili nel task runner esterno di questa istanza — entrambi falliscono silenziosamente (se in try/catch) o crashano. Tutte le chiamate HTTP a Supabase devono usare nodi **HTTP Request** nativi di n8n.

Se un Code node deve produrre dati per il passo successivo senza HTTP, restituire valori statici/calcolati. Se servono dati da Supabase, aggiungere un nodo HTTP Request prima del Code node e referenziarne l'output con `$('NodeName').item.json`.

## Miscellaneous

`capobianco.db` / `capobianco.db-shm` / `capobianco.db-wal` in the project root are leftover SQLite artifacts from early development. Supabase is the only active database — these files are unused.

## Branding
Tailwind custom tokens in `tailwind.config.ts`:
- `brand` / `brand-dark` / `brand-light`: yellow `#ffc300` family
- `text` / `text-muted` / `text-light`: dark gray `#333333` family
- `status.*`: per-pipeline-stage colors (lead=slate, prospect=blue, trattativa=amber, vinto=green, perso=red)

Fonts: `font-heading` (Noto Sans), `font-body` (Open Sans) via `next/font/google` in `app/layout.tsx`.
