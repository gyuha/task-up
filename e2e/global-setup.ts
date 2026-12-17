/** 첫 가입자는 관리자다. 다른 테스트는 가입 즉시 쓰므로 가입 승인은 꺼 둔다(승인 흐름은 approval.spec.ts가 켜서 확인한다). */
export default async function setup() {
  const api = 'http://127.0.0.1:4311/api';
  const register = await fetch(`${api}/auth/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@e2e.dev', password: 'password1', name: 'Admin' }),
  });
  if (!register.ok) throw new Error(`admin sign-up failed: ${register.status}`);
  const cookie = register.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  const res = await fetch(`${api}/settings`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json', cookie },
    body: JSON.stringify({ requireApproval: false }),
  });
  if (!res.ok) throw new Error(`settings failed: ${res.status}`);
}
