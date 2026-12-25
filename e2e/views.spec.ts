import { expect, test } from '@playwright/test';
import { day, openList } from './helpers';

test('Table에서 셀을 편집한다', async ({ page }) => {
  const { saved } = await openList(page, 'table', [{ title: '표 작업' }]);
  const row = page.locator('[data-task="표 작업"]');
  await row.getByLabel('Set priority').click();
  await page.getByRole('button', { name: 'High' }).click();
  await row.getByLabel('Change status').click();
  await page.getByRole('button', { name: '완료' }).click();
  await expect(row).toContainText('High');
  await expect.poll(async () => (await saved('표 작업')).priority).toBe(2);
  await page.waitForLoadState('networkidle');
  await page.reload();
  await expect(row).toContainText('완료');
});

test('Calendar에서 미예약 작업을 날짜로 끌고, 다시 옮긴다', async ({ page }) => {
  const month = day(0).slice(0, 8);
  const { saved } = await openList(page, 'calendar', [{ title: '미예약' }, { title: '기간', startDate: `${month}10`, dueDate: `${month}11` }]);
  await page.getByRole('button', { name: /1 Unscheduled/ }).click();
  await page.locator('.calendar-panel [data-task="미예약"]').dragTo(page.locator(`[data-day="${month}15"]`));
  await expect.poll(async () => (await saved('미예약')).dueDate).toBe(`${month}15`);
  await expect(page.getByRole('button', { name: /0 Unscheduled/ })).toBeVisible();
  // 기간 작업은 잡은 날짜를 기준으로 전체가 이동한다.
  await page.locator(`[data-day="${month}11"] [data-task="기간"]`).dragTo(page.locator(`[data-day="${month}18"]`));
  await expect.poll(async () => { const t = await saved('기간'); return [t.startDate, t.dueDate]; }).toEqual([`${month}17`, `${month}18`]);
});

test('Gantt에서 일정을 잡고, 옮기고, 늘린다', async ({ page }) => {
  const { saved } = await openList(page, 'gantt', [{ title: '간트' }]);
  const dates = async () => { const t = await saved('간트'); return [t.startDate, t.dueDate]; };
  const todayCell = (await page.locator(`.axis-days [data-day="${day(0)}"]`).boundingBox())!;
  const lane = (await page.locator('.gantt-lane').boundingBox())!;
  await page.mouse.click(todayCell.x + 20, lane.y + 18);
  await expect.poll(dates).toEqual([day(0), day(0)]);

  const bar = page.locator('.bar');
  const drag = async (fromRight: number, dx: number) => {
    const b = (await bar.boundingBox())!;
    const x = fromRight ? b.x + b.width - fromRight : b.x + 30;
    await page.mouse.move(x, b.y + 10);
    await page.mouse.down();
    await page.mouse.move(x + dx, b.y + 10, { steps: 5 });
    await page.mouse.up();
  };
  await drag(0, 180);
  await expect.poll(dates).toEqual([day(2), day(2)]);
  await drag(3, 90);
  await expect.poll(dates).toEqual([day(2), day(3)]);
  await page.waitForLoadState('networkidle');
  await page.reload();
  await expect(bar).toHaveAttribute('aria-label', `간트, ${day(2)} to ${day(3)}`);
  await bar.click();
  await expect(page.locator('.task-modal')).toBeVisible();
});

test('Timeline 백로그에서 끌어 일정을 잡는다', async ({ page }) => {
  const { saved } = await openList(page, 'timeline', [{ title: '대기 작업' }, { title: '겹침', startDate: day(0), dueDate: day(2) }]);
  const cell = (await page.locator(`.timeline-head [data-day="${day(1)}"]`).boundingBox())!;
  const lanes = page.getByTestId('timeline-lanes');
  const box = (await lanes.boundingBox())!;
  await page.locator('.backlog [data-task="대기 작업"]').dragTo(lanes, { targetPosition: { x: cell.x + 25 - box.x, y: 120 } });
  await expect.poll(async () => (await saved('대기 작업')).dueDate).toBe(day(1));
  await expect(page.locator('.backlog-items button')).toHaveCount(0);
  await expect(page.locator('.timeline-month b', { hasText: new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(new Date()) })).toBeInViewport();
  // 겹치는 막대는 서로 다른 줄에 놓인다.
  const tops = await page.locator('.bar').evaluateAll((bars) => bars.map((b) => (b as HTMLElement).style.top));
  expect(new Set(tops).size).toBe(2);
});

test('Board: 빈 곳을 끌면 보드가 옆으로 움직인다', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 900 }); // 열이 4개뿐이라 좁은 화면에서만 옆으로 넘친다.
  await openList(page, 'board', [{ title: '카드' }]);
  const board = page.locator('.board');
  expect(await board.evaluate((el) => el.scrollLeft)).toBe(0);
  const box = (await board.boundingBox())!;
  const y = box.y + box.height - 40;
  await page.mouse.move(box.x + 400, y);
  await page.mouse.down();
  await page.mouse.move(box.x + 100, y, { steps: 5 });
  await page.mouse.up();
  expect(await board.evaluate((el) => el.scrollLeft)).toBeGreaterThan(200);
  // 카드는 여전히 끌어 옮길 수 있다.
  await page.locator('[data-task="카드"]').dragTo(page.getByRole('region', { name: '진행중' }).locator('.cards'));
  await expect(page.getByRole('region', { name: '진행중' }).locator('.card')).toHaveText(/카드/);
});

test('Board: 그룹 메뉴로 접고, 이름을 바꾸고, 모두 선택하고, 보관한다', async ({ page }) => {
  const { space, listId } = await openList(page, 'board', [{ title: '가', status: '할일' }, { title: '나', status: '할일' }, { title: '다', status: '진행중' }]);
  const column = (name: string) => page.getByRole('region', { name, exact: true });
  const menu = async (name: string, item: string) => {
    await page.getByRole('button', { name: `Group options: ${name}` }).click();
    await page.getByRole('dialog').getByRole('button', { name: item }).click();
  };

  await page.getByRole('button', { name: 'Collapse 할일' }).click();
  await expect(column('할일').locator('.card[data-id]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Expand 할일' })).toContainText('2');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Expand 할일' })).toBeVisible();
  await page.getByRole('button', { name: 'Expand 할일' }).click();
  await menu('할일', 'Collapse group');
  await page.getByRole('button', { name: 'Expand 할일' }).click();
  await expect(column('할일').locator('.card[data-id]')).toHaveCount(2);

  await column('할일').getByRole('button', { name: 'Add task to 할일' }).click();
  await page.getByPlaceholder(/task name/i).fill('새 카드');
  await page.keyboard.press('Enter');
  await expect(column('할일').locator('.card[data-id]')).toHaveCount(3);

  await menu('할일', 'Select all');
  await expect(page.getByRole('toolbar', { name: 'Bulk actions' })).toContainText('3 selected');
  await page.getByRole('button', { name: 'Group options: 할일' }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Select all', exact: true })).toHaveCount(0);
  await page.getByRole('dialog').getByRole('button', { name: 'Deselect all' }).click();
  await expect(page.getByRole('toolbar', { name: 'Bulk actions' })).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'Select 가' }).check();
  await page.getByRole('button', { name: 'Group options: 할일' }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Select all', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Clear selection' }).click();
  await expect(page.getByRole('toolbar', { name: 'Bulk actions' })).toHaveCount(0);

  await menu('할일', 'Archive all in this group');
  await expect(column('할일').locator('.card[data-id]')).toHaveCount(0);
  const tasks = await (await page.request.get(`/api/lists/${listId}/tasks`)).json();
  expect(tasks.filter((t: any) => t.archived).map((t: any) => t.title).sort()).toEqual(['가', '나', '새 카드']);
  expect(tasks.find((t: any) => t.title === '다').archived).toBe(false);

  await menu('진행중', 'Rename');
  await page.getByRole('dialog', { name: 'Rename status' }).getByLabel('Name').fill('작업중');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(column('작업중').locator('.card[data-id]')).toHaveText(/다/);
  const renamed = (await (await page.request.get('/api/spaces')).json()).find((s: any) => s.id === space.id);
  expect(renamed.statuses.map((s: any) => s.name)).toContain('작업중');

  await menu('작업중', 'Edit statuses');
  await expect(page.getByRole('dialog', { name: `Statuses in ${space.name}` })).toBeVisible();
});

test('Space를 누르면 하위 리스트의 태스크를 합쳐 모든 보기로 보여 준다', async ({ page }) => {
  const { space, post } = await openList(page, 'list', [{ title: '첫 리스트 작업' }]);
  const second = await post(`spaces/${space.id}/lists`, { name: '둘째' });
  await post(`lists/${second.id}/tasks`, { title: '둘째 리스트 작업' });
  await page.reload();
  await page.getByRole('link', { name: space.name }).click();
  await expect(page).toHaveURL(new RegExp(`/s/${space.id}/list`));
  // 하위 리스트의 태스크가 한 목록에 모이고, 리스트 열이 어느 리스트의 것인지 알려 준다.
  const first = page.locator('[data-task="첫 리스트 작업"]');
  const other = page.locator('[data-task="둘째 리스트 작업"]');
  await expect(first).toBeVisible();
  await expect(other).toContainText('둘째');
  // 리스트 화면과 같은 보기 탭이 모두 있다.
  for (const view of ['List', 'Board', 'Table', 'Calendar', 'Gantt', 'Timeline']) {
    await expect(page.getByRole('navigation', { name: 'Views' }).getByRole('link', { name: view })).toBeVisible();
  }
  await page.getByRole('navigation', { name: 'Views' }).getByRole('link', { name: 'Board' }).click();
  await expect(page).toHaveURL(new RegExp(`/s/${space.id}/board`));
  await expect(page.locator('.card[data-id]')).toHaveCount(2);
  await page.getByRole('navigation', { name: 'Views' }).getByRole('link', { name: 'Table' }).click();
  await expect(page.locator('[data-task="둘째 리스트 작업"]')).toBeVisible();
  // 합친 화면에서 만든 태스크는 고른 리스트에 들어간다.
  await page.getByRole('button', { name: 'Task', exact: true }).click();
  await page.getByRole('dialog').getByRole('combobox', { name: 'List', exact: true }).selectOption({ label: '둘째' });
  await page.getByLabel('Task name').fill('합친 화면에서 만듦');
  await page.getByRole('button', { name: 'Create Task' }).click();
  await expect.poll(async () => (await (await page.request.get(`/api/lists/${second.id}/tasks`)).json()).map((t: any) => t.title)).toContain('합친 화면에서 만듦');
});

test('이미지 카드가 많아도 보드 카드는 눌리지 않고 제목이 보인다', async ({ page }) => {
  const { created } = await openList(page, 'board', Array.from({ length: 6 }, (_, i) => ({ title: `이미지 카드 ${i}` })));
  const buffer = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  for (const t of created) await page.request.post(`/api/tasks/${t.id}/attachments`, { multipart: { file: { name: 'a.png', mimeType: 'image/png', buffer } } });
  await page.reload();
  await expect(page.locator('.card img')).toHaveCount(6);
  const clipped = await page.locator('.card').evaluateAll((cards) => cards.filter((c) => c.scrollHeight > c.clientHeight).length);
  expect(clipped).toBe(0);
});

test('Timeline을 기간별로 보고, 고른 기간은 새로고침해도 남는다', async ({ page }) => {
  const title = '좁은 막대에서도 읽히는 제목';
  const { saved } = await openList(page, 'timeline', [
    { title, startDate: day(0), dueDate: day(0) }, { title: '바로 다음 일정', startDate: day(1), dueDate: day(1) },
  ]);
  const today = page.locator(`.timeline-head [data-day="${day(0)}"]`);
  const button = page.getByRole('button', { name: 'Time frame' });
  for (const [name, width] of [['7 days', 164], ['14 days', 82], ['Days', 50], ['Weeks', 26], ['Months', 12]] as const) {
    await button.click();
    await page.getByRole('dialog').getByRole('button', { name, exact: true }).click();
    await expect(button).toHaveText(name);
    expect((await today.boundingBox())!.width).toBe(width);
    await expect(today.locator('.today')).toBeInViewport();
  }
  await expect(page.getByRole('button', { name: 'Zoom out' })).toBeDisabled();
  await page.reload();
  await expect(button).toHaveText('Months');

  // 막대 밖으로 나온 제목끼리 겹치지 않게 다른 줄에 놓고, 제목을 끌어도 옮겨진다.
  const label = page.locator('.bar', { hasText: title }).locator('span');
  const box = (await label.boundingBox())!;
  const next = (await page.locator('.bar', { hasText: '바로 다음 일정' }).boundingBox())!;
  expect(Math.abs(next.y - box.y)).toBeGreaterThan(20);
  await page.mouse.move(box.x + 60, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 60 + 12 * 5, box.y + box.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => (await saved(title)).startDate).toBe(day(5));

  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect(button).toHaveText('Weeks');
});

test('List: 하루 안에 상태가 바뀐 태스크에 표시한다', async ({ page }) => {
  const { created, space } = await openList(page, 'list', [{ title: '바뀐 작업' }, { title: '그대로인 작업' }]);
  const title = (name: string) => page.locator(`[data-task="${name}"]`).getByRole('link', { name });
  await expect(title('바뀐 작업')).toHaveCSS('font-weight', '500');
  await page.request.patch(`/api/tasks/${created[0].id}`, { data: { statusId: space.statuses.find((s: any) => s.name === '진행중').id } });
  await expect(title('바뀐 작업')).toHaveCSS('font-weight', '700');
  await expect(title('바뀐 작업')).toHaveCSS('color', 'rgb(90, 67, 214)');
  await expect(title('바뀐 작업')).toHaveAttribute('title', /^Status changed: 할일 → 진행중 · /);
  await expect(title('그대로인 작업')).toHaveCSS('font-weight', '500');
});
