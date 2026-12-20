import 'reflect-metadata';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { parseArgs } from 'node:util';
import { DataSource } from 'typeorm';
import { hashPassword } from './auth.js';
import { createApp } from './app.js';
import { User } from './entities.js';
import { SpacesService } from './spaces.js';

const USAGE = `관리자 계정을 만들거나, 기존 사용자를 관리자로 승격합니다.

사용법: pnpm create-admin [--email <이메일>] [--name <이름>] [--password <비밀번호>] [--promote]

새 관리자 만들기
  pnpm create-admin --email admin@example.com --name 관리자
  빠진 값(이메일, 이름, 비밀번호)은 대화형으로 묻습니다. 비밀번호는 ADMIN_PASSWORD 환경변수로도 줄 수 있습니다.

기존 사용자를 관리자로 승격하기
  pnpm create-admin --email user@example.com --promote
  role을 admin으로, status를 active로 바꿉니다(비활성화·승인 대기 계정도 활성화됩니다).
  없는 이메일이면 새로 만들지 않고 오류로 끝납니다. 오타로 계정이 생기는 것을 막습니다.
  비밀번호는 --password를 줄 때만 바꿉니다.

--promote 없이 이미 있는 이메일을 주면 새로 만들지 않고 같은 방식으로 승격합니다.
task로 실행하려면: task create-admin -- --email user@example.com --promote`;

const { values } = parseArgs({ options: { email: { type: 'string' }, name: { type: 'string' }, password: { type: 'string' }, promote: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } });
if (values.help) {
  console.log(USAGE);
  process.exit(0);
}

let muted = false;
const output = new Writable({ write(chunk, encoding, done) { if (!muted) process.stdout.write(chunk, encoding); done(); } });
const rl = createInterface({ input: process.stdin, output, terminal: process.stdin.isTTY });
const ask = async (question: string) => (await rl.question(question)).trim();
/** 입력한 글자가 화면에 보이지 않게 비밀번호를 묻는다. */
const askSecret = async (question: string) => {
  process.stdout.write(question);
  muted = true;
  try { return await rl.question(''); } finally { muted = false; process.stdout.write('\n'); }
};
const fail = (message: string): never => {
  console.error(`오류: ${message}`);
  process.exit(1);
};

const email = (values.email ?? await ask('이메일: ')).toLowerCase();
if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail('이메일 형식이 올바르지 않습니다.');

const app = await createApp();
await app.init();
const users = app.get(DataSource).getRepository(User);
const existing = await users.findOneBy({ email });

if (values.promote && !existing) fail(`${email} 사용자가 없습니다. 새로 만들려면 --promote 없이 실행하세요.`);

let password = values.password ?? process.env.ADMIN_PASSWORD;
const name = existing ? '' : (values.name ?? await ask('이름: '));
if (!existing && !password) password = await askSecret('비밀번호(8자 이상): ');
if (password !== undefined && (password.length < 8 || password.length > 200)) fail('비밀번호는 8자 이상 200자 이하여야 합니다.');

if (existing) {
  await users.update(existing.id, { role: 'admin', status: 'active', ...(password && { passwordHash: await hashPassword(password) }) });
  console.log(`기존 사용자 ${email}을(를) 관리자로 지정했습니다.${password ? ' 비밀번호도 바꿨습니다.' : ''}`);
} else {
  if (!name.trim() || name.trim().length > 60) fail('이름은 1자 이상 60자 이하여야 합니다.');
  const created = await users.save({ email, name: name.trim(), color: '#3e63dd', passwordHash: await hashPassword(password!), role: 'admin', status: 'active' });
  await app.get(SpacesService).ensureDefault(created.id);
  console.log(`관리자 ${email}을(를) 만들었습니다.`);
}
rl.close();
await app.close();
