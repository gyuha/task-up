import { execFileSync } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import { day, join, openList } from './helpers';

const group = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const titles = (page: Page) => page.locator('.row .title');
const pick = async (page: Page, menu: string, item: string) => {
  await page.getByRole('button', { name: menu, exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: item, exact: true }).click();
};

test('그룹 기준과 정렬을 바꾸고 새로고침해도 유지한다', async ({ page }) => {
  const { me, created, saved } = await openList(page, 'list', [
    { title: '나', priority: 2, dueDate: day(3) }, { title: '가', priority: 1, dueDate: day(-1) }, { title: '다' },
  ]);
  await page.request.patch(`/api/tasks/${created[2].id}`, { data: { assigneeIds: [me.id] } });
  await pick(page, 'Sort by', 'Name');
  await expect(titles(page)).toHaveText(['가', '나', '다']);
  await pick(page, 'Group by', 'Assignee');
  await expect(group(page, me.name).locator('.title')).toHaveText(['다']);
  await expect(group(page, 'Unassigned').locator('.title')).toHaveText(['가', '나']);
  await pick(page, 'Group by', 'Due date');
  await expect(group(page, 'Overdue').locator('.title')).toHaveText(['가']);
  await expect(group(page, 'No due date').locator('.title')).toHaveText(['다']);
  await pick(page, 'Group by', 'Priority');
  await page.reload();
  await expect(group(page, 'Urgent').locator('.title')).toHaveText(['가']);
  await expect(page.getByRole('button', { name: 'Sort by' })).toContainText('Name');

  await page.locator('[data-task="다"]').dragTo(group(page, 'High').locator('.group-head'));
  await expect(group(page, 'High').locator('.title')).toHaveText(['나', '다']);
  await group(page, 'Urgent').getByRole('button', { name: 'Add Task' }).click();
  await page.getByLabel('Task name').fill('급한 일');
  await page.keyboard.press('Enter');
  await expect(group(page, 'Urgent').locator('.title')).toHaveText(['가', '급한 일']);
  expect((await saved('다')).priority).toBe(2);
});

test('열을 더하고 빼며 그 열에서 편집한다', async ({ page }) => {
  const { saved } = await openList(page, 'list', [{ title: '열 시험' }]);
  await page.getByRole('button', { name: 'Add column' }).click();
  for (const name of ['Start date', 'Tags', 'Priority', 'Date created']) await page.getByRole('dialog').getByRole('button', { name, exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.list-head > span')).toHaveText(['Name', 'Assignee', 'Due date', 'Start date', 'Tags', 'Date created']);
  const start = page.locator('.row').getByLabel('Set dates').nth(1);
  await start.click();
  await page.getByRole('dialog').getByRole('button', { name: day(0), exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(start).toHaveText('Today');
  await expect.poll(async () => (await saved('열 시험')).startDate).toBe(day(0));
  const [head, cell] = [await page.locator('.list-head > span').nth(3).boundingBox(), await start.boundingBox()];
  expect(Math.abs(head!.x - cell!.x)).toBeLessThanOrEqual(1);
});

test('조건을 AND와 OR로 조합해 거른다', async ({ page }) => {
  await openList(page, 'list', [{ title: '급함', priority: 1 }, { title: '급하고 늦음', priority: 1, dueDate: day(-2) }, { title: '늦음', dueDate: day(-2) }, { title: '평범' }]);
  await page.getByRole('button', { name: 'Filters' }).click();
  await page.getByRole('button', { name: 'Add filter' }).click();
  await expect(titles(page)).toHaveCount(4);
  const rule = (n: number) => page.getByRole('region', { name: `Filter ${n}` });
  await rule(1).getByLabel('Field', { exact: true }).selectOption('Priority');
  await rule(1).getByRole('button', { name: 'Urgent' }).click();
  await page.getByRole('button', { name: 'Add filter' }).click();
  await rule(2).getByLabel('Field', { exact: true }).selectOption('Due date');
  await rule(2).getByRole('button', { name: 'Overdue' }).click();
  await expect(titles(page)).toHaveText(['급하고 늦음']);
  await rule(2).getByLabel('Match').selectOption('Or');
  await expect(titles(page)).toHaveText(['급함', '급하고 늦음', '늦음']);
  await rule(1).getByLabel('Operator').selectOption('is not');
  await rule(2).getByLabel('Match').selectOption('And');
  await rule(2).getByLabel('Operator').selectOption('is not set');
  await expect(titles(page)).toHaveText(['평범']);
  await page.getByRole('button', { name: 'Clear all' }).click();
  await expect(titles(page)).toHaveCount(4);
});

test('여러 태스크를 골라 한꺼번에 바꾸고 지운다', async ({ page }) => {
  const { me, created, saved, post } = await openList(page, 'list', [{ title: '하나' }, { title: '둘' }, { title: '셋' }]);
  const other = await post('auth/register', { email: `bulk${Date.now()}@e2e.dev`, password: 'password1', name: 'Other Person' });
  // 가입하면 그 사용자로 로그인되므로, 원래 사용자로 다시 로그인한다.
  await page.request.post('/api/auth/login', { data: { email: me.email, password: 'password1' } });
  await page.request.patch(`/api/tasks/${created[1].id}`, { data: { assigneeIds: [other.id] } });
  await page.reload();
  for (const name of ['하나', '둘']) await page.getByLabel(`Select ${name}`).check();
  const bar = page.getByRole('toolbar', { name: 'Bulk actions' });
  await expect(bar).toContainText('2 selected');
  await bar.getByRole('button', { name: 'Set priority' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'High' }).click();
  await bar.getByRole('button', { name: 'Set assignees' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /Me$/ }).click();
  await page.keyboard.press('Escape');
  await bar.getByRole('button', { name: 'Change status' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '진행중' }).click();
  await expect(group(page, '진행중').locator('.title')).toHaveText(['하나', '둘']);
  await expect.poll(async () => [await saved('하나'), await saved('둘'), await saved('셋')].map((t) => [t.priority, t.assigneeIds.toSorted()]))
    .toEqual([[2, [me.id]], [2, [me.id, other.id].toSorted()], [null, []]]);
  page.on('dialog', (d) => d.accept());
  await bar.getByRole('button', { name: 'Delete selected' }).click();
  await expect(titles(page)).toHaveText(['셋']);
  await expect(bar).toHaveCount(0);
});

test('상태를 추가, 변경, 정렬하고 태스크를 옮기며 지운다', async ({ page }) => {
  const { space, saved } = await openList(page, 'board', [{ title: '옮겨질 작업', status: '진행중' }]);
  await page.getByRole('button', { name: 'Edit statuses' }).click();
  const editor = page.getByRole('dialog', { name: `Statuses in ${space.name}` });
  await editor.getByLabel('Add Active status').fill('검토');
  await page.keyboard.press('Enter');
  await editor.getByLabel('Name of 검토').fill('리뷰');
  await page.keyboard.press('Enter');
  await editor.getByRole('button', { name: 'Move 리뷰 up' }).click();
  const heads = page.locator('.column header .status-pill');
  await expect(heads).toHaveText(['할일', '리뷰', '진행중', '완료', '종료']);
  await expect(editor.getByRole('button', { name: 'Delete 종료' })).toBeDisabled();
  await editor.getByRole('button', { name: 'Delete 진행중' }).click();
  await page.getByLabel('Move tasks to').selectOption('리뷰');
  await page.getByRole('button', { name: 'Delete status' }).click();
  await expect(heads).toHaveText(['할일', '리뷰', '완료', '종료']);
  await editor.getByRole('button', { name: 'Done' }).click();
  await expect(group(page, '리뷰').getByText('옮겨질 작업')).toBeVisible();
  expect(await saved('옮겨질 작업')).toBeTruthy();
});

test('Calendar를 주 단위로, Gantt를 월 단위로 본다', async ({ page }) => {
  const { listId } = await openList(page, 'calendar', [{ title: '오늘 일', dueDate: day(0) }]);
  await page.getByRole('button', { name: 'Week', exact: true }).click();
  await expect(page.locator('.day')).toHaveCount(7);
  await expect(page.locator(`[data-day="${day(0)}"]`).getByText('오늘 일')).toBeVisible();
  await page.getByRole('button', { name: 'Next week' }).click();
  await expect(page.locator(`[data-day="${day(7)}"]`)).toBeVisible();
  await expect(page.getByText('오늘 일')).toHaveCount(0);

  await page.goto(`/l/${listId}/gantt`);
  const today = page.locator(`.axis-days [data-day="${day(0)}"]`);
  await page.getByRole('group', { name: 'Time scale' }).getByRole('button', { name: 'Month' }).click();
  expect((await today.boundingBox())!.width).toBe(10);
  await expect(today).toBeInViewport();
  await page.getByRole('group', { name: 'Time scale' }).getByRole('button', { name: 'Week' }).click();
  expect((await today.boundingBox())!.width).toBe(30);
});

test('보기 전용 멤버는 만들기·설정 버튼이 없고, 관리자는 설정에서 멤버 역할을 바꾼다', async ({ page, browser }) => {
  const { space, me } = await openList(page, 'list', [{ title: '읽기 작업' }]);
  const other = await join(browser, page, 'Viewer Person');
  const otherId = (await (await other.request.get('/api/auth/me')).json()).id;
  expect((await page.request.put(`/api/spaces/${space.id}/members/${otherId}`, { data: { role: 'viewer' } })).status()).toBe(204);
  await other.reload();
  await expect(other.locator('[data-task="읽기 작업"]')).toBeVisible();
  await expect(other.locator('.role-badge')).toHaveText('Viewer');
  await expect(other.getByRole('button', { name: 'Task', exact: true })).toHaveCount(0);
  await expect(other.getByRole('button', { name: 'Edit statuses' })).toHaveCount(0);
  // 관리자는 설정의 Spaces에서 역할을 바꾼다.
  await page.goto('/settings/spaces');
  await page.getByRole('region', { name: space.name }).getByRole('button', { name: `Settings of ${space.name}` }).click();
  const card = page.getByRole('dialog', { name: `Settings of ${space.name}` });
  await card.getByRole('tab', { name: 'Members' }).click();
  await expect(card.getByLabel(`Role of ${me.name}`)).toHaveValue('admin');
  await card.getByLabel('Role of Viewer Person').selectOption('editor');
  await expect.poll(async () => (await (await page.request.get('/api/spaces')).json()).find((s: any) => s.id === space.id).members.find((m: any) => m.userId === otherId).role).toBe('editor');
  await other.context().close();
});

test('태스크 상세에서 ID(주소 코드)를 클립보드에 복사한다', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const { created } = await openList(page, 'list', [{ title: 'ID 복사 작업' }]);
  await page.getByText('ID 복사 작업').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Copy ID' }).click();
  await expect(page.getByText(`Copied ID: ${created[0].code}`)).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(created[0].code);
});

test('태스크 상세에서 태스크 링크를 클립보드에 복사한다', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const { created } = await openList(page, 'board', [{ title: '링크 복사 작업' }]);
  await page.getByText('링크 복사 작업').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Copy link' }).click();
  await expect(page.getByText('Copied task link')).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toBe(`${new URL(page.url()).origin}${new URL(page.url()).pathname}?task=${created[0].code}`);
  // 복사한 링크를 새로 열면 같은 태스크 상세가 열린다.
  await page.goto(link);
  await expect(page.getByRole('dialog', { name: '링크 복사 작업' })).toBeVisible();
});

test('댓글 칸의 너비를 끌어 바꾸고, 다른 태스크를 열어도 그 너비를 쓴다', async ({ page }) => {
  await openList(page, 'list', [{ title: '너비 하나' }, { title: '너비 둘' }]);
  const feed = page.getByRole('complementary', { name: 'Comments' });
  await page.getByText('너비 하나').click();
  const before = (await feed.boundingBox())!;
  expect(Math.round(before.width)).toBe(315);
  const handle = (await page.getByRole('separator', { name: 'Resize comments' }).boundingBox())!;
  const [x, y] = [handle.x + handle.width / 2, handle.y + 200];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 120, y, { steps: 6 });
  await page.mouse.up();
  expect(Math.round((await feed.boundingBox())!.width)).toBe(435);
  // 너무 좁게 끌어도 최소 너비를 지킨다.
  const again = (await page.getByRole('separator', { name: 'Resize comments' }).boundingBox())!;
  await page.mouse.move(again.x + 3, y);
  await page.mouse.down();
  await page.mouse.move(again.x + 900, y, { steps: 6 });
  await page.mouse.up();
  expect(Math.round((await feed.boundingBox())!.width)).toBe(240);
  // 저장돼서 다른 태스크와 새로고침 뒤에도 같은 너비다.
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByText('너비 둘').click();
  expect(Math.round((await feed.boundingBox())!.width)).toBe(240);
  await page.reload();
  expect(Math.round((await feed.boundingBox())!.width)).toBe(240);
});

test('스킬 CLI가 마크다운 댓글을 서식 있는 댓글로 남기고, 읽을 때는 글로 되돌려 준다', async ({ page }) => {
  const { created } = await openList(page, 'list', [{ title: '서식 댓글 작업' }]);
  const { key } = await (await page.request.post('/api/auth/api-keys', { data: { name: 'e2e-cli' } })).json();
  const cli = (...args: string[]) => execFileSync('node', ['skills/task-up/scripts/taskup.mjs', ...args], {
    env: { ...process.env, TASKUP_URL: new URL(page.url()).origin, TASKUP_API_KEY: key }, encoding: 'utf8',
  });
  cli('comment', created[0].code, '--body', '[결과]\n\n## 달라진 점\n- **링크 복사** 버튼이 생겼습니다.\n- 누르면 `주소`가 복사됩니다.');
  await page.reload();
  await page.getByText('서식 댓글 작업').click();
  const feed = page.getByRole('complementary', { name: 'Comments' });
  await expect(feed.getByRole('heading', { name: '달라진 점' })).toBeVisible();
  await expect(feed.locator('strong', { hasText: '링크 복사' })).toBeVisible();
  await expect(feed.getByRole('listitem')).toHaveCount(2);
  await expect(feed.locator('code', { hasText: '주소' })).toBeVisible();
  // 읽을 때는 서식 문서(JSON) 대신 마크다운 글(bodyText)도 받는다.
  const detail = JSON.parse(cli('task', created[0].code));
  expect(detail.comments[0].bodyText).toBe('[결과]\n\n## 달라진 점\n\n- **링크 복사** 버튼이 생겼습니다.\n- 누르면 `주소`가 복사됩니다.');
  // --plain이면 쓴 그대로 남긴다.
  cli('comment', created[0].code, '--body', '그냥 **글**', '--plain');
  expect(JSON.parse(cli('task', created[0].code)).comments[1].body).toBe('그냥 **글**');
});

test('스킬 CLI가 남긴 마크다운 표는 댓글에서 표로 보인다', async ({ page }) => {
  const { created } = await openList(page, 'list', [{ title: '표 댓글 작업' }]);
  const { key } = await (await page.request.post('/api/auth/api-keys', { data: { name: 'e2e-cli-table' } })).json();
  execFileSync('node', ['skills/task-up/scripts/taskup.mjs', 'comment', created[0].code, '--body',
    '## 대응\n\n| 슬라이드 유형 | 현재 화면 | 상태 |\n|---|---|---|\n| 변심반품 | 반품 > 단순 변심 | 있음 |\n| 미수령 | 배송사고 > **미수령** | 있음 |'], {
    env: { ...process.env, TASKUP_URL: new URL(page.url()).origin, TASKUP_API_KEY: key }, encoding: 'utf8',
  });
  await page.reload();
  await page.getByText('표 댓글 작업').click();
  const feed = page.getByRole('complementary', { name: 'Comments' });
  await expect(feed.getByRole('columnheader')).toHaveText(['슬라이드 유형', '현재 화면', '상태']);
  await expect(feed.getByRole('row')).toHaveCount(3);
  await expect(feed.getByRole('cell', { name: '반품 > 단순 변심' })).toBeVisible();
  await expect(feed.locator('td strong', { hasText: '미수령' })).toBeVisible();
  // 글로 되돌려 읽어도 마크다운 표다.
  const detail = JSON.parse(execFileSync('node', ['skills/task-up/scripts/taskup.mjs', 'task', created[0].code], {
    env: { ...process.env, TASKUP_URL: new URL(page.url()).origin, TASKUP_API_KEY: key }, encoding: 'utf8',
  }));
  expect(detail.comments[0].bodyText).toContain('| 슬라이드 유형 | 현재 화면 | 상태 |\n| --- | --- | --- |');
});

test.describe('한국어 화면', () => {
  test.use({ locale: 'ko-KR' });

  test('태스크 상세의 항목, 활동 기록, 댓글 칸이 한국어로 보인다', async ({ page }) => {
    await openList(page, 'list', [{ title: '번역 확인 작업' }]);
    await page.getByText('번역 확인 작업').click();
    const modal = page.getByRole('dialog', { name: '번역 확인 작업' });
    for (const name of ['하위 태스크', '체크리스트', '종속', '첨부 파일']) await expect(modal.getByRole('region', { name })).toBeVisible();
    await expect(modal.getByText('담당자', { exact: true })).toBeVisible();
    await expect(modal.getByText('시작 → 마감')).toBeVisible();
    const feed = page.getByRole('complementary', { name: '댓글' });
    await expect(feed.getByText('이 태스크를 만들었습니다')).toBeVisible();
    await expect(feed.getByText('나', { exact: true })).toBeVisible();
    await expect(feed.getByText('⌘↵로 보내기')).toBeVisible();
    await expect(feed.getByRole('textbox', { name: '댓글 쓰기' })).toBeVisible();
    // 설명 편집기의 안내 문구와 `/` 블록 메뉴도 한국어다.
    const description = modal.getByRole('textbox', { name: '설명' });
    await expect(description.locator('p')).toHaveAttribute('data-placeholder', "설명을 추가하거나 '/'를 입력해 명령을 쓰세요");
    await description.click();
    await page.keyboard.type('/');
    await expect(page.getByRole('listbox', { name: '블록' })).toBeVisible();
    await expect(page.getByRole('option', { name: '체크리스트' })).toBeVisible();
    await page.keyboard.press('Escape');
    // 상태를 바꾸면 활동 기록도 한국어 문장으로 남는다.
    await modal.getByLabel('상태 변경').first().click();
    await page.getByRole('button', { name: '진행중', exact: true }).click();
    await expect(feed.getByText(/상태를 .*할일.*에서 .*진행중.*\(으\)로 바꿨습니다/)).toBeVisible();
  });
});

test('Space를 만들 때 대문자 접두어를 정하면 태스크 ID가 POT-1, POT-2…로 매겨지고, 접두어는 바꿀 수 없다', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const { post } = await openList(page, 'list');
  await page.getByRole('button', { name: 'New Space' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'New Space' });
  await dialog.getByLabel('Name', { exact: true }).fill('Point Of Tea');
  const prefix = dialog.getByLabel('ID prefix');
  await expect(prefix).toHaveValue('POT'); // 이름에서 제안한다.
  await prefix.fill('pt1x'); // 소문자·숫자는 대문자 영문만 남는다.
  await expect(prefix).toHaveValue('PTX');
  await expect(dialog.getByText('Next task ID: PTX-1')).toBeVisible();
  await prefix.fill('P');
  await expect(dialog.getByRole('button', { name: 'Save' })).toBeDisabled(); // 2자 이상
  await prefix.fill('pot');
  await expect(prefix).toHaveValue('POT');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toHaveCount(0);
  const space = (await (await page.request.get('/api/spaces')).json()).find((s: any) => s.name === 'Point Of Tea');
  expect(space.prefix).toBe('POT');
  // 같은 접두어는 다른 Space가 쓸 수 없다.
  await page.getByRole('button', { name: 'New Space' }).first().click();
  await dialog.getByLabel('Name', { exact: true }).fill('Another');
  await dialog.getByLabel('ID prefix').fill('POT');
  // 이미 쓰는 접두어는 입력하는 즉시 알리고, 만들 수 없다.
  await expect(dialog.getByRole('alert')).toHaveText('This prefix is already used by another Space.');
  await expect(dialog.getByRole('button', { name: 'Save' })).toBeDisabled();
  await dialog.getByLabel('ID prefix').fill('POTT');
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Save' })).toBeEnabled();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  // 태스크 ID가 목록에 보이고, 상세에서 누르면 복사된다. 주소에도 ID를 쓴다.
  const list = space.lists[0];
  await post(`lists/${list.id}/tasks`, { title: '첫 태스크' });
  await post(`lists/${list.id}/tasks`, { title: '둘째 태스크' });
  await page.goto(`/l/${list.code}/list`);
  // 목록에는 ID를 글로 보이지 않고, 제목 뒤의 버튼으로 복사한다.
  await expect(page.locator('.task-key')).toHaveCount(0);
  await page.locator('[data-task="첫 태스크"]').hover();
  await page.locator('[data-task="첫 태스크"] .copy-id').click();
  await expect(page.getByText('Copied ID: POT-1')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('POT-1');
  // 표와 보드에서도 같은 복사 버튼이 있다.
  for (const view of ['table', 'board']) {
    await page.goto(`/l/${list.code}/${view}`);
    await expect(page.locator('.task-key')).toHaveCount(0);
    const target = page.locator('[data-task="둘째 태스크"]');
    await target.hover();
    await target.locator('.copy-id').click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('POT-2');
  }
  await page.goto(`/l/${list.code}/list`);
  await page.getByText('둘째 태스크').click();
  await expect(page).toHaveURL(new RegExp(`/l/${list.code}/list\\?task=POT-2$`));
  await page.getByRole('dialog').getByRole('button', { name: 'Copy ID' }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('POT-2');
  await page.getByRole('dialog').getByRole('button', { name: 'Copy link' }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${new URL(page.url()).origin}/l/${list.code}/list?task=POT-2`);
  // 소문자로 열어도 같은 태스크가 열린다.
  await page.goto(`/l/${list.code}/list?task=pot-1`);
  await expect(page.getByRole('dialog', { name: '첫 태스크' })).toBeVisible();
  // 접두어는 바꿀 수 없다: 설정에는 값만 보이고 입력칸이 없다.
  await page.goto('/settings/spaces');
  await page.getByRole('region', { name: 'Point Of Tea' }).getByRole('button', { name: `Settings of Point Of Tea` }).click();
  const card = page.getByRole('dialog', { name: `Settings of Point Of Tea` });
  await expect(card.getByLabel('ID prefix')).toHaveText('POT');
  await expect(card.getByRole('button', { name: /Set the ID prefix/ })).toHaveCount(0);
});

test('접두어가 없던 Space는 설정에서 한 번 정하면 있던 태스크가 만든 순서대로 번호를 받는다', async ({ page }) => {
  const { space, listId, post } = await openList(page, 'list', [{ title: '옛 태스크 하나' }, { title: '옛 태스크 둘' }]);
  expect(space.prefix).toBeNull();
  await page.goto('/settings/spaces');
  await page.getByRole('region', { name: space.name }).getByRole('button', { name: `Settings of ${space.name}` }).click();
  const card = page.getByRole('dialog', { name: `Settings of ${space.name}` });
  const field = card.getByLabel('ID prefix', { exact: true });
  await field.fill('old');
  page.once('dialog', (d) => void d.accept()); // 한 번 정하면 바꿀 수 없다는 확인
  await card.getByRole('button', { name: `Set the ID prefix of ${space.name}` }).click();
  await expect(card.getByLabel('ID prefix', { exact: true })).toHaveText('OLD');
  const tasks = await (await page.request.get(`/api/lists/${listId}/tasks`)).json();
  expect(tasks.map((t: any) => t.key)).toEqual(['OLD-1', 'OLD-2']);
  expect((await post(`lists/${listId}/tasks`, { title: '새 태스크' })).key).toBe('OLD-3');
});

test('Space의 설정 버튼은 탭으로 나뉜 팝업을 열고, 설정의 Space 목록에서 같은 팝업을 열거나 삭제한다', async ({ page }) => {
  const { space } = await openList(page, 'list', [{ title: '팝업 확인' }]);
  await page.getByRole('button', { name: `Settings of ${space.name}` }).click();
  const popup = page.getByRole('dialog', { name: `Settings of ${space.name}` });
  await expect(popup.getByRole('tab')).toHaveText(['General', 'Statuses', 'Fields', 'Members', 'Tags', 'Delete']);
  await expect(popup.getByRole('tab', { name: 'General' })).toHaveAttribute('aria-selected', 'true');
  // 상태와 필드는 각자의 탭에서 바로 고친다.
  await popup.getByRole('tab', { name: 'Statuses' }).click();
  await expect(popup.getByLabel('Name of 할일')).toBeVisible();
  await popup.getByLabel('Add Active status').fill('검수');
  await page.keyboard.press('Enter');
  await expect(popup.getByLabel('Name of 검수')).toBeVisible();
  await popup.getByRole('tab', { name: 'Fields' }).click();
  await popup.getByLabel('New field name').fill('고객사');
  await popup.getByRole('button', { name: 'Add field' }).click();
  await expect(popup.getByLabel('Field name: 고객사')).toBeVisible();
  await popup.getByRole('button', { name: 'Close' }).click();
  await expect(popup).toHaveCount(0);
  // 설정의 Spaces는 목록이고, 설정과 삭제를 할 수 있다.
  await page.goto('/settings/spaces');
  const row = page.getByRole('region', { name: space.name });
  await row.getByRole('button', { name: `Settings of ${space.name}` }).click();
  await expect(popup).toBeVisible();
  await popup.getByRole('button', { name: 'Close' }).click();
  page.once('dialog', (d) => void d.dismiss()); // 확인창에서 취소하면 남는다.
  await row.getByRole('button', { name: `Delete ${space.name}` }).click();
  await expect(row).toBeVisible();
  page.once('dialog', (d) => void d.accept());
  await row.getByRole('button', { name: `Delete ${space.name}` }).click();
  await expect(row).toHaveCount(0);
});

test('태스크를 같은 Space의 다른 리스트로 끌어 놓으면 옮겨지고, 다른 Space의 리스트는 받지 않는다', async ({ page }) => {
  const { space, listId, post } = await openList(page, 'list', [{ title: '옮길 일' }, { title: '보드에서 옮길 일' }]);
  const second = await post(`spaces/${space.id}/lists`, { name: '둘째 리스트' });
  const other = await post('spaces', { name: `Other ${space.id}` });
  const otherList = (await (await page.request.get('/api/spaces')).json()).find((s: any) => s.id === other.id).lists[0];
  await page.reload();
  const titles = async (id: number) => (await (await page.request.get(`/api/lists/${id}/tasks`)).json()).map((t: any) => t.title).sort();
  const link = (code: string) => page.locator(`.side-list a[href^="/l/${code}/"]`);
  // 다른 Space의 리스트에는 놓을 수 없다.
  await page.locator('[data-task="옮길 일"] .title').dragTo(link(otherList.code));
  // 같은 Space의 리스트에 놓으면 옮겨진다(제목을 잡고 끌어도 된다).
  await page.locator('[data-task="옮길 일"] .title').dragTo(link(second.code));
  await expect.poll(() => titles(second.id)).toEqual(['옮길 일']);
  await expect(page.locator('[data-task="옮길 일"]')).toHaveCount(0);
  expect(await titles(otherList.id)).toEqual([]);
  // 보드 카드도 같다.
  await page.goto(page.url().replace(/\/list$/, '/board'));
  await page.locator('[data-task="보드에서 옮길 일"]').dragTo(link(second.code));
  await expect.poll(() => titles(second.id)).toEqual(['보드에서 옮길 일', '옮길 일']);
  expect(await titles(listId)).toEqual([]);
});
