import { expect, test, type Page } from '@playwright/test';
import { join, openList } from './helpers';

const dialog = (page: Page, name: string) => page.getByRole('dialog', { name, exact: true });

test('한 사람의 생성, 변경, 이동, 댓글, 삭제가 다른 사람 화면에 바로 나타난다', async ({ page, browser }) => {
  const { created, space, listId } = await openList(page, 'board', [{ title: '공유 작업' }, { title: '지울 작업' }]);
  const other = await join(browser, page, 'Bo Ram');
  const column = (name: string) => other.getByRole('region', { name, exact: true });
  await expect(column('할일').getByText('공유 작업')).toBeVisible();

  await page.request.post(`/api/lists/${listId}/tasks`, { data: { title: '새로 온 작업', statusId: space.statuses[0].id } });
  await expect(column('아이디어').getByText('새로 온 작업')).toBeVisible();

  const target = page.getByRole('region', { name: '진행중', exact: true });
  await target.scrollIntoViewIfNeeded();
  await page.locator('[data-task="공유 작업"]').dragTo(target, { targetPosition: { x: 100, y: 40 } });
  await expect(column('진행중').getByText('공유 작업')).toBeVisible();
  await expect(column('할일').getByText('공유 작업')).toHaveCount(0);

  await other.getByText('공유 작업').click();
  await page.getByText('공유 작업').click();
  await page.getByLabel('Write a comment').fill('확인 부탁드려요');
  await expect(other.getByRole('status')).toHaveText(/Tester .* is writing a comment…/);
  await page.getByRole('button', { name: 'Send comment' }).click();
  await expect(dialog(other, '공유 작업').getByText('확인 부탁드려요')).toBeVisible();
  await expect(other.getByRole('status')).toHaveCount(0);

  await page.request.delete(`/api/tasks/${created[0].id}`);
  await expect(other.getByText('This task no longer exists.')).toBeVisible();
});

test('누가 보고 있는지 보여 주고, 나가면 지운다', async ({ page, browser }) => {
  await openList(page, 'list', [{ title: '함께 보는 작업' }]);
  const other = await join(browser, page, 'Bo Ram');
  const viewers = page.getByRole('group', { name: 'Also viewing: Bo Ram' });
  await expect(viewers).toHaveCount(1);
  await page.getByText('함께 보는 작업').click();
  await expect(dialog(page, '함께 보는 작업')).toBeVisible();
  await expect(viewers).toHaveCount(1);
  await other.getByText('함께 보는 작업').click();
  await expect(viewers).toHaveCount(2);
  await other.close();
  await expect(viewers).toHaveCount(0);
});

test('입력 중에 남이 바꿔도 글이 남고, 저장할 때 어느 쪽을 쓸지 고른다', async ({ page, browser }) => {
  const { saved } = await openList(page, 'list', [{ title: '충돌', description: '처음' }]);
  const other = await join(browser, page, 'Bo Ram');
  await page.getByText('충돌').click();
  await other.getByText('충돌').click();
  const mine = page.getByRole('textbox', { name: 'Description' });
  const edit = async (p: Page, text: string) => {
    await p.getByLabel('Description').click();
    await p.getByRole('textbox', { name: 'Description' }).fill(text);
  };

  await edit(page, '내가 쓰는 글');
  await expect(other.getByRole('status')).toHaveText(/is editing the description…/);
  await edit(other, '남이 먼저 저장');
  const reread = page.waitForResponse((r) => /\/api\/tasks\/\d+$/.test(r.url()) && r.request().method() === 'GET');
  await other.getByLabel('Task title').focus();
  await (await reread).finished();
  await expect(mine).toHaveValue('내가 쓰는 글');

  await page.getByLabel('Task title').focus();
  const choice = dialog(page, 'Someone else changed this description');
  await expect(choice.getByRole('region', { name: 'Their version' })).toContainText('남이 먼저 저장');
  await expect(choice.getByRole('region', { name: 'Your version' })).toContainText('내가 쓰는 글');
  await choice.getByRole('button', { name: 'Use mine' }).click();
  await expect(other.getByLabel('Description')).toHaveText('내가 쓰는 글');

  await page.getByLabel('Task title').fill('내 제목');
  await other.getByLabel('Task title').fill('남의 제목');
  await other.keyboard.press('Enter');
  await expect.poll(async () => Boolean(await saved('남의 제목'))).toBe(true);
  await page.keyboard.press('Enter');
  await dialog(page, 'Someone else changed this title').getByRole('button', { name: 'Keep theirs' }).click();
  await expect(page.getByLabel('Task title')).toHaveValue('남의 제목');
  expect(await saved('내 제목')).toBeUndefined();
});

test('같은 칸이 아니면 동시에 바꿔도 둘 다 남는다', async ({ page, browser }) => {
  const { saved, me } = await openList(page, 'list', [{ title: '동시 편집' }]);
  const other = await join(browser, page, 'Bo Ram');
  const row = (p: Page) => p.locator('[data-task="동시 편집"]');
  // 서로의 변경을 모르는 상태를 만들기 위해 두 화면의 요청을 잡아 두었다가 함께 보낸다.
  let release = () => {};
  const gate = new Promise<void>((resolve) => { release = resolve; });
  for (const p of [page, other]) await p.route('**/api/tasks/*', async (route) => { if (route.request().method() === 'PATCH') await gate; await route.continue(); });
  const assign = async (p: Page) => {
    await row(p).getByLabel('Set assignees').click();
    await p.getByRole('dialog').getByRole('button', { name: /Me$/ }).click();
    await p.keyboard.press('Escape');
  };
  await assign(page);
  await assign(other);
  await row(page).getByLabel('Set priority').click();
  await page.getByRole('button', { name: 'Urgent' }).click();
  release();
  await expect(row(page).locator('.avatar')).toHaveCount(2);
  await expect(row(other).locator('.avatar')).toHaveCount(2);
  await expect(row(other).getByLabel('Set priority')).toContainText('Urgent');
  expect((await saved('동시 편집')).assigneeIds).toContain(me.id);
});

test('연결이 끊겼다 돌아오면 놓친 변경을 다시 읽는다', async ({ page, browser }) => {
  const { post, listId } = await openList(page, 'list', [{ title: '처음 작업' }]);
  const other = await join(browser, page, 'Bo Ram');
  let blocked = true;
  await other.routeWebSocket('**/api/live', (ws) => { if (blocked) void ws.close(); else ws.connectToServer(); });
  await other.reload();
  await expect(other.getByText('Offline. Reconnecting…')).toBeVisible();
  await expect(other.getByText('처음 작업')).toBeVisible();
  await post(`lists/${listId}/tasks`, { title: '끊긴 사이 생긴 작업' });
  blocked = false;
  await expect(other.getByText('끊긴 사이 생긴 작업')).toBeVisible({ timeout: 20_000 });
  await expect(other.getByText('Offline. Reconnecting…')).toHaveCount(0);
});
