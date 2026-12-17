import { expect, test, type Page } from '@playwright/test';

async function openDocs(page: Page) {
  const run = Math.random().toString(36).slice(2, 8);
  expect((await page.request.post('/api/auth/register', { data: { email: `${run}@e2e.dev`, password: 'password1', name: `Tester ${run}` } })).status()).toBe(201);
  await page.goto('/docs');
  await expect(page.getByRole('navigation', { name: 'Docs' })).toBeVisible();
}
const nav = (page: Page) => page.getByRole('navigation', { name: 'Docs' });
const item = (page: Page, title: string) => nav(page).locator('.doc-link', { hasText: title });
const body = (page: Page) => page.getByRole('textbox', { name: 'Page content' });

async function newPage(page: Page, menu = 'Empty page') {
  await nav(page).getByRole('button', { name: 'New page' }).click();
  await page.getByRole('button', { name: menu }).click();
}

test('Docs 메뉴가 Space와 따로 활성화되고 첫 화면을 보여 준다', async ({ page }) => {
  await openDocs(page);
  const rail = page.locator('.rail');
  await expect(rail.getByRole('link', { name: 'Docs' })).toHaveClass(/on/);
  await expect(rail.getByRole('link', { name: 'Space' })).not.toHaveClass(/on/);
  await expect(page.getByText('No pages yet.')).toBeVisible();
  await rail.getByRole('link', { name: 'Space' }).click();
  await expect(page.getByRole('navigation', { name: 'Docs' })).toHaveCount(0);
});

test('페이지를 만들어 쓰면 저장되어 새로고침해도 남고, 하위 페이지와 휴지통이 동작한다', async ({ page }) => {
  await openDocs(page);
  await newPage(page);
  await page.getByLabel('Page title').fill('회의록');
  await body(page).click();
  await page.keyboard.type('첫 문장');
  await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible();
  await expect(item(page, '회의록')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Page title')).toHaveValue('회의록');
  await expect(body(page)).toContainText('첫 문장');

  await nav(page).getByRole('button', { name: 'New subpage in 회의록', exact: true }).click();
  await expect(page.locator('.doc-crumbs')).toContainText('회의록 ');
  await expect(page.getByLabel('Page title')).toHaveValue('');
  await page.getByLabel('Page title').fill('안건');
  await expect(page.locator('.doc-crumbs')).toContainText('회의록');
  await expect(item(page, '안건')).toBeVisible();

  await nav(page).getByRole('button', { name: 'Page menu: 안건', exact: true }).click();
  await page.getByRole('button', { name: 'Move to trash' }).click();
  await expect(item(page, '안건')).toHaveCount(0);
  await nav(page).getByRole('button', { name: 'Trash', exact: true }).click();
  await page.getByRole('dialog', { name: 'Trash' }).getByRole('button', { name: 'Restore' }).click();
  await page.keyboard.press('Escape');
  await expect(nav(page).getByRole('button', { name: /^(Expand|Collapse) 회의록$/ })).toBeVisible();
  await expect(item(page, '안건')).toBeVisible();
});

test('템플릿으로 만들고, 검색은 제목·본문·한글 초성으로 찾는다', async ({ page }) => {
  await openDocs(page);
  await newPage(page, 'Meeting notes');
  await expect(page.getByLabel('Page title')).toHaveValue('Meeting notes');
  await expect(body(page)).toContainText('Action items');
  await page.getByLabel('Page title').fill('스마트 스토어 기획');
  await expect(item(page, '스마트 스토어 기획')).toBeVisible();

  await nav(page).getByRole('button', { name: /Search/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Search Docs' });
  await dialog.getByLabel('Search').fill('ㅅㅁㅌ');
  await expect(dialog.getByRole('option', { name: /스마트 스토어 기획/ })).toBeVisible();
  await dialog.getByLabel('Search').fill('Action items');
  await expect(dialog.getByRole('option', { name: /스마트 스토어 기획/ })).toBeVisible();
  await dialog.getByLabel('Search').press('Enter');
  await expect(page.getByLabel('Page title')).toHaveValue('스마트 스토어 기획');
});

test('데이터베이스: 행을 더하고 속성을 고치며 필터·보드·캘린더 보기로 본다', async ({ page }) => {
  await openDocs(page);
  await newPage(page, 'Database');
  await page.getByLabel('Page title').fill('작업표');
  await expect(page.getByRole('tab', { name: 'Table' })).toBeVisible();
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await page.getByRole('button', { name: 'New', exact: true }).click();
  const titles = page.getByRole('textbox', { name: 'Title', exact: true });
  await expect(titles).toHaveCount(2);
  await titles.nth(0).fill('로그인');
  await titles.nth(0).press('Enter');
  await titles.nth(1).fill('결제');
  await titles.nth(1).press('Enter');
  await page.getByRole('combobox', { name: 'Status' }).nth(1).selectOption({ label: 'Done' });

  await page.getByRole('button', { name: 'Filter' }).click();
  await page.getByRole('button', { name: 'Add filter' }).click();
  await page.getByLabel('Value').fill('결');
  await page.keyboard.press('Escape');
  await expect(titles).toHaveCount(1);
  await expect(titles).toHaveValue('결제');
  await page.getByRole('button', { name: 'Filter' }).click();
  await page.getByRole('button', { name: 'Delete filter' }).click();
  await page.keyboard.press('Escape');
  await expect(titles).toHaveCount(2);

  await page.getByRole('button', { name: 'Add view' }).click();
  await page.getByRole('button', { name: 'Board' }).click();
  await expect(page.getByRole('group', { name: 'Done' }).getByText('결제')).toBeVisible();
  await expect(page.getByRole('group', { name: 'No Status' }).getByText('로그인')).toBeVisible();

  await page.getByRole('button', { name: 'Add view' }).click();
  await page.getByRole('button', { name: 'Calendar' }).click();
  await page.getByRole('button', { name: /^Add on / }).first().click({ force: true });
  await expect(page.locator('.db-cal-chip')).toHaveCount(1);

  // 행은 자기 페이지를 가지고, 속성 패널과 본문을 함께 보여 준다.
  await page.getByRole('tab', { name: 'Table' }).click();
  await page.getByRole('button', { name: 'Open 로그인' }).click();
  await expect(page.getByRole('complementary', { name: 'Row preview' })).toBeVisible();
  await page.getByRole('link', { name: 'Open as page' }).click();
  await expect(page.locator('.peek')).toHaveCount(0);
  await expect(page.getByLabel('Page title')).toHaveValue('로그인');
  await expect(page.locator('.props-panel').first()).toContainText('Status');
  await body(page).click();
  await page.keyboard.type('행 본문');
  await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible();
});

test('아이콘과 커버: 이모지 검색·올린 이미지·갤러리로 정하고 지울 수 있다', async ({ page }) => {
  await openDocs(page);
  await newPage(page);
  await page.getByRole('button', { name: 'Add icon' }).click();
  await page.getByLabel('Search emoji').fill('로켓');
  await page.getByRole('button', { name: '🚀' }).click();
  await expect(page.getByRole('button', { name: 'Change icon' })).toHaveText('🚀');
  await expect(item(page, '🚀')).toHaveCount(1);

  await page.getByRole('button', { name: 'Add cover' }).click();
  await page.getByRole('button', { name: 'Cover aurora' }).click();
  await expect(page.locator('.doc-cover')).toBeVisible();
  await page.locator('.doc-cover').hover();
  await page.getByRole('button', { name: 'Change cover' }).click();
  await page.getByRole('tab', { name: 'Upload' }).click();
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
  await page.getByLabel('Image file').setInputFiles({ name: 'c.png', mimeType: 'image/png', buffer: png });
  await expect(page.locator('.doc-cover')).toHaveCSS('background-image', /\/api\/docs\/files\//);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Change icon' })).toHaveText('🚀');
  await expect(page.locator('.doc-cover')).toHaveCSS('background-image', /\/api\/docs\/files\//);

  await page.locator('.doc-cover').hover();
  await page.getByRole('button', { name: 'Remove' }).click();
  await expect(page.locator('.doc-cover')).toHaveCount(0);
  await page.getByRole('button', { name: 'Change icon' }).click();
  await page.getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByRole('button', { name: 'Add icon' })).toBeVisible();
});

test('선 아이콘: 한글·영어로 찾고 색을 골라 정하며 새로고침해도 남는다', async ({ page }) => {
  await openDocs(page);
  await newPage(page);
  await page.getByRole('button', { name: 'Add icon' }).click();
  await page.getByRole('tab', { name: 'Icons' }).click();
  await page.getByLabel('Search icons').fill('로켓');
  await expect(page.getByRole('button', { name: 'rocket', exact: true })).toBeVisible();
  await page.getByLabel('Search icons').fill('calendar');
  await page.getByRole('radio', { name: 'Blue' }).click();
  await page.getByRole('button', { name: 'calendar', exact: true }).click();
  const icon = page.getByRole('button', { name: 'Change icon' });
  await expect(icon.locator('svg')).toBeVisible();
  await expect(icon.locator('svg')).toHaveAttribute('stroke', '#337ea9');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Change icon' }).locator('svg')).toHaveAttribute('stroke', '#337ea9');
  await page.getByRole('button', { name: 'Change icon' }).click();
  await page.getByRole('tab', { name: 'Icons' }).click();
  await expect(page.getByText('Recent')).toBeVisible();
});

async function seedDb(page: Page) {
  const post = async (data: object) => {
    const res = await page.request.post('/api/docs/pages', { data });
    expect(res.status()).toBe(201);
    return res.json();
  };
  const db = await post({
    kind: 'database', title: '상품',
    db: {
      props: [
        { id: 'st', name: 'Stage', type: 'status', options: [{ id: 'a', name: 'Todo', color: 'gray' }, { id: 'b', name: 'Done', color: 'green' }] },
        { id: 'price', name: 'Price', type: 'number' },
        { id: 'qty', name: 'Qty', type: 'number' },
        { id: 'total', name: 'Total', type: 'formula', formula: 'prop("Price") * prop("Qty")' },
        { id: 'when', name: 'When', type: 'date' },
        { id: 'go', name: 'Finish', type: 'button', label: 'Finish', actions: [{ kind: 'set', prop: 'st', value: 'b' }] },
      ],
      views: [{ id: 'v1', name: 'Table', type: 'table' }],
    },
  });
  const rows = [
    await post({ parentId: db.id, title: '사과', props: { st: 'a', price: 10, qty: 3, when: { start: '2026-12-10', end: '2026-12-12' } }, content: JSON.stringify({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '아주 달고 맛있는 사과' }] }] }) }),
    await post({ parentId: db.id, title: '배', props: { st: 'b', price: 20, qty: 2 } }),
  ];
  return { db, rows, post };
}

test('데이터베이스: 수식·버튼·그룹·계산 줄이 동작한다', async ({ page }) => {
  await openDocs(page);
  const { db } = await seedDb(page);
  await page.goto(`/docs/${db.code}`);
  const row = (title: string) => page.getByRole('row').filter({ has: page.getByRole('textbox', { name: 'Title', exact: true }) }).filter({ hasText: '' }).filter({ has: page.locator(`input[value="${title}"]`) });
  await expect(row('사과')).toContainText('30');
  await expect(row('배')).toContainText('40');

  await row('사과').getByRole('button', { name: 'Finish' }).click();
  await expect(row('사과').getByRole('combobox', { name: 'Stage' })).toHaveValue('b');

  await page.getByRole('button', { name: 'Calculate Price' }).click();
  await page.getByRole('button', { name: 'Sum' }).click();
  await expect(page.locator('tfoot')).toContainText('30');

  await page.getByRole('button', { name: 'Group', exact: false }).click();
  await page.getByRole('button', { name: 'Stage', exact: true }).click();
  await expect(page.getByRole('button', { name: /Done/ }).first()).toBeVisible();
  await page.getByRole('button', { name: /Done/ }).first().click();
  await expect(row('배')).toHaveCount(0);
});

test('데이터베이스: 타임라인·차트·폼·피드 보기', async ({ page }) => {
  await openDocs(page);
  const { db } = await seedDb(page);
  await page.goto(`/docs/${db.code}`);
  const addView = async (name: string) => { await page.getByRole('button', { name: 'Add view' }).click(); await page.getByRole('button', { name, exact: true }).click(); };

  await addView('Timeline');
  await expect(page.getByRole('button', { name: 'Bar 사과' })).toBeVisible();

  await addView('Chart');
  await expect(page.getByRole('img', { name: 'Bar chart' })).toBeVisible();
  await page.getByRole('button', { name: 'Chart settings' }).click();
  await page.getByLabel('Chart type').selectOption('pie');
  await expect(page.getByRole('img', { name: 'Pie chart' })).toBeVisible();
  await page.keyboard.press('Escape');

  await addView('Feed');
  await expect(page.getByText('아주 달고 맛있는 사과')).toBeVisible();

  await addView('Form');
  await page.locator('.form-field input.input').first().fill('포도');
  await page.getByRole('button', { name: 'Submit' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Submitted' })).toBeVisible();
  await page.getByRole('tab', { name: 'Feed' }).click();
  await expect(page.getByRole('heading', { name: /포도/ })).toBeVisible();
});

test('데이터베이스: 관계·롤업, 하위 항목·의존성, CSV 가져오기와 병합', async ({ page }) => {
  await openDocs(page);
  const { db, rows, post } = await seedDb(page);
  const orders = await post({
    kind: 'database', title: '주문',
    db: {
      props: [
        { id: 'items', name: 'Items', type: 'relation', target: db.id },
        { id: 'sum', name: 'Sum price', type: 'rollup', via: 'items', of: 'price', agg: 'sum' },
      ],
      views: [{ id: 'o1', name: 'Table', type: 'table' }],
    },
  });
  await post({ parentId: orders.id, title: '주문1', props: { items: [rows[0].id, rows[1].id] } });
  await page.goto(`/docs/${orders.code}`);
  await expect(page.getByRole('row').filter({ has: page.locator('input[value="주문1"]') })).toContainText('30');

  // 하위 항목과 의존성
  await page.goto(`/docs/${db.code}`);
  await page.getByRole('button', { name: 'Add sub-item to 사과' }).click({ force: true });
  await expect(page.locator('input[value=""][aria-label="Title"]')).toHaveCount(1);
  await page.getByRole('button', { name: 'Open 사과' }).click();
  await page.getByRole('link', { name: 'Open as page' }).click();
  await page.getByRole('button', { name: 'Blocked by' }).click();
  await page.getByLabel('배').click();
  await page.keyboard.press('Escape');
  await page.goto(`/docs/${db.code}`);
  await expect(page.getByText('Blocked · 1')).toHaveCount(0); // 배는 Done이라 막지 않는다

  // CSV 가져오기: 제목이 같으면 병합, 아니면 추가
  await page.getByRole('button', { name: 'Import CSV' }).click();
  const csv = 'Title,Price,Qty,Note\n사과,50,1,신선\n수박,7,9,큼\n';
  await page.getByLabel('CSV file').setInputFiles({ name: 'p.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await page.getByRole('button', { name: 'Merge by Title' }).click();
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: '1 added, 1 updated' })).toBeVisible();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.locator('input[value="수박"]')).toBeVisible();
  const apple = page.getByRole('row').filter({ has: page.locator('input[value="사과"]') });
  await expect(apple).toContainText('50');
  await expect(page.getByRole('columnheader', { name: 'Note' })).toBeVisible();
});

test('연결된 보기: 페이지 안에 데이터베이스를 넣어 보고, 새로고침해도 남는다', async ({ page }) => {
  await openDocs(page);
  const { db, post } = await seedDb(page);
  const host = await post({ title: '대시보드' });
  await page.goto(`/docs/${host.code}`);
  await body(page).click();
  await page.keyboard.type('/linked');
  await page.getByRole('option', { name: /Linked view of database/ }).click();
  await page.getByLabel('Linked database').selectOption(String(db.id));
  await expect(page.locator('.linked-db').locator('input[value="사과"]')).toBeVisible();
  await page.locator('.linked-db').getByRole('button', { name: 'Add view' }).click();
  await page.getByRole('button', { name: 'Chart', exact: true }).click();
  await expect.poll(async () => (await (await page.request.get(`/api/docs/pages/${host.id}`)).json()).content).toMatch(/"viewId":"[^"]+"/);
  await page.reload();
  await expect(page.locator('.linked-db').getByRole('img', { name: 'Bar chart' })).toBeVisible();
});
