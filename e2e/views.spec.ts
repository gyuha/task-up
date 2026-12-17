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
