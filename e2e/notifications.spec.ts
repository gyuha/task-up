import { expect, test, type Page } from '@playwright/test';
import { join, openList } from './helpers';

const bell = (page: Page) => page.getByRole('banner').getByRole('link', { name: /^Notifications/ });
const row = (page: Page, text: string) => page.locator('.notification').filter({ hasText: text });
const tab = (page: Page, name: string) => page.getByRole('group', { name: 'Notification state' }).getByRole('button', { name, exact: true });

test('남이 상태를 바꾸거나 댓글을 달면 바로 알리고, 읽음과 보관을 바꾼다', async ({ page, browser }) => {
  const { created, space } = await openList(page, 'list', [{ title: '알림 받을 작업' }, { title: '다른 작업' }]);
  const other = await join(browser, page, 'Bo Ram');
  const badge = bell(page).locator('.badge');
  await expect(badge).toHaveCount(0);

  // 새로고침 없이 숫자가 늘고, 바꾼 사람에게는 알리지 않는다.
  const doing = space.statuses.find((s: any) => s.name === '진행중').id;
  await other.request.patch(`/api/tasks/${created[0].id}`, { data: { statusId: doing } });
  await expect(badge).toHaveText('1');
  await other.request.post(`/api/tasks/${created[1].id}/comments`, { data: { body: '답변 드립니다' } });
  await expect(badge).toHaveText('2');
  await expect(bell(other).locator('.badge')).toHaveCount(0);

  await bell(page).click();
  await expect(bell(page)).toHaveClass(/on/);
  await expect(page.locator('.sidebar')).toHaveCount(0);
  // 프로필 바로 왼쪽에 있다.
  const [bellBox, account] = [(await bell(page).boundingBox())!, (await page.getByRole('button', { name: 'Account' }).boundingBox())!];
  expect(account.x - (bellBox.x + bellBox.width)).toBeGreaterThan(0);
  expect(account.x - (bellBox.x + bellBox.width)).toBeLessThan(24);
  await expect(row(page, '알림 받을 작업')).toContainText('Bo Ram changed status from 할일 to 진행중');
  await expect(row(page, '다른 작업')).toContainText('Bo Ram left a comment');
  await expect(row(page, '다른 작업')).toContainText('답변 드립니다');

  // 열면 태스크가 뜨고 읽음이 된다.
  await row(page, '알림 받을 작업').getByRole('link').click();
  await expect(page.getByRole('dialog', { name: '알림 받을 작업', exact: true })).toBeVisible();
  await expect(badge).toHaveText('1');
  await page.goBack();
  await expect(row(page, '알림 받을 작업')).toHaveCount(0);
  await tab(page, 'Read').click();
  await expect(row(page, '알림 받을 작업')).toBeVisible();
  await row(page, '알림 받을 작업').getByRole('button', { name: 'Mark as unread' }).click();
  await expect(badge).toHaveText('2');

  await tab(page, 'Unread').click();
  await row(page, '다른 작업').getByRole('button', { name: 'Mark as read' }).click();
  await expect(row(page, '다른 작업')).toHaveCount(0);
  await row(page, '알림 받을 작업').getByRole('button', { name: 'Archive' }).click();
  await expect(page.getByText('No unread notifications.')).toBeVisible();
  await expect(badge).toHaveCount(0);
  await tab(page, 'Archived').click();
  await expect(row(page, '알림 받을 작업')).toBeVisible();
  await row(page, '알림 받을 작업').getByRole('button', { name: 'Restore' }).click();
  await expect(page.getByText('No archived notifications.')).toBeVisible();
  await expect(badge).toHaveText('1');
});

test('모든 Space의 알림을 모아 보고, 고른 Space로 거른다', async ({ page, browser }) => {
  const { created, space, post } = await openList(page, 'list', [{ title: '첫 Space 작업' }]);
  const { id } = await post('spaces', { name: 'Second Space' });
  const second = (await (await page.request.get('/api/spaces')).json()).find((s: any) => s.id === id);
  const task = await post(`lists/${second.lists[0].id}/tasks`, { title: '둘째 Space 작업' });
  const other = await join(browser, page, 'Bo Ram');
  for (const taskId of [created[0].id, task.id]) await other.request.post(`/api/tasks/${taskId}/comments`, { data: { body: '봤어요' } });

  await bell(page).click();
  await expect(page.locator('.notification')).toHaveCount(2);
  const filter = async (name: string) => {
    await page.getByRole('button', { name: 'Filter by Space' }).click();
    await page.locator('.menu-item').filter({ hasText: name }).click();
  };
  await filter('Second Space');
  await expect(page.locator('.notification')).toHaveCount(1);
  await expect(row(page, '둘째 Space 작업')).toBeVisible();
  // 거르는 중에도 숫자는 전체를 센다.
  await expect(bell(page).locator('.badge')).toHaveText('2');
  await filter(space.name);
  await expect(row(page, '첫 Space 작업')).toBeVisible();
  await expect(page.locator('.notification')).toHaveCount(1);
  await filter('All Spaces');
  await expect(page.locator('.notification')).toHaveCount(2);
});

test('보고 있는 목록을 모두 읽음으로 바꾸고 모두 보관한다', async ({ page, browser }) => {
  const { created, post } = await openList(page, 'list', [{ title: '첫 작업' }]);
  const { id } = await post('spaces', { name: 'Second Space' });
  const second = (await (await page.request.get('/api/spaces')).json()).find((s: any) => s.id === id);
  const task = await post(`lists/${second.lists[0].id}/tasks`, { title: '둘째 작업' });
  const other = await join(browser, page, 'Bo Ram');
  for (const taskId of [created[0].id, created[0].id, task.id]) await other.request.post(`/api/tasks/${taskId}/comments`, { data: { body: '봤어요' } });
  const rows = page.locator('.notification');
  const readAll = page.getByRole('button', { name: 'Mark all as read' });
  const archiveAll = page.getByRole('button', { name: 'Archive all' });

  await bell(page).click();
  await expect(rows).toHaveCount(3);
  // 거른 Space의 알림만 바뀐다.
  await page.getByRole('button', { name: 'Filter by Space' }).click();
  await page.locator('.menu-item').filter({ hasText: 'Second Space' }).click();
  await expect(rows).toHaveCount(1);
  await readAll.click();
  await expect(rows).toHaveCount(0);
  await expect(readAll).toBeDisabled();
  await expect(archiveAll).toBeDisabled();
  await expect(bell(page).locator('.badge')).toHaveText('2');
  await page.getByRole('button', { name: 'Filter by Space' }).click();
  await page.locator('.menu-item').filter({ hasText: 'All Spaces' }).click();
  await expect(rows).toHaveCount(2);
  await archiveAll.click();
  await expect(bell(page).locator('.badge')).toHaveCount(0);

  await tab(page, 'Read').click();
  await expect(rows).toHaveCount(1);
  await expect(readAll).toHaveCount(0);
  await archiveAll.click();
  await expect(rows).toHaveCount(0);
  await tab(page, 'Archived').click();
  await expect(rows).toHaveCount(3);
  await expect(archiveAll).toHaveCount(0);
});
