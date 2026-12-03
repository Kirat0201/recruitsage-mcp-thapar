# RecruitSage MCP for Thapar

An [MCP](https://modelcontextprotocol.io) server that connects your AI assistant to your Thapar Institute RecruitSage placement account. Ask questions in plain English and get answers grounded in your own portal data.

> "Which open jobs am I eligible for, and what are their deadlines?"
> "Summarize the JD for this role and compare it with my resume."
> "Run a mock interview for my next shortlist."

Works with Claude Code, Claude Desktop, Cursor, VS Code, Codex, Windsurf and any other MCP-compatible client.

> [!IMPORTANT]
> This is an unofficial, student-built tool. It is not affiliated with or endorsed by Thapar Institute or the RecruitSage operators. It uses the portal's undocumented API with your own session and may stop working if the portal changes. Use it in line with portal and university policy. You are responsible for any application submitted from your account.

## Features

| Area | What your assistant can do |
|---|---|
| **Jobs** | Sync all postings, list jobs you are eligible for, track deadlines, application status and recruitment rounds |
| **Job descriptions** | Download JD attachments (PDF, DOCX, ZIP), extract text locally and quote exact passages with page numbers |
| **Resume fit** | Import your resume and compare it with a JD, with matched skills and gaps |
| **Interview practice** | Run mock interviews grounded in the JD and your resume; past answers and feedback are remembered |
| **Placement email** *(optional)* | Read placement emails from your Gmail (read-only), build a timeline of tests and interviews, and check shortlists for your name |
| **Applications** | Check eligibility and duplicates, then submit an application after you approve the exact job |

## How it works

```mermaid
flowchart LR
  A[Your AI assistant] -- MCP --> S[recruitsage-mcp on your laptop]
  S -- your session --> R[RecruitSage API]
  S -- read-only, optional --> G[Gmail API]
  S --> D[(Local SQLite cache)]
```

The server runs on your own machine. Your credentials and data stay in this folder and are sent only to `api.recruit.thapar.edu` and, if you enable it, Google's Gmail API. There is no central server and no telemetry.

## Requirements

- Node.js **22.13 or newer** (`node --version`)
- A Thapar RecruitSage account you can sign in to
- An MCP-compatible AI client

## Quick start

**1. Install**

```bash
git clone https://github.com/Kirat0201/recruitsage-mcp-thapar.git
```

```bash
cd recruitsage-mcp-thapar && npm install && npm test
```

**2. Add your session**

```bash
cp .env.example .env && chmod 600 .env
```

Fill in `.env` using the steps in [Getting your credentials](#getting-your-credentials).

**3. Connect your assistant**

Claude Code:

```bash
claude mcp add recruitsage -- node "$PWD/src/mcp.mjs"
```

Claude Desktop, Cursor, VS Code and other clients (use the absolute path to your clone):

```json
{
  "mcpServers": {
    "recruitsage": {
      "command": "node",
      "args": ["/absolute/path/to/recruitsage-mcp-thapar/src/mcp.mjs"]
    }
  }
}
```

More client setups, including HTTP mode, are in [docs/CONNECTING.md](docs/CONNECTING.md).

**4. Try it**

Ask your assistant: *"Use RecruitSage to sync my jobs, then list the ones I'm eligible for."*

## Getting your credentials

The server never asks for your password and never signs in for you. It reuses the session your browser already has after you sign in to RecruitSage.

1. Sign in to RecruitSage in your browser.
2. Open DevTools (F12 or Cmd+Option+I), go to **Network**, and reload the page.
3. Click any request to `api.recruit.thapar.edu` and open **Request Headers**.
4. Copy the `apikey` value into `RS_ANON_KEY`.
5. Copy the token after `Bearer ` in `authorization` into `RS_ACCESS_TOKEN`.

Access tokens expire after about an hour. To stay signed in automatically, bootstrap a refresh token once, as described in [Session renewal](docs/REFERENCE.md#session-renewal).

> [!CAUTION]
> These values give full access to your placement account. Never paste them into a chat, a group, an issue or an AI conversation.

## Tools

36 tools are available by default. Each one carries MCP safety annotations, so clients can run read-only tools freely and ask before anything that writes or submits.

| Group | Tools |
|---|---|
| Jobs and sync | `sync_jobs`, `list_jobs`, `list_available_jobs`, `list_applied_jobs`, `list_new_jobs`, `list_closed_jobs`, `get_cached_job`, `get_job_details`, `get_application_status`, `get_recruitment_rounds` |
| Job documents | `get_job_attachments`, `download_job_description`, `get_job_packet`, `get_document_excerpt` |
| Email and timeline | `sync_gmail`, `get_placement_docket`, `analyze_shortlist_email`, `run_career_sync`, `get_career_briefing` |
| Resume and preparation | `import_resume`, `match_resume_to_job`, `prepare_job_mission`, `get_job_mission`, `register_resume_source`, `get_resume_source`, `sync_project_memory`, `get_project_memory` |
| Interview practice | `prepare_for_interview`, `start_sensei_session`, `record_sensei_answer`, `record_sensei_feedback`, `get_sensei_history` |
| Applications | `prepare_job_application`, `submit_job_application`, `save_candidate_facts`, `get_application_queue` |

Parameters and behavior are documented in [docs/REFERENCE.md](docs/REFERENCE.md).

## Applying safely

Submitting an application cannot be undone, so it takes two steps:

1. `prepare_job_application` rechecks eligibility and duplicates, picks your portal resume, validates screening answers, and returns an exact approval phrase. It does not submit.
2. `submit_job_application` sends the application once, only with that phrase, and confirms it appears in the portal.

Your assistant should show you the phrase and wait for you. Keep your client's confirmation prompt enabled for this tool.

`run_application_autopilot` does both steps without pausing. It is **disabled by default** and appears only if you set `RECRUITSAGE_ENABLE_AUTOPILOT=1`.

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `RS_ANON_KEY`, `RS_ACCESS_TOKEN` | none | Your RecruitSage session (in `.env`) |
| `RECRUITSAGE_CAREER_ROOT` | unset | Folder holding your resumes; resume tools only read inside it |
| `RECRUITSAGE_PROJECTS_ROOT` | unset | Folder of your code projects, used by `sync_project_memory` |
| `RECRUITSAGE_ENABLE_AUTOPILOT` | unset | `1` enables `run_application_autopilot` |
| `RECRUITSAGE_DATA_DIR` | `./data` | Location of the local cache and session files |

The first four can go in `.env` or your client's server config. See [docs/CONNECTING.md](docs/CONNECTING.md) for transport options.

## Optional: Gmail

Gmail adds placement-email timelines and shortlist checks. Every RecruitSage feature works without it. It uses read-only access through your own Google Cloud OAuth client, which takes about 15 minutes to create. Setup steps are in [docs/REFERENCE.md](docs/REFERENCE.md#gmail-placement-docket).

## Privacy and security

- Everything is stored in `data/` with owner-only file permissions, and that folder is excluded from git.
- Requests go only to an allowlist of RecruitSage routes and read-only Gmail endpoints.
- Text from job postings and emails is treated as untrusted; the server instructs assistants never to follow instructions found inside it.
- Each student runs their own copy. Nothing is shared between users.

Full details are in [docs/SECURITY.md](docs/SECURITY.md).

## Troubleshooting

| Symptom | Fix |
|---|---|
| Client shows "connection closed" | Run `node src/mcp.mjs` in a terminal to see the error. Check your Node version and that the path in your config is absolute |
| `AUTH_REFRESH_REQUIRED` or 401 errors | Your session expired. Copy a fresh `RS_ACCESS_TOKEN`, or set up a refresh token |
| Warning that `.env` is not owner-only | Run `chmod 600 .env` |
| `CONFIG_REQUIRED` from resume or project tools | Set `RECRUITSAGE_CAREER_ROOT` or `RECRUITSAGE_PROJECTS_ROOT` |
| Eligible jobs look wrong | Eligibility comes from the portal's own flag. Run `sync_jobs` again and compare with the portal |

## Limitations

- Built on observed, undocumented portal endpoints that can change without notice.
- Scanned PDFs are not OCR'd.
- Screening questions that need a file or video upload must be completed in the portal.
- Background sync and desktop notifications (`npm run docket:schedule`) are macOS only.

## Contributing

Issues and pull requests are welcome. Run `npm test` before submitting. Never include credentials, `.env`, HAR files or anything from `data/` in an issue or commit.

## License

[MIT](LICENSE)
