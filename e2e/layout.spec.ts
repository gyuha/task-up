import { expect, test, type Locator, type Page } from '@playwright/test';
import { day, openList } from './helpers';

/** docs/clickup-measurements.md의 실측값과 ±2px로 비교한다. 실측 화면에는 왼쪽 레일(58px)이 있었지만 우리는 뺐으므로, 왼쪽 기준 x는 RAIL만큼 당겨 쓴다. */
const RAIL = 58;
type Box = { x?: number; y?: number; width?: number; height?: number };
async function near(locator: Locator, expected: Box, name: string) {
  const box = (await locator.first().boundingBox())!;
  for (const [key, value] of Object.entries(expected)) {
    const actual = box[key as keyof Box]!;
    expect.soft(Math.abs(actual - value), `${name}.${key}: 실측 ${value}, 구현 ${actual}`).toBeLessThanOrEqual(2);
  }
}

const open = (page: Page, view: string) =>
  openList(page, view, [{ title: '첫 작업', status: '진행중' }, { title: '둘째', status: '진행중' }, { title: '보류', status: '작업 보류' }]);

test('셸과 List', async ({ page }) => {
  await open(page, 'list');
  await near(page.locator('.sidebar'), { x: 65 - RAIL, y: 41, width: 256, height: 852 }, '사이드바');
  await near(page.locator('.main'), { x: 321 - RAIL, y: 41, width: 1170, height: 852 }, '본문');
  await near(page.locator('.tabs'), { y: 79, height: 35 }, '탭 줄');
  await near(page.locator('.new-task'), { x: 1346.5, y: 123, width: 78.5, height: 24 }, 'Task 버튼');
  await near(page.locator('.group-head'), { y: 191, height: 36 }, '그룹 줄');
  await near(page.locator('.group-head .status-pill'), { x: 381 - RAIL, y: 199, height: 20 }, '그룹 배지');
  await near(page.locator('.row'), { y: 227, height: 36 }, '첫 행');
  await near(page.locator('.row .title'), { x: 413 - RAIL }, '이름');
  const cells = page.locator('.row').first().locator('.cell');
  for (const [i, x] of [903, 1063, 1223].entries()) await near(cells.nth(i), { x, width: 160 }, `셀 ${i}`);
  await near(page.locator('.group-head').nth(1), { y: 347 }, '둘째 그룹');
});

test('Board', async ({ page }) => {
  await open(page, 'board');
  const column = page.locator('.column').nth(1);
  await near(column, { x: 609 - RAIL, y: 167, width: 264 }, '둘째 열');
  await near(column.locator('.card'), { x: 617 - RAIL, y: 208, width: 248, height: 72 }, '카드');
});

test('Table', async ({ page }) => {
  await open(page, 'table');
  await near(page.locator('.table-row'), { y: 187, height: 32 }, '첫 행');
  const cells = page.locator('.table-row').first().locator('.cell');
  for (const [i, x] of [576, 776, 976, 1176].entries()) await near(cells.nth(i), { x: x - RAIL, width: 200 }, `셀 ${i}`);
});

test('Calendar', async ({ page }) => {
  // 실측한 달(2026년 12월)은 5주이므로 같은 달로 고정한다.
  await page.clock.setFixedTime(new Date('2026-12-17T12:00:00'));
  await open(page, 'calendar');
  await near(page.locator('.day').nth(7), { x: 321 - RAIL, y: 327, width: 160, height: 141 }, '둘째 주');
});

test('Gantt와 Timeline', async ({ page }) => {
  const { listId } = await open(page, 'gantt');
  await near(page.locator('.gantt-left'), { x: 321 - RAIL, width: 515 }, '왼쪽 패널');
  await near(page.locator('.gantt-row').nth(1), { y: 256, height: 36 }, '첫 작업');
  await near(page.locator(`.axis-days [data-day="${day(0)}"]`), { x: 1051 - RAIL, y: 188, width: 90 }, 'Gantt 오늘');
  await page.goto(`/l/${listId}/timeline`);
  await near(page.locator(`.timeline-head [data-day="${day(0)}"]`), { x: 521 - RAIL, width: 50 }, 'Timeline 오늘');
  await near(page.locator('.backlog'), { x: 1113, y: 155, width: 320, height: 738 }, 'Backlog');
});

test('상세 모달', async ({ page }) => {
  await open(page, 'list');
  await page.getByText('첫 작업').click();
  await near(page.locator('.task-modal'), { x: 24, y: 24, width: 1392, height: 852 }, '모달');
  await near(page.locator('.feed'), { x: 996, y: 69, width: 420, height: 807 }, '댓글 패널');
  await near(page.locator('.detail-title'), { x: 82, y: 139, height: 43 }, '제목');
  // 원본의 AI 안내 상자(높이 40 + 간격 16)는 범위에서 제외했으므로 그만큼 위로 온다.
  await near(page.locator('.field'), { x: 88, y: 249 - 56, height: 32 }, '상태 줄');
});
