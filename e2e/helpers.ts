import { expect, type Browser, type Page } from '@playwright/test';

export type Seed = { title: string; status?: string; [field: string]: unknown };

/** 새 사용자와 새 Space를 만들고 태스크를 넣은 뒤 해당 뷰를 연다. */
export async function openList(page: Page, view: string, tasks: Seed[] = []) {
  const run = Math.random().toString(36).slice(2, 8);
  const post = async (path: string, data: object) => {
    const res = await page.request.post(`/api/${path}`, { data });
    expect(res.status(), `${path}: ${await res.text()}`).toBe(201);
    return res.json();
  };
  const me = await post('auth/register', { email: `${run}@e2e.dev`, password: 'password1', name: `Tester ${run}` });
  const { id } = await post('spaces', { name: `Space ${run}` });
  const space = (await (await page.request.get('/api/spaces')).json()).find((s: any) => s.id === id);
  const listId: number = space.lists[0].id;
  const created: any[] = [];
  for (const { status = '할일', ...task } of tasks) {
    created.push(await post(`lists/${listId}/tasks`, { ...task, statusId: space.statuses.find((s: any) => s.name === status).id }));
  }
  await page.goto(`/l/${space.lists[0].code}/${view}`);
  await expect(page.getByRole('navigation', { name: 'Views' })).toBeVisible();
  const saved = async (title: string) => (await (await page.request.get(`/api/lists/${listId}/tasks`)).json()).find((t: any) => t.title === title);
  return { me, space, listId, created, saved, post };
}

export const day = (offset: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** 다른 사용자로 가입해 같은 주소를 연 두 번째 브라우저 */
export async function join(browser: Browser, page: Page, name: string) {
  const context = await browser.newContext({ baseURL: new URL(page.url()).origin, viewport: { width: 1440, height: 900 }, locale: 'en-US' });
  const other = await context.newPage();
  const email = `${Math.random().toString(36).slice(2)}@e2e.dev`;
  const joined = await other.request.post('/api/auth/register', { data: { email, password: 'password1', name } });
  expect(joined.status()).toBe(201);
  // Space는 멤버만 보므로, 먼저 열어 둔 사용자가 관리하는 Space의 편집자로 넣어 준다.
  const { id } = await joined.json();
  for (const space of await (await page.request.get('/api/spaces')).json()) {
    if (space.myRole === 'admin') expect((await page.request.put(`/api/spaces/${space.id}/members/${id}`, { data: { role: 'editor' } })).status()).toBe(204);
  }
  await other.goto(page.url());
  await expect(other.getByRole('navigation', { name: 'Views' })).toBeVisible();
  return other;
}
