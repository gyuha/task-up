import { expect, test, type Page } from '@playwright/test';
import { day, join, openList } from './helpers';

const modal = (page: Page, name: string) => page.getByRole('dialog', { name, exact: true });
const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

test('다른 리스트의 태스크까지 종속으로 잇고, 끝나면 막힘이 풀린다', async ({ page }) => {
  const run = Date.now();
  const { space, post, listId } = await openList(page, 'list', [{ title: '배포' }]);
  const second = await post(`spaces/${space.id}/lists`, { name: 'QA' });
  await post(`lists/${second.id}/tasks`, { title: `점검 ${run}`, statusId: space.statuses[2].id });
  await page.getByText('배포').click();
  await page.getByRole('button', { name: 'Add waiting on task' }).click();
  await page.getByLabel('Find a task').fill(String(run));
  await page.getByRole('button', { name: `점검 ${run}` }).click();
  await expect(region(page, 'Waiting on')).toContainText(`점검 ${run}`);
  await expect(page.locator('.row').getByRole('img', { name: 'Blocked' })).toHaveCount(1);

  await region(page, 'Waiting on').getByText(`점검 ${run}`).click();
  await expect(page).toHaveURL(new RegExp(`/l/${second.code}/list\\?task=[a-z0-9]{5}$`));
  await expect(modal(page, `점검 ${run}`)).toBeVisible();
  await expect(region(page, 'Blocking')).toContainText('배포');
  // 반대 방향으로 이으면 순환이므로 거부하고 이유를 알린다.
  const openedId = (await (await page.request.get(`/api/tasks/${new URL(page.url()).searchParams.get('task')}`)).json()).id;
  const dep = await page.request.post(`/api/tasks/${openedId}/dependencies`, { data: { dependsOnId: (await (await page.request.get(`/api/lists/${listId}/tasks`)).json())[0].id } });
  expect(dep.status()).toBe(400);
  await modal(page, `점검 ${run}`).getByRole('button', { name: 'Change status' }).click();
  await page.getByRole('button', { name: '완료', exact: true }).click();
  await region(page, 'Blocking').getByText('배포').click();
  await expect(modal(page, '배포')).toBeVisible();
  await expect(page.getByRole('img', { name: 'Blocked' })).toHaveCount(0);
  await region(page, 'Waiting on').getByText(`점검 ${run}`).hover();
  await page.getByRole('button', { name: `Unlink 점검 ${run}` }).click();
  await expect(region(page, 'Waiting on').locator('.line')).toHaveCount(0);
});

test('Gantt가 종속을 선으로 잇고, 순서가 어긋나면 구분한다', async ({ page }) => {
  const { created } = await openList(page, 'gantt', [
    { title: '설계', startDate: day(0), dueDate: day(1) }, { title: '구현', startDate: day(3), dueDate: day(4) }, { title: '겹침', startDate: day(1), dueDate: day(2) },
  ]);
  for (const t of created.slice(1)) await page.request.post(`/api/tasks/${t.id}/dependencies`, { data: { dependsOnId: created[0].id } });
  await expect(page.locator('.dependency-lines > path')).toHaveCount(2);
  await expect(page.locator('.dependency-lines > path.late')).toHaveCount(1);
});

test('다른 Space로 옮기면 화면이 따라가고, 여러 개도 한꺼번에 옮긴다', async ({ page }) => {
  const { post } = await openList(page, 'list', [{ title: '옮길 일', status: '진행중' }, { title: '묶음 1' }, { title: '묶음 2' }]);
  const name = `Target ${Date.now()}`;
  await post('spaces', { name });
  await page.reload();
  const pick = (scope: Page | ReturnType<Page['getByRole']>) => scope.getByRole('button', { name: 'Move to list' }).click()
    .then(() => page.locator('.popover .menu', { hasText: name }).getByRole('button', { name: 'List' }).click());
  await page.getByText('옮길 일').click();
  await pick(modal(page, '옮길 일'));
  await expect(page.locator('.crumbs')).toContainText(name);
  await expect(modal(page, '옮길 일')).toContainText('You moved this task from List to List');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(region(page, '진행중').getByText('옮길 일')).toBeVisible();

  await page.goBack();
  await page.goto(page.url().replace(/\?.*/, ''));
  await page.getByRole('link', { name: /^List/ }).filter({ hasText: '2' }).last().click();
  await page.getByLabel('Select 묶음 1').check();
  await page.getByLabel('Select 묶음 2').check();
  await pick(page.getByRole('toolbar'));
  await expect(page.locator('.row')).toHaveCount(0);
  await page.locator('.sidebar').getByText(name).locator('xpath=../..').getByRole('link').click();
  await expect(page.locator('.row .title')).toHaveText(['옮길 일', '묶음 1', '묶음 2']);
});

test('글을 쓰는 동안 남이 옮겨도 글이 남고, 저장한 뒤 따라간다', async ({ page, browser }) => {
  const { created, space, post } = await openList(page, 'list', [{ title: '이사' }]);
  const target = await post(`spaces/${space.id}/lists`, { name: 'New home' });
  const other = await join(browser, page, 'Bo Ram');
  await page.getByText('이사').click();
  await page.getByLabel('Description').click();
  const editor = page.getByRole('textbox', { name: 'Description' });
  await editor.fill('옮겨져도 남을 글');
  await other.request.patch(`/api/tasks/${created[0].id}/list`, { data: { listId: target.id } });
  await expect(page.locator('.row')).toHaveCount(0);
  await expect(editor).toHaveText('옮겨져도 남을 글');
  await editor.blur();
  await expect(page.locator('.crumbs')).toContainText('New home');
  await expect(page.getByLabel('Description')).toHaveText('옮겨져도 남을 글');
});

test('보관하면 숨고, 토글로 찾아 복원한다', async ({ page, browser }) => {
  await openList(page, 'list', [{ title: '끝난 일' }, { title: '남은 일' }]);
  const other = await join(browser, page, 'Bo Ram');
  const titles = page.locator('.row .title');
  await page.getByText('끝난 일').click();
  await page.getByRole('button', { name: 'Archive task' }).click();
  await expect(modal(page, '끝난 일').getByText('Archived', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(titles).toHaveText(['남은 일']);
  await expect(other.locator('.row .title')).toHaveText(['남은 일']);
  await page.getByRole('button', { name: 'Show archived' }).click();
  await expect(titles).toHaveText(['끝난 일', '남은 일']);
  await page.getByLabel('Select 끝난 일').check();
  await page.getByRole('button', { name: 'Restore selected' }).click();
  await page.getByRole('button', { name: 'Show archived' }).click();
  await expect(titles).toHaveText(['끝난 일', '남은 일']);
});

test('내 댓글만 고치고, 고친 표시가 모두에게 보인다', async ({ page, browser }) => {
  const { created, post } = await openList(page, 'list', [{ title: '댓글 일' }]);
  await post(`tasks/${created[0].id}/comments`, { body: '오타가 잇다' });
  const other = await join(browser, page, 'Bo Ram');
  for (const p of [page, other]) await p.getByText('댓글 일').click();
  await other.getByText('오타가 잇다').hover();
  await expect(other.getByRole('button', { name: 'Edit comment' })).toHaveCount(0);
  await page.getByText('오타가 잇다').hover();
  await page.getByRole('button', { name: 'Edit comment' }).click();
  const box = page.getByRole('textbox', { name: 'Edit comment' });
  await box.fill('취소할 글');
  await page.keyboard.press('Escape');
  await expect(modal(page, '댓글 일').getByText('오타가 잇다')).toBeVisible();
  await page.getByText('오타가 잇다').hover();
  await page.getByRole('button', { name: 'Edit comment' }).click();
  await box.fill('오타가 있다');
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(modal(other, '댓글 일').locator('.comment')).toContainText('(edited)');
  await expect(modal(other, '댓글 일').locator('.comment')).toContainText('오타가 있다');
});
