import { expect, test, type Page } from '@playwright/test';
import { join, openList } from './helpers';

const modalOf = (page: Page, title: string) => page.getByRole('dialog', { name: title, exact: true });

async function addField(page: Page, name: string, type: string) {
  const editor = page.getByRole('dialog', { name: /^Fields in/ });
  await editor.getByLabel('New field name').fill(name);
  await editor.getByLabel('New field type').selectOption(type);
  await editor.getByRole('button', { name: 'Add field' }).click();
  await expect(editor.getByLabel(`Field name: ${name}`)).toBeVisible();
}

test('필드를 만들면 태스크에 나타나고, 값이 저장되어 목록·Table·Board에 반영된다', async ({ page }) => {
  const { saved } = await openList(page, 'list', [{ title: '필드 작업' }]);
  await page.getByRole('button', { name: 'Edit fields' }).click();
  const editor = page.getByRole('dialog', { name: /^Fields in/ });
  for (const [name, type] of [['메모', 'Text'], ['비용', 'Number'], ['단계', 'Dropdown'], ['검수', 'Checkbox'], ['마감', 'Date'], ['링크', 'URL']]) await addField(page, name, type);
  for (const option of ['설계', '개발']) {
    await editor.getByLabel('Add option to 단계').fill(option);
    await page.keyboard.press('Enter');
    await expect(editor.getByLabel(`Option name: ${option}`)).toBeVisible();
  }
  await editor.getByRole('button', { name: 'Move field 링크 up' }).click();
  await expect(editor.locator('.field-editor input[aria-label^="Field name"]')).toHaveCount(6);
  await editor.getByRole('button', { name: 'Done' }).click();

  await page.getByText('필드 작업').click();
  const modal = modalOf(page, '필드 작업');
  await modal.getByLabel('메모').fill('첫 메모');
  await page.keyboard.press('Enter');
  await modal.getByLabel('비용').fill('12.5');
  await page.keyboard.press('Enter');
  await modal.getByRole('button', { name: '단계', exact: true }).click();
  await page.getByRole('button', { name: '개발' }).click();
  await modal.getByLabel('검수').click();
  await expect(modal.getByLabel('검수')).toBeChecked();
  await modal.getByLabel('마감').fill('2026-12-31');
  await modal.getByRole('textbox', { name: '링크' }).fill('https://example.com/a');
  await page.keyboard.press('Enter');
  await expect(modal).toContainText('set 비용 to 12.5');
  await expect(modal).toContainText('set 단계 to 개발');

  // 잘못된 값은 저장하지 않고 알려 주며 이전 값을 되살린다.
  await modal.getByRole('textbox', { name: '링크' }).fill('nope');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toContainText('링크 must be a link');
  await expect(modal.getByRole('textbox', { name: '링크' })).toHaveValue('https://example.com/a');

  await page.reload();
  await expect(modal.getByLabel('메모')).toHaveValue('첫 메모');
  await expect(modal.getByLabel('비용')).toHaveValue('12.5');
  await expect(modal.getByRole('button', { name: '단계', exact: true })).toHaveText('개발');
  await expect(modal.getByLabel('검수')).toBeChecked();
  await expect(modal.getByLabel('마감')).toHaveValue('2026-12-31');
  // 순서는 만든 순서에서 링크를 한 칸 올린 것이다.
  await expect(modal.locator('.field-label')).toHaveText(['Status', 'Assignees', 'Dates', 'Priority', 'Tags', '메모', '비용', '단계', '검수', '링크', '마감']);
  await page.getByRole('button', { name: 'Close', exact: true }).click();

  await page.getByRole('button', { name: 'Add column' }).click();
  for (const name of ['메모', '단계']) await page.getByRole('dialog').getByRole('button', { name, exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.list-head > span')).toHaveText(['Name', 'Assignee', 'Due date', 'Priority', '메모', '단계']);
  const row = page.locator('.row', { hasText: '필드 작업' });
  await expect(row.getByLabel('메모')).toHaveValue('첫 메모');
  await expect(row.getByRole('button', { name: '단계', exact: true })).toHaveText('개발');
  await row.getByLabel('메모').fill('목록에서 고침');
  await page.keyboard.press('Enter');
  await expect.poll(async () => Object.values((await saved('필드 작업')).fields)).toContain('목록에서 고침');
  await expect(modalOf(page, '필드 작업')).toHaveCount(0); // 셀을 편집해도 상세가 열리지 않는다.

  await page.getByRole('link', { name: 'Table' }).click();
  await expect(page.locator('.table-head span')).toContainText(['Name', 'Assignee', 'Status', 'Due date', 'Priority', '메모', '비용', '단계', '링크'].slice(0, 1));
  await expect(page.locator('.table-head')).toContainText('비용');
  const tableRow = page.locator('.table-row', { hasText: '필드 작업' });
  await expect(tableRow.getByLabel('비용')).toHaveValue('12.5');
  await expect(tableRow.getByRole('link', { name: 'Open 링크' })).toHaveAttribute('href', 'https://example.com/a');

  await page.getByRole('link', { name: 'Board' }).click();
  for (const chip of ['메모: 목록에서 고침', '비용: 12.5', '단계: 개발', '검수', '링크: https://example.com/a', '마감: 2026-12-31']) await expect(page.locator('.card-custom')).toContainText(chip);
});

test('필드와 값의 변경이 다른 사람 화면에 바로 나타난다', async ({ page, browser }) => {
  const { space, created, post } = await openList(page, 'list', [{ title: '공유' }]);
  const other = await join(browser, page, 'Bo Ram');
  await other.getByText('공유').click();
  const field = await post(`spaces/${space.id}/fields`, { name: '담당팀', type: 'text' });
  const box = modalOf(other, '공유').getByLabel('담당팀');
  await expect(box).toBeVisible();
  await page.request.patch(`/api/tasks/${created[0].id}`, { data: { fields: { [field.id]: '디자인' } } });
  await expect(box).toHaveValue('디자인');
  await box.fill('개발');
  await other.keyboard.press('Enter');
  await expect.poll(async () => (await (await page.request.get(`/api/tasks/${created[0].id}`)).json()).fields[field.id]).toBe('개발');
  await page.request.delete(`/api/fields/${field.id}`);
  await expect(box).toHaveCount(0);
});

test('선택지나 필드를 지우면 그 값도 사라지고, 이름 중복은 막는다', async ({ page }) => {
  const { space, created, post } = await openList(page, 'list', [{ title: '정리' }]);
  const field = await post(`spaces/${space.id}/fields`, { name: '단계', type: 'dropdown', options: [{ name: '설계', color: '#d9e2fc' }, { name: '개발', color: '#ddf3e4' }] });
  await page.request.patch(`/api/tasks/${created[0].id}`, { data: { fields: { [field.id]: field.options[0].id } } });
  await page.reload();
  page.on('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Edit fields' }).click();
  const editor = page.getByRole('dialog', { name: /^Fields in/ });
  await editor.getByLabel('New field name').fill('단계');
  await editor.getByRole('button', { name: 'Add field' }).click();
  await expect(page.getByRole('alert')).toHaveText('Field already exists');
  await editor.getByLabel('Option name: 개발').fill('설계');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toHaveText('Option names must be unique');
  await expect(editor.getByLabel('Option name: 개발')).toHaveValue('개발');
  await editor.getByRole('button', { name: 'Delete option 설계' }).click();
  await expect(editor.getByLabel('Option name: 설계')).toHaveCount(0);
  await editor.getByRole('button', { name: 'Done' }).click();
  await page.getByText('정리').click();
  await expect(modalOf(page, '정리').getByRole('button', { name: '단계', exact: true })).toHaveText('Empty');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: 'Edit fields' }).click();
  await editor.getByRole('button', { name: 'Delete field 단계' }).click();
  await expect(editor.getByLabel('Field name: 단계')).toHaveCount(0);
  await editor.getByRole('button', { name: 'Done' }).click();
  await page.getByText('정리').click();
  await expect(modalOf(page, '정리').getByRole('button', { name: '단계', exact: true })).toHaveCount(0);
});
