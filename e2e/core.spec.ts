import { expect, test } from '@playwright/test';
import { day, openList } from './helpers';

test('가입, 로그아웃, 로그인 오류, 로그인', async ({ page }) => {
  const email = `auth${Date.now()}@e2e.dev`;
  await page.goto('/');
  await page.getByRole('button', { name: /Sign up/ }).click();
  await page.getByLabel('Full name').fill('Hana Kim');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('password1');
  await page.getByRole('button', { name: 'Sign up', exact: true }).click();
  // 새 사용자는 아직 어떤 Space의 멤버도 아니다.
  await expect(page.getByText(/No lists yet/)).toBeVisible();
  await page.getByRole('button', { name: 'Account' }).click();
  await page.getByRole('button', { name: 'Log out' }).click();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('wrong-password');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Incorrect email or password');
  await page.getByLabel('Password').fill('password1');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByText(/No lists yet/)).toBeVisible();
});

test('Space와 List를 만들고 이름을 바꾸고 지운다', async ({ page }) => {
  await openList(page, 'list');
  const name = `Side ${Date.now()}`;
  await page.getByRole('button', { name: 'New Space' }).first().click();
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: `New List in ${name}` }).click();
  await page.getByLabel('Name', { exact: true }).fill('Sprint');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('.crumbs')).toContainText(`${name}/Sprint`);

  await page.getByRole('link', { name: /^Sprint/ }).hover();
  await page.getByRole('button', { name: 'List menu: Sprint' }).click();
  await page.getByRole('button', { name: 'Rename' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Sprint 1');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('.crumbs')).toContainText('Sprint 1');

  page.on('dialog', (d) => d.accept());
  await page.getByText(name).first().hover();
  await page.getByRole('button', { name: `Settings of ${name}` }).click();
  await page.getByRole('tab', { name: 'Delete' }).click();
  await page.getByRole('button', { name: `Delete ${name}` }).click();
  await expect(page.getByRole('link', { name: /^Sprint 1/ })).toHaveCount(0);
  await expect(page.locator('.crumbs')).not.toContainText(name);
});

test('List에서 만들고 모든 필드를 바꾸면 새로고침 후에도 남는다', async ({ page }) => {
  const { me } = await openList(page, 'list', [{ title: '기준 작업' }]);
  const group = (name: string) => page.getByRole('region', { name, exact: true });
  await group('할일').getByRole('button', { name: 'Add Task' }).click();
  await page.getByLabel('Task name').fill('새 이슈');
  await page.keyboard.press('Enter');
  const row = page.locator('.row', { hasText: '새 이슈' });
  await expect(row).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();

  await row.getByLabel('Set assignees').click();
  await page.getByRole('button', { name: /Me$/ }).click();
  await page.keyboard.press('Escape');
  await row.getByLabel('Set dates').click();
  await page.getByRole('button', { name: /^Tomorrow/ }).click();
  await row.getByLabel('Set priority').click();
  await page.getByRole('button', { name: 'Urgent' }).click();
  await row.getByLabel('Change status').click();
  await page.getByRole('button', { name: '진행중', exact: true }).click();
  await expect(group('진행중').locator('.row')).toHaveText(/새 이슈/);
  await page.waitForLoadState('networkidle');

  await page.reload();
  const saved = group('진행중').locator('.row', { hasText: '새 이슈' });
  await expect(saved.getByTitle(me.name)).toBeVisible();
  await expect(saved).toContainText('Tomorrow');
  await expect(saved).toContainText('Urgent');
});

test('List에서 행을 끌어 순서를 바꾼다', async ({ page }) => {
  await openList(page, 'list', [{ title: 'A' }, { title: 'B' }, { title: 'C' }]);
  await page.locator('[data-task="A"]').dragTo(page.locator('[data-task="C"]'));
  await expect(page.locator('.row .title')).toHaveText(['B', 'C', 'A']);
  await page.waitForLoadState('networkidle');
  await page.reload();
  await expect(page.locator('.row .title')).toHaveText(['B', 'C', 'A']);
});

test('검색과 필터가 목록을 좁힌다', async ({ page }) => {
  const { me } = await openList(page, 'list', []);
  expect(me.id).toBeGreaterThan(0);
  const seeded = await openList(page, 'list', [
    { title: '결제 오류', priority: 1, dueDate: day(-1) }, { title: '결제 화면' }, { title: '배포 완료', status: '종료' },
  ]);
  await page.request.patch(`/api/tasks/${seeded.created[1].id}`, { data: { assigneeIds: [seeded.me.id] } });
  await page.reload();
  const titles = page.locator('.row .title');
  await expect(titles).toHaveText(['결제 오류', '결제 화면', '배포 완료']);
  await page.getByLabel('Search tasks').fill('오류');
  await expect(titles).toHaveText(['결제 오류']);
  await page.getByLabel('Search tasks').fill('');
  await page.getByRole('button', { name: 'Assigned to me' }).click();
  await expect(titles).toHaveText(['결제 화면']);
  await page.getByRole('button', { name: 'Assigned to me' }).click();
  await expect(titles).toHaveText(['결제 오류', '결제 화면', '배포 완료']);
  await page.getByRole('button', { name: 'Filters' }).click();
  await page.getByRole('button', { name: 'Add filter' }).click();
  await page.getByLabel('Field', { exact: true }).selectOption('Due date');
  await page.getByRole('button', { name: 'Overdue' }).click();
  await expect(titles).toHaveText(['결제 오류']);
});

test('Board에서 카드를 끌면 상태가 바뀌고 유지된다', async ({ page }) => {
  await openList(page, 'board', [{ title: '옮길 카드' }, { title: '기존 카드', status: '진행중' }]);
  const column = (name: string) => page.getByRole('region', { name, exact: true });
  // 두 열이 함께 보이도록 먼저 가로로 스크롤한다.
  await column('진행중').scrollIntoViewIfNeeded();
  await page.locator('[data-task="옮길 카드"]').dragTo(column('진행중'), { targetPosition: { x: 100, y: 100 } });
  await expect(column('진행중').locator('.card-title')).toHaveText(['기존 카드', '옮길 카드']);
  await page.waitForLoadState('networkidle');
  await page.reload();
  await expect(column('진행중').locator('.card-title')).toHaveText(['기존 카드', '옮길 카드']);
  await expect(column('할일').locator('.card')).toHaveCount(0);
});

test('+ Task 대화상자로 태그까지 지정해 만든다', async ({ page }) => {
  const { saved } = await openList(page, 'list');
  await page.getByRole('button', { name: 'Task', exact: true }).click();
  await page.getByLabel('Task name').fill('대화상자 이슈');
  await page.getByLabel('Description').fill('본문');
  await page.getByRole('button', { name: 'Set tags' }).click();
  await page.getByPlaceholder('Search or create tag...').fill('backend');
  await page.getByRole('button', { name: /Create “backend”/ }).click();
  await expect(page.locator('.popover .menu-item.selected')).toHaveText('backend');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Create Task' }).click();
  await expect(page.locator('.row', { hasText: '대화상자 이슈' })).toContainText('backend');
  expect(await saved('대화상자 이슈')).toMatchObject({ hasDescription: true, tagIds: [expect.any(Number)] });
});

test('상세 모달의 모든 항목이 저장된다', async ({ page }) => {
  await openList(page, 'list', [{ title: '상세 이슈' }]);
  await page.getByText('상세 이슈').click();
  const modal = page.locator('.task-modal');
  await modal.getByLabel('Task title').fill('상세 이슈 수정');
  await modal.getByLabel('Task title').press('Enter');
  await modal.getByLabel('Description').click();
  await modal.getByRole('textbox', { name: 'Description' }).pressSequentially('참고 https://example.com/doc ');
  await modal.getByLabel('Task title').click();
  await expect(modal.getByRole('link', { name: 'https://example.com/doc' })).toBeVisible();
  await modal.getByLabel('Change status').first().click();
  await page.getByRole('button', { name: '진행중', exact: true }).click();
  await modal.getByLabel('Add subtask').fill('하위 작업');
  await page.keyboard.press('Enter');
  await modal.getByLabel('Add checklist item').fill('확인 항목');
  await page.keyboard.press('Enter');
  await modal.getByRole('checkbox', { name: '확인 항목' }).click();
  await modal.getByLabel('Attach file').setInputFiles({
    name: '도면.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'),
  });
  await expect(modal.getByAltText('도면.png')).toBeVisible();
  await modal.getByLabel('Write a comment').fill('댓글입니다');
  await modal.getByRole('button', { name: 'Send comment' }).click();
  await expect(modal.locator('.comment')).toContainText('댓글입니다');
  await page.waitForLoadState('networkidle');

  await page.reload();
  await expect(modal.getByLabel('Task title')).toHaveValue('상세 이슈 수정');
  await expect(modal.getByRole('region', { name: 'Subtasks' })).toContainText('하위 작업');
  await expect(modal.getByRole('checkbox', { name: '확인 항목' })).toBeChecked();
  await expect(modal.getByAltText('도면.png')).toHaveJSProperty('naturalWidth', 1);
  await expect(modal.locator('.comment')).toContainText('댓글입니다');
  await expect(modal.locator('.feed')).toContainText(/You changed status from 할일 to 진행중/);
  await page.keyboard.press('Escape');
  await expect(modal).toHaveCount(0);

  await page.getByRole('link', { name: 'Board', exact: true }).click();
  await expect(page.locator('.card img')).toBeVisible();
  await page.getByText('상세 이슈 수정').click();
  page.on('dialog', (d) => d.accept());
  await modal.getByRole('button', { name: 'Delete task' }).click();
  await expect(modal).toHaveCount(0);
  await expect(page.locator('.card')).toHaveCount(0);
});

test('팝오버에서 Escape를 누르면 모달은 남는다', async ({ page }) => {
  await openList(page, 'list', [{ title: '레이어' }]);
  await page.getByText('레이어').click();
  const modal = page.locator('.task-modal');
  await modal.getByLabel('Set priority').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.popover')).toHaveCount(0);
  await expect(modal).toBeVisible();
});
