#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CONFIG_DIR = path.join(os.homedir(), '.config', 'task-up');
const CONFIG_FILE = path.join(CONFIG_DIR, 'config.json');

function loadConfig() {
  let fileCfg = {};
  if (fs.existsSync(CONFIG_FILE)) {
    try { fileCfg = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')); } catch { /* ignore */ }
  }
  const url = (process.env.TASKUP_URL || fileCfg.url || '').replace(/\/+$/, '');
  const key = process.env.TASKUP_API_KEY || fileCfg.key || '';
  return { url, key };
}

function saveConfig(url, key) {
  fs.mkdirSync(CONFIG_DIR, { recursive: true, mode: 0o700 });
  fs.writeFileSync(CONFIG_FILE, JSON.stringify({ url: url.replace(/\/+$/, ''), key }, null, 2) + '\n', { mode: 0o600 });
}

function flag(args, name) {
  const i = args.indexOf(name);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : undefined;
}

async function req(method, apiPath, body) {
  const { url, key } = loadConfig();
  if (!url || !key) {
    console.error('Missing configuration. Run: node scripts/taskup.mjs configure --url <url> --key <tup_...>');
    process.exit(1);
  }
  const res = await fetch(`${url}/api/${apiPath.replace(/^\/+/, '')}`, {
    method,
    headers: {
      Authorization: `Bearer ${key}`,
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) {
    console.error(`HTTP ${res.status}: ${text}`);
    process.exit(1);
  }
  return text ? JSON.parse(text) : null;
}

const args = process.argv.slice(2);
const cmd = args[0];

if (!cmd || cmd === '--help' || cmd === '-h') {
  console.log(`Usage:
  taskup configure --url <url> --key <tup_...>
  taskup whoami
  taskup spaces
  taskup tasks <listId>
  taskup create-task <listId> --title "<title>" [--desc "<description>"]
  taskup docs get
  taskup docs set <file.json>`);
  process.exit(0);
}

if (cmd === 'configure') {
  const url = flag(args, '--url');
  const key = flag(args, '--key');
  if (!url || !key) {
    console.error('Both --url and --key are required.');
    process.exit(1);
  }
  saveConfig(url, key);
  console.log(`Saved Task Up config to ${CONFIG_FILE}`);
} else if (cmd === 'whoami') {
  console.log(JSON.stringify(await req('GET', 'auth/me'), null, 2));
} else if (cmd === 'spaces') {
  console.log(JSON.stringify(await req('GET', 'spaces'), null, 2));
} else if (cmd === 'tasks') {
  const listId = args[1];
  if (!listId) { console.error('Usage: taskup tasks <listId>'); process.exit(1); }
  console.log(JSON.stringify(await req('GET', `lists/${listId}/tasks`), null, 2));
} else if (cmd === 'create-task') {
  const listId = args[1];
  const title = flag(args, '--title');
  const description = flag(args, '--desc');
  if (!listId || !title) { console.error('Usage: taskup create-task <listId> --title "<title>"'); process.exit(1); }
  console.log(JSON.stringify(await req('POST', `lists/${listId}/tasks`, { title, ...(description ? { description } : {}) }), null, 2));
} else if (cmd === 'docs' && args[1] === 'get') {
  console.log(JSON.stringify(await req('GET', 'docs/document'), null, 2));
} else if (cmd === 'docs' && args[1] === 'set') {
  const file = args[2];
  if (!file) { console.error('Usage: taskup docs set <file.json>'); process.exit(1); }
  const content = fs.readFileSync(file, 'utf8');
  console.log(JSON.stringify(await req('PUT', 'docs/document', { content }), null, 2));
} else {
  console.error(`Unknown command: ${cmd}`);
  process.exit(1);
}
