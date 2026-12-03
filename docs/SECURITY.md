# Security model

## What stays where

- Credentials live in `.env` (must be mode 600) and `data/auth/session.json` (mode 600, directory mode 700). Tools never return them.
- The cache, downloaded JDs, resumes, Gmail tokens and shortlist attachments live under `data/`, which is gitignored and owner-only.
- RecruitSage requests go only to `https://api.recruit.thapar.edu`, through an allowlist of routes in `src/http.mjs`. Gmail requests use the read-only scope.
- There is no telemetry and no shared server. Each student runs their own copy.

## Prompt injection

Job descriptions and emails are untrusted text, and an agent can be tricked by instructions hidden inside them. The defenses:

- The only portal write is application submission. Offers, profile edits and other mutations are not exposed.
- `submit_job_application` needs a fresh intent from `prepare_job_application` (30-minute expiry) and the exact per-job approval text, and it rechecks eligibility and duplicates before sending once.
- Submission tools carry `destructiveHint: true`, so clients that honor annotations ask before calling them. Keep that confirmation on in your client.
- `run_application_autopilot` skips the approval step and is only registered when `RECRUITSAGE_ENABLE_AUTOPILOT=1`.
- `import_resume` and `register_resume_source` only read files inside `RECRUITSAGE_CAREER_ROOT`.

## HTTP mode

`--http` listens on `127.0.0.1` only, rejects non-local `Host` headers, and requires a bearer token of 32+ characters. Do not put it behind a public proxy.

## If something leaks

If you pasted a token anywhere, sign out of RecruitSage in the browser (this ends the session), sign in again, and replace the values in `.env`. Delete `data/auth/session.json` if a refresh token was exposed.
