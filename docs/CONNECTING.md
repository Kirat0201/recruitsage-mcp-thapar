# Connecting any MCP client

The server speaks standard MCP over two transports:

- **stdio** (default): the client launches `node src/mcp.mjs` as a child process. Works with Claude Code, Claude Desktop, Cursor, VS Code, Codex, Windsurf and most other clients.
- **Streamable HTTP** (`--http`): a long-running local server at `http://127.0.0.1:8765/mcp`, protected by a bearer token. Use it for clients that only take a URL.

Both serve the same 36 tools (37 with the opt-in autopilot). Every tool carries MCP annotations (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`), so clients that respect them can auto-approve the 16 read-only tools and confirm the rest. `submit_job_application` (and `run_application_autopilot`, when enabled) are marked destructive because they submit real applications.

## 1. Install once

Requires Node.js 22.13 or newer (`node:sqlite`).

```bash
git clone https://github.com/Kirat0201/recruitsage-codex-bridge.git
```

```bash
cd recruitsage-codex-bridge && npm install
```

Credentials are optional for cached tools. For live tools, create `.env` with `RS_ANON_KEY=` and `RS_ACCESS_TOKEN=` (see the README), then:

```bash
chmod 600 .env
```

A `.env` readable by others is ignored with a warning on stderr; the server still starts.

In every example below, replace `/ABS/PATH` with the absolute path to your clone. Clients start servers from their own working directory, so relative paths will not work.

## 2. stdio clients

**Claude Code**

```bash
claude mcp add recruitsage -- node /ABS/PATH/src/mcp.mjs
```

**Codex CLI**

```bash
codex mcp add recruitsage -- node /ABS/PATH/src/mcp.mjs
```

**Claude Desktop** (`~/Library/Application Support/Claude/claude_desktop_config.json`), **Cursor** (`~/.cursor/mcp.json`), **Windsurf** and most JSON-configured clients:

```json
{
  "mcpServers": {
    "recruitsage": {
      "command": "node",
      "args": ["/ABS/PATH/src/mcp.mjs"]
    }
  }
}
```

**VS Code** (`.vscode/mcp.json`):

```json
{
  "servers": {
    "recruitsage": { "type": "stdio", "command": "node", "args": ["/ABS/PATH/src/mcp.mjs"] }
  }
}
```

If the client cannot find `node` (common for GUI apps launched outside your shell), use the absolute path from `which node` as `command`.

## 3. HTTP clients

Generate a token and start the server:

```bash
export MCP_AUTH_TOKEN="$(openssl rand -hex 32)"
```

```bash
npm run start:http
```

Point the client at `http://127.0.0.1:8765/mcp` with header `Authorization: Bearer <token>`. For example, Claude Code:

```bash
claude mcp add --transport http recruitsage http://127.0.0.1:8765/mcp --header "Authorization: Bearer $MCP_AUTH_TOKEN"
```

Security limits of HTTP mode:

- It binds to `127.0.0.1` only and rejects requests whose `Host` is not local (DNS-rebinding protection).
- It refuses to start without a token of at least 32 characters.
- It is stateless: each POST gets a fresh MCP server; there are no sessions or server-sent notifications.
- Do not expose the port with a generic reverse proxy. For ChatGPT, use OpenAI's Secure MCP Tunnel (`tunnel-client`) wrapping the stdio command, so no port is exposed.

## 4. Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `RECRUITSAGE_DATA_DIR` | `<clone>/data` | SQLite cache, sessions, documents, Gmail tokens |
| `RECRUITSAGE_ENV_FILE` | `<clone>/.env` | RecruitSage credentials file |
| `RECRUITSAGE_PROJECTS_ROOT` | unset | Root scanned by `sync_project_memory` |
| `RECRUITSAGE_CAREER_ROOT` | unset | Only folder `import_resume` and `register_resume_source` may read |
| `RECRUITSAGE_ENABLE_AUTOPILOT` | unset | `1` registers `run_application_autopilot` |
| `MCP_TRANSPORT` | `stdio` | Set to `http` instead of passing `--http` |
| `MCP_PORT` | `8765` | HTTP port (`0` picks a free one) |
| `MCP_AUTH_TOKEN` | none | Required bearer token for HTTP mode |

Several agents can connect at once. Each stdio client starts its own process, and all of them share one SQLite file (WAL mode with a 5-second busy timeout).

## 5. Check it works

Ask the agent: "Use RecruitSage `list_jobs` with limit 1 and tell me the total and sync timestamp." A cached call needs no credentials. `npm test` also runs a real stdio and HTTP handshake from a foreign working directory with an empty data folder.

## Troubleshooting

- **Connection closed right after start**: run `node /ABS/PATH/src/mcp.mjs` in a terminal. Errors go to stderr; stdout carries only JSON-RPC.
- **`ERR_UNKNOWN_BUILTIN_MODULE: node:sqlite`**: Node is older than 22.13.
- **Live tools return `AUTH_REFRESH_REQUIRED`**: see the README section on bootstrapping a refresh token.
