import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const serverPath = fileURLToPath(new URL('../src/mcp.mjs', import.meta.url));
// Simulate a fresh clone on someone else's machine: foreign cwd, empty data dir, no credentials.
function freshEnv(t) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'rs-mcp-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return { dir, env: { ...process.env, RECRUITSAGE_DATA_DIR: path.join(dir, 'data'), RECRUITSAGE_ENV_FILE: path.join(dir, 'missing.env') } };
}

test('MCP exposes compact cached job tools without authentication or a browser', async t => {
  const { dir, env } = freshEnv(t);
  const transport = new StdioClientTransport({ command: process.execPath, args: [serverPath], cwd: dir, env, stderr: 'pipe' });
  const client = new Client({ name: 'recruitsage-test', version: '0.1.0' });
  try {
    await client.connect(transport);
    const tools = (await client.listTools()).tools;
    const names = tools.map(tool => tool.name);
    const byName = Object.fromEntries(tools.map(tool => [tool.name, tool]));
    for (const tool of tools) assert.equal(typeof tool.annotations?.readOnlyHint, 'boolean', `${tool.name} lacks annotations`);
    assert.equal(byName.list_jobs.annotations.readOnlyHint, true);
    assert.equal(byName.submit_job_application.annotations.destructiveHint, true);
    assert.equal(byName.run_application_autopilot, undefined, 'autopilot must be opt-in');
    assert.equal(byName.sync_jobs.annotations.openWorldHint, true);
    assert.ok(names.includes('sync_jobs'));
    assert.ok(names.includes('list_applied_jobs'));
    assert.ok(names.includes('get_job_packet'));
    assert.ok(names.includes('get_document_excerpt'));
    assert.ok(names.includes('sync_gmail'));
    assert.ok(names.includes('get_placement_docket'));
    assert.ok(names.includes('analyze_shortlist_email'));
    assert.ok(names.includes('prepare_job_mission'));
    assert.ok(names.includes('get_job_mission'));
    assert.ok(names.includes('sync_project_memory'));
    assert.ok(names.includes('get_project_memory'));
    assert.ok(names.includes('register_resume_source'));
    assert.ok(names.includes('get_resume_source'));
    assert.ok(names.includes('prepare_job_application'));
    assert.ok(names.includes('submit_job_application'));
    assert.equal(names.length, 36);
    const result = await client.callTool({ name: 'list_jobs', arguments: { limit: 2 } });
    assert.equal(result.isError, undefined);
    const data = JSON.parse(result.content[0].text);
    assert.equal(data.source, 'local SQLite cache');
    assert.ok(Array.isArray(data.jobs));
    const packet = await client.callTool({ name: 'get_job_packet', arguments: { jobId: 'ffffffff-ffff-4fff-8fff-ffffffffffff', freshness: 'cache' } });
    assert.equal(packet.isError, undefined);
    assert.equal(JSON.parse(packet.content[0].text).state, 'not_cached');
    const missingDocument = await client.callTool({ name: 'get_document_excerpt', arguments: { sha256: '0'.repeat(64) } });
    assert.equal(missingDocument.isError, undefined);
    assert.equal(JSON.parse(missingDocument.content[0].text).state, 'not_found');
    const docket = await client.callTool({ name: 'get_placement_docket', arguments: { accountId: 'unconfigured@example.edu', freshness: 'cache' } });
    assert.equal(docket.isError, undefined);
    assert.equal(JSON.parse(docket.content[0].text).total, 0);
    const sync = await client.callTool({ name: 'sync_gmail', arguments: { accountId: 'unconfigured@example.edu', freshness: 'cache' } });
    assert.equal(sync.isError, true);
    assert.match(sync.content[0].text, /not configured/);
    const history = await client.callTool({ name: 'analyze_shortlist_email', arguments: { accountId: 'unconfigured@example.edu', jobId: 'ffffffff-ffff-4fff-8fff-ffffffffffff', mode: 'history' } });
    assert.equal(history.isError, undefined);
    assert.equal(JSON.parse(history.content[0].text).total, 0);
  } finally { await client.close(); }
});

test('HTTP transport requires a bearer token and serves the same tools', async t => {
  const { dir, env } = freshEnv(t);
  const token = 'a'.repeat(64);
  const child = spawn(process.execPath, [serverPath, '--http'], { cwd: dir, env: { ...env, MCP_AUTH_TOKEN: token, MCP_PORT: '0', RECRUITSAGE_ENABLE_AUTOPILOT: '1' }, stdio: ['ignore', 'ignore', 'pipe'] });
  t.after(() => child.kill());
  const url = await new Promise((resolve, reject) => {
    let log = '';
    child.stderr.on('data', chunk => { log += chunk; const m = log.match(/listening on (http:\S+)/); if (m) resolve(new URL(m[1])); });
    child.on('exit', code => reject(new Error(`server exited ${code}: ${log}`)));
  });
  const denied = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: '{}' });
  assert.equal(denied.status, 401);
  const client = new Client({ name: 'recruitsage-http-test', version: '0.1.0' });
  await client.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers: { authorization: `Bearer ${token}` } } }));
  try {
    const httpTools = (await client.listTools()).tools;
    assert.equal(httpTools.length, 37, 'autopilot registers when opted in');
    assert.equal(httpTools.find(tool => tool.name === 'run_application_autopilot').annotations.destructiveHint, true);
    const result = await client.callTool({ name: 'list_jobs', arguments: { limit: 1 } });
    assert.equal(JSON.parse(result.content[0].text).source, 'local SQLite cache');
  } finally { await client.close(); }
});

test('HTTP mode refuses to start without a strong token', async t => {
  const { dir, env } = freshEnv(t);
  delete env.MCP_AUTH_TOKEN;
  const code = await new Promise(resolve => spawn(process.execPath, [serverPath, '--http'], { cwd: dir, env, stdio: 'ignore' }).on('exit', resolve));
  assert.equal(code, 1);
});
