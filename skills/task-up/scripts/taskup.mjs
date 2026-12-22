#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { docToText, mdToDoc } from './richtext.mjs';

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

/** 태스크 ID(POT-123), 숫자 id, 5~6자리 코드 어느 쪽으로든 태스크를 읽는다. 이후 호출은 숫자 id를 쓴다. */
const getTask = (key) => req('GET', `tasks/${encodeURIComponent(key)}`);

/** 태스크가 속한 Space(상태 목록 포함). */
async function spaceOf(task) {
  const spaces = await req('GET', 'spaces');
  const space = spaces.find((s) => s.lists.some((l) => l.id === task.listId));
  if (!space) { console.error('Space not found for this task'); process.exit(1); }
  return space;
}

const STATUS_COLORS = { '질문대기': '#e8a33d', '테스트': '#2f9e8f' };

const args = process.argv.slice(2);
const cmd = args[0];
/** 댓글·설명은 마크다운으로 쓰면 앱의 서식(제목·목록·굵게 등)으로 저장한다. --plain이면 쓴 그대로 저장한다. */
const rich = (markdown) => (args.includes('--plain') ? markdown : mdToDoc(markdown));

if (!cmd || cmd === '--help' || cmd === '-h') {
  console.log(`Usage:
  taskup configure --url <url> --key <tup_...>
  taskup whoami
  taskup spaces
  taskup tasks <listId>
  taskup create-task <listId> --title "<title>" [--desc "<description>"]
  taskup task <id|code>                      task detail with comments and activity
  taskup comment <id|code> --body "<markdown>" [--plain]   (markdown → rich text; --plain keeps raw text)
  taskup set-status <id|code> "<status name>" [--create] [--comment "<markdown>"]
                                             (moving to "테스트" requires --comment: what was done)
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
  console.log(JSON.stringify(await req('POST', `lists/${listId}/tasks`, { title, ...(description ? { description: rich(description) } : {}) }), null, 2));
} else if (cmd === 'task') {
  if (!args[1]) { console.error('Usage: taskup task <id|code>'); process.exit(1); }
  const task = await getTask(args[1]);
  const space = await spaceOf(task);
  // 댓글·설명은 앱에서 서식 문서(JSON)로 저장돼 있다. 읽기 쉽게 마크다운 글(bodyText, descriptionText)을 함께 준다.
  const withText = { ...task, descriptionText: docToText(task.description), comments: (task.comments ?? []).map((c) => ({ ...c, bodyText: docToText(c.body) })) };
  console.log(JSON.stringify({ ...withText, space: { id: space.id, name: space.name, statuses: space.statuses } }, null, 2));
} else if (cmd === 'comment') {
  const body = flag(args, '--body');
  if (!args[1] || !body) { console.error('Usage: taskup comment <id|code> --body "<text>"'); process.exit(1); }
  const task = await getTask(args[1]);
  console.log(JSON.stringify(await req('POST', `tasks/${task.id}/comments`, { body: rich(body) }), null, 2));
} else if (cmd === 'set-status') {
  const name = args[2];
  const comment = flag(args, '--comment');
  if (!args[1] || !name) { console.error('Usage: taskup set-status <id|code> "<status name>" [--create] [--comment "<text>"]'); process.exit(1); }
  // 구현이 끝나 "테스트"로 넘길 때는 처리한 내용을 댓글로 남겨야 한다. 댓글 없이 상태만 바꾸지 못하게 막는다.
  if (name === '테스트' && !comment) {
    console.error('Moving to "테스트" requires --comment "[결과] ..." written for planners/sales: what changed for users, how to check it, caveats (no code terms).');
    process.exit(1);
  }
  const task = await getTask(args[1]);
  const space = await spaceOf(task);
  let status = space.statuses.find((st) => st.name === name);
  if (!status && args.includes('--create')) {
    // 상태 생성은 Space 관리자만 가능하다. 권한이 없으면 HTTP 403으로 끝난다.
    status = await req('POST', `spaces/${space.id}/statuses`, { name, color: STATUS_COLORS[name] ?? '#838383', type: 'active' });
  }
  if (!status) {
    console.error(`Status "${name}" not found in space "${space.name}". Existing: ${space.statuses.map((st) => st.name).join(', ')}. Pass --create to add it (Space admin only).`);
    process.exit(1);
  }
  // 댓글을 먼저 단다. 댓글이 실패하면 상태는 바뀌지 않는다.
  if (comment) await req('POST', `tasks/${task.id}/comments`, { body: rich(comment) });
  await req('PATCH', `tasks/${task.id}`, { statusId: status.id });
  console.log(`Task ${task.key ?? task.id} → ${status.name}${comment ? ' (comment added)' : ''}`);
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
