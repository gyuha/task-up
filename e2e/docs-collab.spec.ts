import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';

/** 새 페이지 하나를 만들고 두 사람이 함께 연다. Docs는 모두가 같은 문서를 쓴다. */
async function openTogether(page: Page, browser: Browser, blocks: object[]) {
  const run = Math.random().toString(36).slice(2, 8);
  const title = `Together ${run}`;
  await page.request.post('/api/auth/register', { data: { email: `${run}@e2e.dev`, password: 'password1', name: `Ann ${run}` } });
  const { content } = await (await page.request.get('/api/docs/document')).json();
  const doc = content ? JSON.parse(content) : { home: `p_${run}`, pages: [] };
  doc.pages.push({ id: `p_${run}`, title, icon: '', parent: null, blocks: blocks.map((b, i) => ({ id: `${run}${i}`, ...b })) });
  expect((await page.request.put('/api/docs/document', { data: { content: JSON.stringify(doc) } })).status()).toBe(200);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', baseURL: test.info().project.use.baseURL });
  // setOffline은 이미 열린 WebSocket을 끊지 않으므로, 끊고 막을 수 있게 해 둔다.
  await context.addInitScript(() => {
    const w = window as any;
    w.sockets = [];
    w.WebSocket = class extends WebSocket { constructor(url: string) { super(w.down ? 'ws://127.0.0.1:1' : url); w.sockets.push(this); } };
  });
  const other = await context.newPage();
  await other.request.post('/api/auth/register', { data: { email: `${run}b@e2e.dev`, password: 'password1', name: `Bo ${run}` } });
  for (const p of [page, other]) {
    await p.goto('/docs');
    await p.locator('.of-sidebar, aside').getByText(title).first().click();
    await expect(p.locator('.of-page-title')).toHaveValue(title);
  }
  return { other, context, run };
}
const block = (page: Page, i: number) => page.locator('.of-editable').nth(i);
/** macOS에서는 Home·End가 화면을 스크롤하므로 커서를 직접 놓는다. */
const put = (field: Locator, at: 'start' | 'end', from = 0) => field.evaluate((el, { at, from }) => {
  (el as HTMLElement).focus();
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    const i = at === 'start' ? from : el.value.length;
    el.setSelectionRange(i, i);
  } else if (at === 'start') getSelection()!.collapse(from ? el.firstChild : el, from);
  else { getSelection()!.selectAllChildren(el); getSelection()!.collapseToEnd(); }
}, { at, from });
const caret = (page: Page) => page.locator('.of-caret');

test('같은 문단을 함께 쓰면 글자가 합쳐지고, 상대 커서가 이름과 함께 보인다', async ({ page, browser }) => {
  const { other, context, run } = await openTogether(page, browser, [{ type: 'p', html: 'middle' }, { type: 'p', html: 'second' }]);
  await put(block(page, 0), 'start');
  await put(block(other, 0), 'end');
  await expect(caret(page)).toHaveText(`Bo ${run}`);
  await expect(caret(other)).toHaveText(`Ann ${run}`);

  await Promise.all([page.keyboard.type('AAAA BBBB ', { delay: 25 }), other.keyboard.type(' CCCC DDDD', { delay: 25 })]);
  for (const p of [page, other]) await expect(block(p, 0)).toHaveText('AAAA BBBB middle CCCC DDDD');

  // 상대 커서는 상대가 쓴 글자 끝에 놓인다.
  const end = await block(page, 0).evaluate((el) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect().right; });
  await expect.poll(async () => Math.abs((await caret(page).boundingBox())!.x - end)).toBeLessThan(3);

  // 옆 블록을 넣고 지워도 상대가 쓰던 자리는 그대로다.
  await block(page, 0).press('Enter');
  await expect(block(page, 1)).toBeFocused();
  await page.keyboard.type('between');
  await other.keyboard.type('!');
  for (const p of [page, other]) await expect(p.locator('.of-editable')).toHaveText(['AAAA BBBB middle CCCC DDDD!', 'between', 'second']);

  // 되돌리기는 내가 한 것만 되돌린다.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(block(other, 0)).toHaveText('AAAA BBBB middle CCCC DDDD!');
  await expect(block(other, 1)).not.toHaveText('between');

  await context.close();
  await expect(caret(page)).toHaveCount(0);
  await expect(page.locator('.of-status')).toHaveClass(/saved/);
  await page.reload();
  await page.getByText(`Together ${run}`).first().click();
  await expect(block(page, 0)).toHaveText('AAAA BBBB middle CCCC DDDD!');
});

test('한글을 조합하는 중에 남이 앞뒤를 고쳐도 조합이 끊기지 않고 제자리에 들어간다', async ({ page, browser }) => {
  const { other, context } = await openTogether(page, browser, [{ type: 'p', html: '[]' }]);
  await put(block(page, 0), 'start', 1);
  const cdp = await page.context().newCDPSession(page);
  const compose = (text: string) => cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
  await compose('ㅎ');
  await expect(block(other, 0)).toHaveText('[ㅎ]');
  await put(block(other, 0), 'start');
  await other.keyboard.type('front ');
  await put(block(other, 0), 'end');
  await other.keyboard.type(' back');
  await compose('하');
  await compose('한');
  await expect(block(other, 0)).toHaveText('front [한] back');
  await cdp.send('Input.insertText', { text: '한' });
  await page.keyboard.type('g');
  for (const p of [page, other]) await expect(block(p, 0)).toHaveText('front [한g] back');
  await context.close();
});

test('제목, 표의 칸, 코드를 함께 고친다', async ({ page, browser }) => {
  const { other, context, run } = await openTogether(page, browser, [
    { type: 'table', rows: [['a', 'b'], ['c', 'd']] }, { type: 'code', text: 'let x;', lang: 'typescript' },
  ]);
  const cell = (p: Page, i: number) => p.locator('.of-b-table input').nth(i);
  await put(cell(page, 3), 'end');
  await cell(other, 0).click();
  await expect(caret(other)).toHaveText(`Ann ${run}`);
  // 위에 줄이 끼어들어도 쓰던 칸에 이어 쓴다.
  await cell(other, 0).click({ button: 'right' });
  await other.locator('.of-popover .of-menu-item', { hasText: '↑' }).click();
  await expect(page.locator('.of-b-table tr')).toHaveCount(3);
  await page.keyboard.type('ay');
  await expect(cell(other, 5)).toHaveValue('day');

  await put(page.locator('.of-page-title'), 'end');
  await page.keyboard.type(' plan');
  await expect(other.locator('.of-page-title')).toHaveValue(`Together ${run} plan`);
  await put(page.locator('.of-b-code textarea'), 'end');
  await put(other.locator('.of-b-code textarea'), 'start');
  await Promise.all([page.keyboard.type(' // end'), other.keyboard.type('/* go */ ')]);
  for (const p of [page, other]) await expect(p.locator('.of-b-code textarea')).toHaveValue('/* go */ let x; // end');
  await context.close();
});

test('연결이 끊긴 동안 쓰고 지운 것도 다시 이어지면 합쳐진다', async ({ page, browser }) => {
  const { other, context } = await openTogether(page, browser, [{ type: 'p', html: 'one' }, { type: 'p', html: 'two' }, { type: 'p', html: 'three' }]);
  const status = other.locator('.of-status');
  const cut = () => other.evaluate(() => { const w = window as any; w.down = true; w.sockets.forEach((s: WebSocket) => s.close()); });
  const restore = () => other.evaluate(() => { (window as any).down = false; });
  await cut();
  await expect(status).toHaveClass(/error/);
  await put(block(other, 0), 'end');
  await other.keyboard.type(' offline');
  await put(block(page, 0), 'start');
  await page.keyboard.type('online ');
  await expect(block(other, 0)).toHaveText('one offline');
  await restore();
  for (const p of [page, other]) await expect(p.locator('.of-editable')).toHaveText(['online one offline', 'two', 'three'], { timeout: 20_000 });
  await expect(status).toHaveClass(/saved/);

  await cut();
  await expect(status).toHaveClass(/error/);
  await put(block(other, 2), 'end');
  await other.keyboard.press('Backspace');
  await restore();
  await expect(block(page, 2)).toHaveText('thre', { timeout: 20_000 });
  await context.close();
});
