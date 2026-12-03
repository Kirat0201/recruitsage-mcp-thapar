# RecruitSage MCP bridge

Connect your own AI agent (Claude Code, Claude Desktop, Cursor, Codex, VS Code, or any MCP client) to your Thapar RecruitSage placement account. Ask things like "which open jobs am I eligible for?", "summarize this JD", or "prep me for this interview", and the agent answers from your own portal data.

> **Unofficial.** Not affiliated with Thapar University or the RecruitSage operators. It uses undocumented portal endpoints with **your own** session, may break without notice, and may conflict with portal or university policy. Use at your own risk. You are responsible for every application it submits.

## What it can do

- Sync and search jobs, eligibility, deadlines, application status and JD attachments into a local SQLite cache.
- Optional: read placement emails from your own Gmail (read-only) and match shortlists to you.
- Resume matching, interview practice ("Sensei") and job preparation notes, stored locally.
- **Submit real applications** with `prepare_job_application` → `submit_job_application`. Submission cannot be undone. The tools are marked destructive, so well-behaved clients ask before calling them. Never approve a submission you did not ask for.

Everything stays on your machine in `data/` (owner-only permissions). Credentials go only to `https://api.recruit.thapar.edu` and, if enabled, Google's Gmail API. Nothing is sent to the author.

## Quick start

Requires Node.js 22.13+.

```bash
git clone https://github.com/Kirat0201/recruitsage-codex-bridge.git
```

```bash
cd recruitsage-codex-bridge && npm install && npm test
```

```bash
cp .env.example .env && chmod 600 .env
```

Fill in `.env` (next section), then connect your agent with [docs/CONNECTING.md](docs/CONNECTING.md). Claude Code example:

```bash
claude mcp add recruitsage -- node "$PWD/src/mcp.mjs"
```

Then ask your agent: "Use RecruitSage sync_jobs, then list my available jobs."

## Getting your credentials

The bridge never asks for your password and never logs in for you. It reuses the session you already have after signing in to RecruitSage in your browser. Treat these values like a password: never paste them into a chat, a group, or an issue.

1. Sign in to RecruitSage normally in your browser.
2. Open DevTools (F12) → **Network**, reload, and click any request to `api.recruit.thapar.edu`.
3. Under **Request Headers**, copy the `apikey` value into `RS_ANON_KEY`, and the token after `Bearer ` in `authorization` into `RS_ACCESS_TOKEN`.
4. Optional, for automatic renewal: in DevTools → **Application** → **Local Storage**, open the `sb-…-auth-token` entry and copy its `refresh_token`. Bootstrap it through a hidden prompt (below) instead of saving it in `.env`.

Access tokens expire after about an hour. Without a refresh token, repeat step 3 when tools report an expired session.

## Configuration

| Setting | Where | Purpose |
|---|---|---|
| `RS_ANON_KEY`, `RS_ACCESS_TOKEN` | `.env` | Your RecruitSage session |
| `RECRUITSAGE_CAREER_ROOT` | `.env` or client env | Folder holding your resumes. `import_resume` and `register_resume_source` only read files inside it |
| `RECRUITSAGE_PROJECTS_ROOT` | `.env` or client env | Folder of your code projects, for `sync_project_memory` |
| `RECRUITSAGE_ENABLE_AUTOPILOT` | `.env` or client env | `1` adds `run_application_autopilot`, which submits without a separate approval step. Off by default |
| `RECRUITSAGE_DATA_DIR`, `MCP_*` | client env | See [docs/CONNECTING.md](docs/CONNECTING.md) |

## Session renewal

The portal uses Supabase Auth JWTs. A valid refresh token enables automatic renewal 60 seconds before expiry and one refresh-and-retry on HTTP 401. Refreshed access and refresh tokens are rotated into ignored `data/auth/session.json` with mode 600; the directory is mode 700. The MCP process rereads the session and `.env` for every request, so the tunnel child can use rotated credentials without restarting. HTTP 403 remains an access-denied error.

With a refresh token, the bridge renews your session automatically. Bootstrap it once through a hidden terminal prompt (zsh) so it never lands in shell history:

```sh
read -s 'RS_REFRESH?RecruitSage refresh token: '
printf '%s' "$RS_REFRESH" | npm run auth:bootstrap
unset RS_REFRESH
```

This pipes the token through stdin; it does not put it in shell history, process arguments, or MCP output. Do not paste the token into chat. Bootstrap returns only a success flag and expiry, then future refreshes use the encrypted-in-transit Supabase Auth endpoint. If you cannot obtain a valid refresh token through an authorized session, supply a newer access token in the owner-only `.env` as a temporary fallback; automatic renewal will remain unavailable. The CLI does not implement an unverified password, OAuth, MFA, or CAPTCHA flow.

`AUTH_REFRESH_ALREADY_USED` means the RecruitSage server has already consumed the saved refresh token. The local file is preserved; repeating a refresh with it cannot repair the session. Sign in manually to your own RecruitSage account, capture a **new** refresh token from your authorized Supabase auth response, and repeat the hidden-stdin bootstrap above. Do not paste the token into chat or a command argument. The bridge uses an owner-only cross-process lock and atomic file replacement; a server-side rotation that succeeds immediately before a local process crash may still require a new authorized bootstrap.

The portal's auth service blocks CLI email sign-in with a CAPTCHA. Do not try to bypass it: sign in through the browser, then bootstrap.

## CLI

```sh
npm run probe                  # one live bundle request
npm run sync                   # live sync; skips if the last sync was <5 minutes ago
npm run sync -- --force        # force a refresh
npm run jobs:applied           # cached confirmed application rows
npm run jobs:new               # first seen in latest sync
npm run jobs:available         # live eligibility result cached by sync
npm run jobs:closed            # jobs marked closed by eligibility RPC
node src/cli.mjs jobs all 30
node src/cli.mjs detail JOB_UUID
node src/cli.mjs files JOB_UUID
node src/cli.mjs download JOB_UUID
node src/cli.mjs packet JOB_UUID live --documents
node src/cli.mjs packet JOB_UUID cache --documents
node src/cli.mjs excerpt DOCUMENT_ID_OR_SHA256 experience 0
node src/cli.mjs excerpt DOCUMENT_ID_OR_SHA256 700  # character offset
npm test
```

Job summaries and document paths stay small. Downloaded documents and extracted text are stored under ignored `data/`, with owner-only permissions. Source job IDs and attachment metadata are stored in SQLite. The raw ZIP reference snapshot remains separate and is never treated as live data.

## MCP

`run_application_autopilot` is **off by default**. Set `RECRUITSAGE_ENABLE_AUTOPILOT=1` only if you want an agent to submit without a separate approval step. When enabled, `run_application_autopilot({jobId})` uses the portal resume and saved candidate facts, asks for `missingQuestions`, then resumes when called with user-provided `answers`. Store reusable facts with `save_candidate_facts`; inspect pending work with `get_application_queue`. File/video questions require manual portal upload. Background job selection and unattended prompting are not part of this workflow.

Register this project's `src/mcp.mjs` as a stdio MCP server, for example `codex mcp add recruitsage -- node /ABSOLUTE/PATH/src/mcp.mjs`, or run `npm run start:http` for a token-protected local Streamable HTTP endpoint. Copy-paste configs for Claude Code, Claude Desktop, Cursor, VS Code, Codex and HTTP clients are in [docs/CONNECTING.md](docs/CONNECTING.md). The server resolves `.env` and `data/` relative to its own source tree unless `RECRUITSAGE_ENV_FILE` or `RECRUITSAGE_DATA_DIR` is set. Every tool carries MCP safety annotations. The current server exposes 37 tools across jobs, Gmail evidence, career briefing, Sensei practice, project/resume memory, and application execution. List tools have `limit` and `offset`; full document text remains in a local file and is not returned as a tool result.

`prepare_job_application` is read-only: it performs fresh duplicate/eligibility checks, selects a portal resume, validates screening answers, and returns an exact approval phrase in a 30-minute intent. `submit_job_application` is the sole RecruitSage mutation and must only be called after the owner sends that exact phrase. It invokes the portal's observed `submit-job-application` Edge Function once and verifies the resulting application row. An unknown network outcome is never retried automatically or called successful. CLI equivalents are `npm run application:prepare -- JOB_ID` and `npm run application:submit -- INTENT_ID "EXACT APPROVAL"`.

`get_job_packet({jobId, freshness, includeDocuments, maxExcerptChars})` combines identity, bounded role text, salary, deadline, eligibility, application status, rounds, and document metadata/excerpts. `live` performs authenticated detail, attachment, and application reads; eligibility and rounds are still labeled as cached. `cache` makes no network calls. `auto` uses a packet snapshot at most 15 minutes old when requested documents are cached, otherwise it fetches live. Fresh attachment metadata does not imply a fresh binary download: extracted text reports its local cache source, SHA-256, and download time when known. See [architecture](docs/ARCHITECTURE.md).

`get_document_excerpt({documentId?, sha256?, jobId?, keyword?, offset?, limit?, maxResults?})` reads only previously extracted local text. Supply a document UUID or the 64-character SHA-256 from a packet's `evidenceRef`. Without `keyword`, `offset` is a character offset and the response returns one excerpt. With a literal, case-insensitive `keyword`, `offset` is the match index and up to `maxResults` matches are returned. `limit` is 100–1,200 characters; `maxResults` is 1–3. The response includes page numbers when the cached PDF page map exists, character boundaries, source, and extraction time. Legacy PDFs are reparsed from their cached binary once to backfill page evidence; this makes **zero network requests**. A missing or mismatched local file fails explicitly. No arbitrary file path is accepted.

## Gmail placement docket (optional)

Gmail is optional; every RecruitSage tool works without it. Each student needs their own Google Cloud OAuth client, which takes about 15 minutes to set up. It requests only `gmail.readonly`; it cannot send, delete or label mail. OAuth and message bodies stay in ignored local `data/`, never in MCP responses. Configure Google Cloud manually: enable the Gmail API, configure the OAuth consent screen, add your Gmail address as a test user if the app is in Testing, create an **OAuth Desktop app** client, and download its JSON. Do not send that JSON or any token to ChatGPT. From this project directory:

```sh
mkdir -p data/gmail && chmod 700 data/gmail
install -m 600 /YOUR/LOCAL/PATH/client_secret.json data/gmail/oauth-client.json
npm run gmail:auth
```

The last command prints a Google consent URL and waits on `127.0.0.1` for five minutes. **Open the URL yourself**, sign in to the account you authorize, and approve read-only access. The CLI does not launch a browser. It stores that account's token in an owner-only file under `data/gmail/tokens/`, keyed by the account identity returned by Gmail. If Google's Testing mode expires the refresh grant, repeat `npm run gmail:auth` yourself. The client renews access tokens automatically while the grant remains valid.

Configure a narrow placement query and local matching rule, then sync:

```sh
npm run gmail:configure -- student@example.edu 'subject:placement' placement
npm run gmail:sync -- student@example.edu --live
npm run gmail:docket -- student@example.edu
```

Replace the example address with the authorized Gmail profile address. The initial scan is capped at 100 messages and five pages; narrow the query if the cap is reached. Later syncs use Gmail history IDs and re-scan a bounded baseline if the cursor expires. `auto` reuses a sync less than five minutes old; `live` makes a Gmail API request or fails. Changing a filter invalidates its old docket matches and starts a new baseline. Docket links use RecruitSage IDs or company and role text and carry source IDs and timestamps. Selection status remains unknown without direct evidence; a shortlist attachment alone does not establish selection.

MCP adds `sync_gmail({accountId, freshness?, maxMessages?})`, `get_placement_docket({accountId, freshness?, from?, to?, status?, limit?, offset?})`, and `analyze_shortlist_email({accountId, jobId, messageId, mode?})`. The last tool analyzes one selected message attachment or returns that job's stage event history. It returns only matched student coordinates, outcome, hash, stage and source reference; it never returns other students' rows.

Configure the verified Gmail email identity and optionally import additional identity fields from a private local JSON file (`accountId`, `universityEmail`, optional `fullName`, `nameVariants`, and `registrationIds`):

```sh
npm run identity:configure -- student@example.edu
npm run identity:import -- student@example.edu < /private/path/student-identity.json
npm run shortlist:analyze -- student@example.edu JOB_UUID GMAIL_MESSAGE_ID
npm run shortlist:history -- student@example.edu JOB_UUID
```

Identity data is saved under `data/identity/` with owner-only permissions. Shortlist analysis makes live Gmail message/attachment reads as needed, reuses hash-verified local attachment bytes, and stores stage events in the existing SQLite database. Missing identity, unclear job/stage, ambiguous matches and extraction failures remain explicit. Absence from an unverified list does not mean rejection.

## Limits

- Built against the portal's observed API, not a published contract. Field names and routes can change.
- Eligibility comes from the portal's own `eligible` flag. Compare it with the portal UI before relying on it.
- Scanned PDFs are not OCR'd. Screening questions that need a file or video upload must be completed in the portal.
- `src/schedule.mjs` and `src/career-nudge.mjs` (background sync and notifications) are macOS-only extras.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how it fits together and [docs/SECURITY.md](docs/SECURITY.md) for the threat model.

## License

MIT. See [LICENSE](LICENSE).
