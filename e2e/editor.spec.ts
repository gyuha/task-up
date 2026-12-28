import { expect, test, type Locator, type Page } from '@playwright/test';
import { openList } from './helpers';

const editorOf = (page: Page) => page.getByRole('textbox', { name: 'Description' });
const menu = (page: Page) => page.getByRole('listbox', { name: 'Blocks' });

/** 새 줄에서 `/`를 쳐 메뉴를 열고 항목을 고른다. */
async function slash(page: Page, query: string, title: string) {
  await page.keyboard.press('Enter');
  await page.keyboard.type(`/${query}`);
  await menu(page).getByRole('option', { name: title, exact: true }).click();
}

test('/ 메뉴가 구역별 블록을 보여 주고, 검색으로 좁히며, Escape는 메뉴만 닫는다', async ({ page }) => {
  await openList(page, 'list', [{ title: '편집기' }]);
  await page.getByText('편집기').click();
  await editorOf(page).click();
  await page.keyboard.type('/');
  await expect(menu(page).getByRole('heading')).toHaveText(['Suggestions', 'Text']);
  for (const title of ['Checklist', 'Columns', 'Banners', 'Toggle list', 'Button', 'Image', 'File', 'Normal text', 'Heading 1', 'Heading 2', 'Heading 3', 'Bulleted list', 'Numbered list', 'Quote', 'Code block', 'Divider'])
    await expect(menu(page).getByRole('option', { name: title, exact: true })).toBeVisible();
  await page.keyboard.type('head');
  await expect(menu(page).getByRole('option')).toHaveText(['H₁Heading 1', 'H₂Heading 2', 'H₃Heading 3']);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Escape');
  await expect(menu(page)).toHaveCount(0);
  await expect(page.locator('.task-modal')).toBeVisible();
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await page.keyboard.type('/head');
  await page.keyboard.press('ArrowRight'); // 2열 배치에서 Heading 1의 오른쪽은 Heading 2다.
  await page.keyboard.press('Enter');
  await page.keyboard.type('둘째 제목');
  await expect(editorOf(page).locator('h2')).toHaveText('둘째 제목');
});

test('모든 서식 블록을 넣고 저장하면 새로고침 뒤에도 그대로다', async ({ page }) => {
  const { saved } = await openList(page, 'list', [{ title: '블록' }]);
  await page.getByText('블록').click();
  const ed = editorOf(page);
  await ed.click();
  await page.keyboard.type('/head');
  await menu(page).getByRole('option', { name: 'Heading 1' }).click();
  await page.keyboard.type('제목');
  await slash(page, 'bullet', 'Bulleted list');
  await page.keyboard.type('하나');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await slash(page, 'numbered', 'Numbered list');
  await page.keyboard.type('첫째');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await slash(page, 'check', 'Checklist');
  await page.keyboard.type('할 일');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await slash(page, 'quote', 'Quote');
  await page.keyboard.type('인용문');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await slash(page, 'divider', 'Divider');
  await slash(page, 'code', 'Code block');
  await page.keyboard.type('const a = 1;');
  await page.keyboard.press('ArrowDown');
  await slash(page, 'banner', 'Banners');
  await page.getByRole('listbox', { name: 'Banners' }).getByRole('option', { name: 'Red banner', exact: true }).click();
  await page.keyboard.type('안내');
  await expect(ed.locator('.banner[data-color="red"][data-strong="false"]')).toContainText('안내');
  await ed.locator('.banner-kind').click();
  await expect(ed.locator('.banner[data-color="orange"]')).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await slash(page, 'toggle', 'Toggle list');
  await page.keyboard.type('접는 제목');
  await slash(page, 'column', 'Columns');
  await page.getByRole('listbox', { name: 'Columns' }).getByRole('option', { name: '2 Columns', exact: true }).click();
  await page.keyboard.type('왼쪽');
  await ed.locator('.column').nth(1).click();
  await page.keyboard.type('오른쪽');

  await expect(ed.locator('h1')).toHaveText('제목');
  await expect(ed.locator('ul:not([data-type]) li')).toHaveText('하나');
  await expect(ed.locator('ol li')).toHaveText('첫째');
  await expect(ed.locator('ul[data-type="taskList"] li > div')).toHaveText('할 일');
  await expect(ed.locator('blockquote')).toHaveText('인용문');
  await expect(ed.locator('hr')).toHaveCount(1);
  await expect(ed.locator('pre code')).toHaveText('const a = 1;');
  await expect(ed.locator('[data-type="details"]')).toHaveCount(1);
  await expect(ed.locator('.column')).toHaveText(['왼쪽', '오른쪽']);

  await page.getByLabel('Task title').click(); // 포커스를 옮기면 저장된다.
  await expect.poll(async () => (await saved('블록')).hasDescription).toBe(true);
  await page.reload();
  await expect(ed.locator('h1')).toHaveText('제목');
  await expect(ed.locator('ol li')).toHaveText('첫째');
  await expect(ed.locator('ul[data-type="taskList"] li > div')).toHaveText('할 일');
  await expect(ed.locator('.banner[data-color="orange"]')).toContainText('안내');
  await expect(ed.locator('.column')).toHaveText(['왼쪽', '오른쪽']);
  await expect(ed.locator('pre code')).toHaveText('const a = 1;');
});

test('선택한 글에 서식을 입히고, 버튼과 링크를 넣는다', async ({ page }) => {
  await openList(page, 'list', [{ title: '서식', description: '예전 글 https://example.com/old' }]);
  await page.getByText('서식').click();
  const ed = editorOf(page);
  await expect(ed.getByRole('link', { name: 'https://example.com/old' })).toBeVisible(); // 일반 텍스트 설명도 읽힌다.
  await ed.click();
  await page.keyboard.press('ControlOrMeta+ArrowDown');
  await page.keyboard.press('Enter');
  await page.keyboard.type('굵게 보일 글');
  for (let i = 0; i < 7; i++) await page.keyboard.press('Shift+ArrowLeft');
  const bold = page.getByRole('button', { name: 'Bold' });
  await expect(bold).toBeVisible();
  await bold.click();
  await page.getByRole('button', { name: 'Italic' }).click();
  await expect(ed.locator('strong em')).toHaveText('굵게 보일 글');

  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/button');
  const answers = ['눌러 보기', 'https://example.com/go'];
  page.on('dialog', (d) => void d.accept(answers.shift()));
  await menu(page).getByRole('option', { name: 'Button', exact: true }).click();
  await expect(ed.locator('.editor-button')).toHaveText('눌러 보기');
  await expect(ed.locator('.editor-button')).toHaveCount(1);
});

test('이미지와 파일을 올려 본문에 넣는다', async ({ page }) => {
  const { saved } = await openList(page, 'list', [{ title: '첨부 본문' }]);
  await page.getByText('첨부 본문').click();
  await editorOf(page).click();
  await page.keyboard.type('/image');
  const chooser = page.waitForEvent('filechooser');
  await menu(page).getByRole('option', { name: 'Image', exact: true }).click();
  await (await chooser).setFiles({
    name: '도면.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'),
  });
  await expect(editorOf(page).locator('img')).toHaveAttribute('src', /^\/api\/attachments\/\d+$/);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/file');
  const chooser2 = page.waitForEvent('filechooser');
  await menu(page).getByRole('option', { name: 'File', exact: true }).click();
  await (await chooser2).setFiles({ name: '메모.txt', mimeType: 'text/plain', buffer: Buffer.from('안녕') });
  await expect(editorOf(page).getByRole('link', { name: '메모.txt' })).toBeVisible();
  await page.getByLabel('Task title').click();
  await expect.poll(async () => (await saved('첨부 본문')).attachmentCount).toBe(2);
  await page.reload();
  await expect(editorOf(page).locator('img')).toBeVisible();
  await expect(editorOf(page).getByRole('link', { name: '메모.txt' })).toBeVisible();
});

test('Columns는 2~4단을 고를 수 있다', async ({ page }) => {
  await openList(page, 'list', [{ title: '단' }]);
  await page.getByText('단', { exact: true }).click();
  await editorOf(page).click();
  await page.keyboard.type('/column');
  await menu(page).getByRole('option', { name: 'Columns', exact: true }).click();
  await expect(page.getByRole('listbox', { name: 'Columns' }).getByRole('option')).toHaveText(['▥2 Columns', '▥3 Columns', '▥4 Columns']);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(editorOf(page).locator('.column')).toHaveCount(4);
  await page.keyboard.type('첫 단');
  await expect(editorOf(page).locator('.column').first()).toHaveText('첫 단');
});

test('2~4단 모두 본문 폭 안에 들어가고 단 너비가 같다', async ({ page }) => {
  await openList(page, 'list', [{ title: '폭' }]);
  await page.getByText('폭', { exact: true }).click();
  const ed = editorOf(page);
  await ed.click();
  for (const count of [2, 3, 4]) {
    await page.keyboard.type('/column');
    await menu(page).getByRole('option', { name: 'Columns', exact: true }).click();
    await page.getByRole('listbox', { name: 'Columns' }).getByRole('option', { name: `${count} Columns`, exact: true }).click();
    await page.keyboard.type('가나다라마바사아자차카타파하 '.repeat(4));
    await page.keyboard.press('ControlOrMeta+ArrowDown');
    await page.keyboard.press('ControlOrMeta+ArrowDown');
  }
  const outer = (await ed.boundingBox())!;
  const groups = await ed.locator('.columns').all();
  expect(groups).toHaveLength(3);
  for (const [i, group] of groups.entries()) {
    const boxes = await Promise.all((await group.locator(':scope > .column').all()).map((c) => c.boundingBox()));
    expect(boxes).toHaveLength(i + 2);
    for (const b of boxes) expect(b!.x + b!.width).toBeLessThanOrEqual(outer.x + outer.width + 1);
    expect(Math.abs(boxes[0]!.width - boxes.at(-1)!.width)).toBeLessThanOrEqual(1);
  }
});

test('@로 사람과 태스크를 연결하고, 태스크 링크를 누르면 그 태스크가 열린다', async ({ page }) => {
  const { saved } = await openList(page, 'list', [{ title: '본문 쓰는 중' }, { title: '연결될 태스크' }, { title: '연결될 다른 일' }]);
  await page.getByText('본문 쓰는 중').click();
  const ed = editorOf(page);
  await ed.click();
  await page.keyboard.type('@');
  const mention = page.getByRole('listbox', { name: 'Mention' });
  await expect(mention.getByRole('tab')).toHaveText(['All', 'Tasks', 'People']);
  await expect(mention.getByRole('heading')).toHaveText(['People', 'Tasks']);
  await mention.getByRole('tab', { name: 'People' }).click();
  await expect(mention.getByRole('heading')).toHaveText(['People']);
  await mention.getByRole('tab', { name: 'All' }).click();
  await page.keyboard.type('연결될 태');
  await expect(mention.getByRole('option')).toHaveText(['▢연결될 태스크']);
  await page.keyboard.press('Enter');
  await expect(ed.locator('.mention-task')).toHaveText('연결될 태스크');

  await page.keyboard.type('@');
  await mention.getByRole('tab', { name: 'People' }).click();
  await mention.getByRole('option').first().click();
  await expect(ed.locator('.mention-user')).toHaveText(/^@.+/);

  await page.getByLabel('Task title').click();
  await expect.poll(async () => (await saved('본문 쓰는 중')).hasDescription).toBe(true);
  await page.reload();
  await expect(ed.locator('.mention-task')).toHaveText('연결될 태스크');
  await ed.locator('.mention-task').click();
  await expect(page.getByLabel('Task title')).toHaveValue('연결될 태스크');
  await expect(page).toHaveURL(/task=[a-z0-9]{6}$/);
});

test('자소·초성으로 목록, 전역 검색, @ 멘션을 찾는다', async ({ page }) => {
  await openList(page, 'list', [{ title: '스마트 스토어 설정' }, { title: '결제 오류' }, { title: '화면 개선' }]);
  const titles = page.locator('.row .title');
  const search = page.getByLabel('Search tasks');
  await search.fill('ㅅㅁㅌ');
  await expect(titles).toHaveText(['스마트 스토어 설정']);
  await search.fill('스ㅁ');
  await expect(titles).toHaveText(['스마트 스토어 설정']);
  await search.fill('ㄱㅈ');
  await expect(titles).toHaveText(['결제 오류']);
  await search.fill('');

  await page.getByText('화면 개선').click();
  await editorOf(page).click();
  await page.keyboard.type('@ㅅㅁㅌ');
  await expect(menu(page).first()).toBeHidden(); // 슬래시 메뉴는 아님
  const mention = page.getByRole('listbox', { name: 'Mention' });
  await expect(mention.getByRole('option')).toHaveText(['▢스마트 스토어 설정']);
});

test('댓글도 같은 편집기로 쓰고, 보내고, 고친다', async ({ page }) => {
  await openList(page, 'list', [{ title: '댓글 편집기' }, { title: '가리킬 일' }]);
  await page.getByText('댓글 편집기').click();
  const box = page.getByRole('textbox', { name: 'Write a comment' });
  const send = page.getByRole('button', { name: 'Send comment' });
  await expect(send).toBeDisabled();
  await box.click();
  await page.keyboard.type('  ');
  await expect(send).toBeDisabled(); // 공백만 있으면 못 보낸다.
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');

  await page.keyboard.type('/head');
  await menu(page).getByRole('option', { name: 'Heading 2' }).click();
  await page.keyboard.type('결론');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/bullet');
  await menu(page).getByRole('option', { name: 'Bulleted list' }).click();
  await page.keyboard.type('항목 ');
  await page.keyboard.type('@가리킬');
  await page.getByRole('listbox', { name: 'Mention' }).getByRole('option').first().click();
  await expect(box.locator('.mention-task')).toHaveText('가리킬 일');
  await page.keyboard.press('ControlOrMeta+Enter');

  const comment = page.locator('.comment').first();
  await expect(comment.locator('h2')).toHaveText('결론');
  await expect(comment.locator('ul li')).toContainText('항목');
  await expect(comment.locator('.mention-task')).toHaveText('가리킬 일');
  await expect(box.locator('h2')).toHaveCount(0); // 보낸 뒤 입력칸은 비워진다.
  await expect(send).toBeDisabled();

  await page.reload();
  await expect(page.locator('.comment').first().locator('h2')).toHaveText('결론');

  await page.getByRole('button', { name: 'Edit comment' }).click();
  const edit = page.getByRole('textbox', { name: 'Edit comment' });
  await expect(edit.locator('h2')).toHaveText('결론');
  await edit.locator('h2').click();
  await page.keyboard.press('End');
  await page.keyboard.type(' 수정');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('.comment').first().locator('h2')).toHaveText('결론 수정');
  await expect(page.locator('.comment').first()).toContainText('(edited)');

  await page.locator('.comment').first().locator('.mention-task').click();
  await expect(page.getByLabel('Task title')).toHaveValue('가리킬 일');
});

test('배너는 진한 색 8가지와 옅은 색 8가지를 고른다', async ({ page }) => {
  await openList(page, 'list', [{ title: '배너' }]);
  await page.getByText('배너', { exact: true }).click();
  const ed = editorOf(page);
  await ed.click();
  await page.keyboard.type('/banner');
  await menu(page).getByRole('option', { name: 'Banners', exact: true }).click();
  const colors = page.getByRole('listbox', { name: 'Banners' }).getByRole('option');
  await expect(colors).toHaveCount(16);
  await expect(colors.first()).toHaveText('■Strong red banner');
  await expect(colors.nth(8)).toHaveText('■Red banner');
  await colors.nth(4).click(); // Strong Purple
  await page.keyboard.type('보라');
  const box = ed.locator('.banner[data-color="purple"][data-strong="true"]');
  await expect(box).toContainText('보라');
  expect(await box.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(107, 79, 224)');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/banner');
  await menu(page).getByRole('option', { name: 'Banners', exact: true }).click();
  await page.getByRole('listbox', { name: 'Banners' }).getByRole('option', { name: 'Green banner', exact: true }).click();
  expect(await ed.locator('.banner[data-color="green"][data-strong="false"]').evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(226, 245, 234)');
});

/** 파일을 끌어다 놓는 동작을 흉내 낸다. */
async function dropFiles(page: Page, files: { name: string; type: string; text: string }[]) {
  await editorOf(page).evaluate((el, list) => {
    const data = new DataTransfer();
    for (const f of list) data.items.add(new File([f.text], f.name, { type: f.type }));
    const box = el.getBoundingClientRect();
    const init = { dataTransfer: data, bubbles: true, cancelable: true, clientX: box.left + 20, clientY: box.top + 20 };
    el.dispatchEvent(new DragEvent('dragover', init));
    el.dispatchEvent(new DragEvent('drop', init));
  }, files);
}

test('이미지·영상·파일을 끌어다 놓으면 올려서 본문에 보여 준다', async ({ page }) => {
  const { saved } = await openList(page, 'list', [{ title: '끌어 놓기' }]);
  await page.getByText('끌어 놓기').click();
  const ed = editorOf(page);
  await ed.click();
  await page.keyboard.type('앞글');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64').toString('binary');
  await dropFiles(page, [
    { name: '도면.png', type: 'image/png', text: png },
    { name: '시연.mp4', type: 'video/mp4', text: '0123456789' },
    { name: '메모.txt', type: 'text/plain', text: '안녕' },
  ]);
  await expect(ed.locator('img')).toHaveAttribute('src', /^\/api\/attachments\/\d+$/);
  await expect(ed.locator('video')).toHaveAttribute('src', /^\/api\/attachments\/\d+$/);
  await expect(ed.getByRole('link', { name: '메모.txt' })).toBeVisible();
  await expect(ed).toContainText(/앞.*글/);
  const src = await ed.locator('video').getAttribute('src');
  const served = await page.request.get(src!);
  expect(served.headers()['content-type']).toBe('video/mp4');

  await page.getByLabel('Task title').click();
  await expect.poll(async () => (await saved('끌어 놓기')).attachmentCount).toBe(3);
  await page.reload();
  await expect(ed.locator('img')).toBeVisible();
  await expect(ed.locator('video')).toHaveCount(1);
  await expect(ed.getByRole('link', { name: '메모.txt' })).toBeVisible();
});

test('이미지를 누르면 새 창이 아니라 현재 화면 위 전체 화면으로 보이고, Esc와 배경 클릭으로 닫힌다', async ({ page, context }) => {
  await openList(page, 'list', [{ title: '크게 보기' }]);
  await page.getByText('크게 보기').click();
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
  await page.getByLabel('Attach file').setInputFiles({ name: '도면.png', mimeType: 'image/png', buffer: png });
  const thumb = page.locator('.file img');
  await expect(thumb).toBeVisible();
  const viewer = page.getByRole('dialog', { name: '도면.png' });
  const pages = context.pages().length;

  await thumb.click();
  await expect(viewer).toBeVisible();
  expect(context.pages().length).toBe(pages); // 새 창이 열리지 않는다.
  const box = (await viewer.boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(page.viewportSize()!.width - 1);
  expect(await viewer.evaluate((el) => getComputedStyle(el).backgroundColor)).toMatch(/rgba\(0, 0, 0, 0\.7/);
  await viewer.getByRole('img').click(); // 이미지를 눌러도 닫히지 않는다.
  await expect(viewer).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(viewer).toHaveCount(0);
  await expect(page.locator('.task-modal')).toBeVisible(); // 모달은 남는다.

  await thumb.click();
  await viewer.click({ position: { x: 5, y: 5 } });
  await expect(viewer).toHaveCount(0);

  // 본문 이미지는 편집 중 더블클릭, 올라간 댓글에서는 한 번 눌러 연다.
  await page.getByRole('textbox', { name: 'Description' }).click();
  await page.keyboard.type('/image');
  const chooser = page.waitForEvent('filechooser');
  await menu(page).getByRole('option', { name: 'Image', exact: true }).click();
  await (await chooser).setFiles({ name: '본문.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAMgAAABkCAIAAABM5OhcAAABG0lEQVR4nO3SQQkAIADAQOMY0bCGsYRDkIMLsMfGXBuuG88L+JKxSBiLhLFIGIuEsUgYi4SxSBiLhLFIGIuEsUgYi4SxSBiLhLFIGIuEsUgYi4SxSBiLhLFIGIuEsUgYi4SxSBiLhLFIGIuEsUgYi4SxSBiLhLFIGIuEsUgYi4SxSBiLhLFIGIuEsUgYi4SxSBiLhLFIGIuEsUgYi4SxSBiLhLFIGIuEsUgYi4SxSBiLhLFIGIuEsUgYi4SxSBiLhLFIGIuEsUgYi4SxSBiLhLFIGIuEsUgYi4SxSBiLhLFIGIuEsUgYi4SxSBiLhLFIGIuEsUgYi4SxSBiLhLFIGIuEsUgYi4SxSBiLhLFIGIuEsUgYi4SxSBiLxAECev4+tKlsZQAAAABJRU5ErkJggg==', 'base64') });
  await editorOf(page).locator('img').dblclick();
  await expect(page.getByRole('dialog', { name: '본문.png' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: '본문.png' })).toHaveCount(0);
});

test('본문 이미지는 모서리를 끌어 크기를 바꾸고, 비율과 크기가 저장된다', async ({ page }) => {
  await openList(page, 'list', [{ title: '크기 조절' }]);
  await page.getByText('크기 조절').click();
  const ed = editorOf(page);
  await ed.click();
  await page.keyboard.type('/image');
  const chooser = page.waitForEvent('filechooser');
  await menu(page).getByRole('option', { name: 'Image', exact: true }).click();
  await (await chooser).setFiles({ name: '큰그림.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAMgAAABkCAIAAABM5OhcAAABG0lEQVR4nO3SQQkAIADAQOMY0bCGsYRDkIMLsMfGXBuuG88L+JKxSBiLhLFIGIuEsUgYi4SxSBiLhLFIGIuEsUgYi4SxSBiLhLFIGIuEsUgYi4SxSBiLhLFIGIuEsUgYi4SxSBiLhLFIGIuEsUgYi4SxSBiLhLFIGIuEsUgYi4SxSBiLhLFIGIuEsUgYi4SxSBiLhLFIGIuEsUgYi4SxSBiLhLFIGIuEsUgYi4SxSBiLhLFIGIuEsUgYi4SxSBiLhLFIGIuEsUgYi4SxSBiLhLFIGIuEsUgYi4SxSBiLhLFIGIuEsUgYi4SxSBiLhLFIGIuEsUgYi4SxSBiLhLFIGIuEsUgYi4SxSBiLhLFIGIuEsUgYi4SxSBiLxAECev4+tKlsZQAAAABJRU5ErkJggg==', 'base64') });
  const img = ed.locator('img');
  await expect(img).toBeVisible();
  await page.keyboard.type('뒷글'); // 이미지 선택을 푼다.
  await expect(ed.locator('[data-resize-handle]').first()).toBeHidden();
  await img.click();
  const handle = ed.locator('[data-resize-handle="bottom-right"]');
  await expect(handle).toBeVisible();
  const before = (await img.boundingBox())!;
  const grip = (await handle.boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + 120, grip.y + 60, { steps: 6 });
  await page.mouse.up();
  const after = (await img.boundingBox())!;
  expect(after.width).toBeGreaterThan(before.width + 50);
  expect(Math.abs(after.width / after.height - before.width / before.height)).toBeLessThan(0.05); // 비율 유지

  await page.getByLabel('Task title').click();
  await page.reload();
  const reloaded = (await ed.locator('img').boundingBox())!;
  expect(Math.abs(reloaded.width - after.width)).toBeLessThanOrEqual(2);
  await expect(ed.locator('[data-resize-handle]').first()).toBeHidden();
});

test('글을 고르면 목록·글 종류·색·서식·정렬·링크·더보기 도구가 뜨고, Comment는 선택한 글을 댓글에 인용한다', async ({ page }) => {
  await openList(page, 'list', [{ title: '선택 메뉴' }]);
  await page.getByText('선택 메뉴').click();
  const ed = editorOf(page);
  await ed.click();
  await page.keyboard.type('첫 줄 글');
  // 맨 끝의 빈 단락까지 잡히지 않게, 글자 수만큼만 왼쪽으로 고른다.
  await ed.press('ArrowLeft'); await page.keyboard.press('ArrowRight');
  for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowLeft');
  const bar = page.locator('.bubble');
  await expect(bar).toBeVisible();
  for (const name of ['Comment on selection', 'List', 'Text style', 'Text color', 'Bold', 'Italic', 'Underline', 'Strikethrough', 'Inline code', 'Align', 'Link', 'More'])
    await expect(bar.getByRole('button', { name, exact: true })).toBeVisible();
  await expect(bar.getByText('Improve')).toHaveCount(0); // AI와 Task 만들기는 넣지 않는다.

  await bar.getByRole('button', { name: 'Text style' }).click();
  await page.getByRole('menuitem', { name: 'Heading 2' }).click();
  await expect(ed.locator('h2')).toHaveText('첫 줄 글');
  await expect(bar.getByRole('button', { name: 'Text style' })).toHaveText('Heading 2');

  await bar.getByRole('button', { name: 'Text style' }).click();
  await page.getByRole('menuitem', { name: 'Normal text' }).click();
  await bar.getByRole('button', { name: 'List' }).click();
  await page.getByRole('menuitem', { name: 'Numbered list' }).click();
  await expect(ed.locator('ol li')).toHaveText('첫 줄 글');

  await bar.getByRole('button', { name: 'Text color' }).click();
  await page.getByRole('button', { name: 'Red text' }).click();
  expect(await ed.locator('ol li span').first().evaluate((el) => getComputedStyle(el).color)).toBe('rgb(217, 83, 79)');
  await bar.getByRole('button', { name: 'Text color' }).click();
  await page.getByRole('button', { name: 'Blue background' }).click();
  expect(await ed.locator('ol li span').first().evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(219, 234, 254)');

  await bar.getByRole('button', { name: 'Bold' }).click();
  await expect(bar.getByRole('button', { name: 'Bold' })).toHaveAttribute('aria-pressed', 'true');
  await bar.getByRole('button', { name: 'Align' }).click();
  await page.getByRole('menuitem', { name: 'Align center' }).click();
  await expect(ed.locator('ol li p')).toHaveCSS('text-align', 'center');

  await bar.getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Clear formatting' }).click();
  await expect(ed.locator('ol')).toHaveCount(0);
  await expect(ed.locator('strong, [style*="color"]')).toHaveCount(0);

  for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowLeft');
  await bar.getByRole('button', { name: 'Comment on selection' }).click();
  const composer = page.getByRole('textbox', { name: 'Write a comment' });
  await expect(composer.locator('blockquote')).toHaveText('첫 줄 글');
  await expect(page.getByRole('button', { name: 'Send comment' })).toBeEnabled();
});

test('주소에는 6자리 영문자·숫자 코드를 쓰고, 그 주소로 다시 열린다', async ({ page }) => {
  const { space, created } = await openList(page, 'list', [{ title: '주소 확인' }, { title: '다른 일' }]);
  const code = space.lists[0].code as string;
  expect(code).toMatch(/^(?=.*[a-z])[a-z0-9]{6}$/);
  await expect(page).toHaveURL(new RegExp(`/l/${code}/list$`));
  await page.getByText('주소 확인').click();
  await expect(page).toHaveURL(new RegExp(`/l/${code}/list\\?task=[a-z0-9]{6}$`));
  const taskCode = new URL(page.url()).searchParams.get('task')!;
  expect(taskCode).not.toMatch(/^\d+$/);

  // 같은 주소를 새로 열면(다른 탭처럼) 같은 리스트와 태스크가 열린다.
  const url = page.url();
  await page.goto('about:blank');
  await page.goto(url);
  await expect(page.getByLabel('Task title')).toHaveValue('주소 확인');

  // 닫고 탭을 바꿔도 리스트 코드 주소가 유지되고, 사이드바의 링크도 코드다.
  await page.keyboard.press('Escape');
  await page.getByRole('link', { name: 'Board' }).click();
  await expect(page).toHaveURL(new RegExp(`/l/${code}/board$`));
  await expect(page.locator(`.side-list a[href="/l/${code}/board"]`)).toHaveCount(1);
  await expect(page.locator('.side-list a[href*="/l/"]').evaluateAll((els) => els.every((el) => /^\/l\/[a-z0-9]{6}\/board$/.test(el.getAttribute('href')!)))).resolves.toBe(true);

  // 예전 숫자 주소와 존재하지 않는 코드
  await page.goto(`/l/${space.lists[0].id}/list`);
  await expect(page.locator('.row .title')).toHaveText(['주소 확인', '다른 일']);
  await page.goto('/l/zzzzz/list');
  await expect(page).toHaveURL(new RegExp('/l/[a-z0-9]{6}/list$')); // 없는 리스트는 첫 리스트로 보낸다.
  void created;
});

test('/ 메뉴는 상하좌우 방향키로 2열 배치를 따라 움직인다', async ({ page }) => {
  await openList(page, 'list', [{ title: '방향키' }]);
  await page.getByText('방향키').click();
  await editorOf(page).click();
  await page.keyboard.type('/');
  const on = menu(page).locator('[aria-selected="true"]');
  await expect(on).toHaveText(/Checklist/);
  await page.keyboard.press('ArrowRight');
  await expect(on).toHaveText(/Columns/);
  await page.keyboard.press('ArrowDown');
  await expect(on).toHaveText(/Toggle list/);
  await page.keyboard.press('ArrowLeft');
  await expect(on).toHaveText(/Banners/);
  await page.keyboard.press('ArrowUp');
  await expect(on).toHaveText(/Checklist/);
  await page.keyboard.press('ArrowUp'); // 맨 위에서 위로 가면 맨 아래 줄로 돌아간다.
  await expect(on).toHaveText(/Divider|Code block/);
  await page.keyboard.press('ArrowDown');
  await expect(on).toHaveText(/Checklist/);
  // 하위 목록: Columns → ↓로 내려가고 ←로 돌아온다.
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  const sub = page.getByRole('listbox', { name: 'Columns' });
  await expect(sub.locator('[aria-selected="true"]')).toHaveText(/2 Columns/);
  await page.keyboard.press('ArrowDown');
  await expect(sub.locator('[aria-selected="true"]')).toHaveText(/3 Columns/);
  await page.keyboard.press('ArrowLeft');
  await expect(menu(page)).toBeVisible();
});

/** 이미지 파일 하나를 담은 DataTransfer */
const imageTransfer = (page: Page, name: string) => page.evaluateHandle((fileName) => {
  const data = new DataTransfer();
  const bytes = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpjPQAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
  data.items.add(new File([bytes], fileName, { type: 'image/png' }));
  return data;
}, name);

/** 놓는 위치가 있어야 편집기가 받으므로 가운데 좌표를 함께 보낸다. */
async function dropOn(target: Locator, dataTransfer: Awaited<ReturnType<typeof imageTransfer>>) {
  const box = (await target.boundingBox())!;
  await target.dispatchEvent('drop', { dataTransfer, clientX: box.x + 20, clientY: box.y + 20 });
}

test('첨부 파일을 설명으로 끌어다 놓으면 첨부가 늘지 않고, 닫았다 열어도 이미지가 남는다', async ({ page }) => {
  const { created } = await openList(page, 'list', [{ title: '첨부 끌기' }]);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpjPQAAAABJRU5ErkJggg==', 'base64');
  expect((await page.request.post(`/api/tasks/${created[0].id}/attachments`, { multipart: { file: { name: 'receipt.png', mimeType: 'image/png', buffer: png } } })).status()).toBe(201);
  await page.reload();
  await page.getByText('첨부 끌기').click();
  const modal = page.getByRole('dialog', { name: '첨부 끌기' });
  const description = modal.getByRole('textbox', { name: 'Description' });
  const files = modal.getByRole('region', { name: 'Attachments' });
  // Chrome은 페이지 안의 이미지를 끌면 그 이미지를 파일로도 넘긴다. 같은 모양의 DataTransfer로 흉내 낸다.
  const transfer = await imageTransfer(page, 'receipt.png');
  await files.getByRole('img', { name: 'receipt.png' }).dispatchEvent('dragstart', { dataTransfer: transfer });
  await dropOn(description, transfer);
  await expect(description.getByRole('img', { name: 'receipt.png' })).toBeVisible();
  await modal.getByRole('button', { name: 'Close' }).click();
  await expect(modal).toHaveCount(0);
  await page.getByText('첨부 끌기').click();
  await expect(description.getByRole('img', { name: 'receipt.png' })).toBeVisible();
  await expect(files.locator('.file')).toHaveCount(1);
});

test('바깥의 이미지 파일을 설명에 놓으면 첨부되고, 닫았다 열어도 이미지가 남는다', async ({ page }) => {
  await openList(page, 'list', [{ title: '파일 놓기' }]);
  await page.getByText('파일 놓기').click();
  const modal = page.getByRole('dialog', { name: '파일 놓기' });
  const description = modal.getByRole('textbox', { name: 'Description' });
  await dropOn(description, await imageTransfer(page, 'outside.png'));
  await expect(description.getByRole('img', { name: 'outside.png' })).toBeVisible();
  await modal.getByRole('button', { name: 'Close' }).click();
  await expect(modal).toHaveCount(0);
  await page.getByText('파일 놓기').click();
  await expect(description.getByRole('img', { name: 'outside.png' })).toBeVisible();
});

test('편집기를 누르지 않고 바깥 파일 여러 개를 놓아도 모두 올라가고 원본 그대로 저장된다', async ({ page }) => {
  const { created } = await openList(page, 'list', [{ title: '여러 파일' }]);
  await page.getByText('여러 파일').click();
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpjPQAAAABJRU5ErkJggg==';
  const transfer = await page.evaluateHandle((base64) => {
    const data = new DataTransfer();
    data.items.add(new File([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], '영수증.png', { type: 'image/png' }));
    data.items.add(new File(['안녕하세요'], '메모.txt', { type: 'text/plain' }));
    return data;
  }, png);
  const description = page.getByRole('dialog', { name: '여러 파일' }).getByRole('textbox', { name: 'Description' });
  await dropOn(description, transfer);
  await expect(description.getByRole('img', { name: '영수증.png' })).toBeVisible();
  await expect(description.getByRole('link', { name: '메모.txt' })).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await page.reload();
  await page.getByText('여러 파일').click();
  await expect(description.getByRole('img', { name: '영수증.png' })).toBeVisible();
  await expect(description.getByRole('link', { name: '메모.txt' })).toBeVisible();
  const { attachments } = await (await page.request.get(`/api/tasks/${created[0].id}`)).json();
  expect(attachments.map((a: any) => a.name).sort()).toEqual(['메모.txt', '영수증.png']);
  const download = async (name: string) => (await page.request.get(`/api/attachments/${attachments.find((a: any) => a.name === name).id}`)).body();
  const [image, memo] = [await download('영수증.png'), await download('메모.txt')];
  expect(image.toString('base64')).toBe(png);
  expect(memo.toString('utf8')).toBe('안녕하세요');
});

test('댓글 상자의 여백이나 안내 문구를 눌러도 글을 쓸 수 있다', async ({ page }) => {
  await openList(page, 'list', [{ title: '여백' }]);
  await page.getByText('여백').click();
  const box = page.getByRole('textbox', { name: 'Write a comment' });
  const composer = page.locator('.composer');
  await composer.click({ position: { x: 4, y: 4 } });
  await expect(box).toBeFocused();
  await page.keyboard.type('위쪽');
  await page.getByLabel('Task title').click();
  await composer.getByText('to send').click();
  await page.keyboard.type(' 아래쪽');
  await expect(box).toHaveText('위쪽 아래쪽');
});

test('mermaid 코드 블록을 차트로 그리고, 누르면 코드를 고치며, 댓글에서는 크게 본다', async ({ page }) => {
  const chart = (code: string) => JSON.stringify({ type: 'doc', content: [
    { type: 'paragraph', content: [{ type: 'text', text: '처리 흐름' }] },
    { type: 'codeBlock', attrs: { language: 'mermaid' }, content: [{ type: 'text', text: code }] },
  ] });
  const flow = 'flowchart TD\n  A[주문 접수] --> B{결제 확인}\n  B -->|성공| C[배송 시작]\n  B -->|실패| D[다시 결제]';
  const { created } = await openList(page, 'list', [{ title: '차트', description: chart(flow) }]);
  for (const body of [chart(flow), chart('flowchart TD\n  A[')]) await page.request.post(`/api/tasks/${created[0].id}/comments`, { data: { body } });
  await page.getByText('차트').click();

  // 설명: 차트만 보이고, 누르면 코드가 나타나 고친 대로 다시 그린다.
  const image = editorOf(page).getByRole('img', { name: 'Mermaid chart' });
  await expect(image).toBeVisible();
  expect(await image.evaluate((el: HTMLImageElement) => el.decode().then(() => el.naturalWidth))).toBeGreaterThan(100);
  const source = editorOf(page).locator('pre');
  await expect(source).toBeHidden();
  const before = await image.getAttribute('src');
  await image.click();
  await expect(source).toBeVisible();
  for (let i = 0; i < 3; i += 1) await page.keyboard.press('ArrowDown');
  await page.keyboard.type('  C --> E[끝]\n');
  await expect(image).not.toHaveAttribute('src', before!);
  await page.getByLabel('Task title').click();
  await expect(source).toBeHidden();
  await expect.poll(async () => (await (await page.request.get(`/api/tasks/${created[0].id}`)).json()).description).toContain('E[끝]');

  // 댓글: 누르면 크게 보고, 그릴 수 없으면 까닭과 코드를 보여 준다.
  const comments = page.locator('.comment');
  await comments.first().getByRole('img', { name: 'Mermaid chart' }).click();
  await expect(page.getByRole('dialog', { name: 'Mermaid chart' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(comments.last()).toContainText('This chart cannot be drawn.');
  await expect(comments.last().locator('pre')).toBeVisible();
});
