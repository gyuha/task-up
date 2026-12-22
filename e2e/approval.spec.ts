import { expect, test, type Browser } from '@playwright/test';
import { openList } from './helpers';

const sidebarSettings = (page: import('@playwright/test').Page) => page.locator('.rail').getByRole('link', { name: 'Settings' });

async function guestContext(browser: Browser) {
  const context = await browser.newContext({ baseURL: 'http://127.0.0.1:5311', viewport: { width: 1440, height: 900 }, locale: 'en-US' });
  return { context, page: await context.newPage() };
}

test('가입 신청은 관리자가 승인해야 쓸 수 있고, 막으면 바로 쫓겨난다', async ({ page, browser }) => {
  const run = Math.random().toString(36).slice(2, 8);
  const email = `${run}@new.dev`;
  const name = `Newbie ${run}`;
  await page.request.post('/api/auth/login', { data: { email: 'admin@e2e.dev', password: 'password1' } });
  const setApproval = (requireApproval: boolean) => page.request.patch('/api/settings', { data: { requireApproval } });
  try {
    await page.goto('/settings/general');
    const toggle = page.getByLabel(/Require admin approval/);
    await expect(toggle).not.toBeChecked();
    await toggle.click();
    await expect(toggle).toBeChecked();
    expect((await (await page.request.get('/api/settings')).json()).requireApproval).toBe(true);

    const guest = await guestContext(browser);
    const g = guest.page;
    await g.goto('/');
    await g.getByRole('button', { name: "Don't have an account? Sign up" }).click();
    await g.getByLabel('Full name').fill(name);
    await g.getByLabel('Email').fill(email);
    await g.getByLabel('Password').fill('password1');
    await g.getByRole('button', { name: 'Sign up' }).click();
    await expect(g.getByRole('status')).toContainText('waiting for admin approval');
    await g.getByRole('button', { name: 'Back to log in' }).click();
    await g.getByLabel('Email').fill(email);
    await g.getByLabel('Password').fill('password1');
    await g.getByRole('button', { name: 'Log in' }).click();
    await expect(g.getByRole('alert')).toContainText('waiting for admin approval');

    await page.goto('/settings/people');
    await expect(page.getByRole('link', { name: /People/ }).getByLabel(/waiting/)).toBeVisible();
    const waiting = page.getByRole('region', { name: 'Waiting for approval' });
    await expect(waiting.getByRole('row', { name: new RegExp(name) })).toBeVisible();
    await page.getByRole('button', { name: `Approve ${name}` }).click();
    await expect(waiting).toHaveCount(0);
    const row = page.getByRole('region', { name: 'Members' }).getByRole('row', { name: new RegExp(name) });
    await expect(row.getByLabel(`Role of ${name}`)).toHaveValue('member');

    await g.getByRole('button', { name: 'Log in' }).click();
    await expect(sidebarSettings(g)).toBeVisible();
    await sidebarSettings(g).click();
    await expect(g.getByRole('heading', { name: 'Workspace Settings' })).toBeVisible();
    await expect(g.getByLabel(/Require admin approval/)).toBeDisabled();
    await g.getByRole('link', { name: 'People' }).click();
    await expect(g.getByText('Only admins can manage people.')).toBeVisible();

    await page.getByRole('button', { name: `Disable ${name}` }).click();
    await expect(row).toContainText('Disabled');
    await g.reload();
    await expect(g.getByRole('button', { name: 'Log in' })).toBeVisible();
    await g.getByLabel('Email').fill(email);
    await g.getByLabel('Password').fill('password1');
    await g.getByRole('button', { name: 'Log in' }).click();
    await expect(g.getByRole('alert')).toContainText('disabled');
    await page.getByRole('button', { name: `Enable ${name}` }).click();
    await expect(row).toContainText('Active');
    await g.getByRole('button', { name: 'Log in' }).click();
    await expect(g.getByRole('heading', { name: 'People' })).toBeVisible();
    await guest.context.close();

    await page.getByRole('searchbox', { name: 'Search people' }).fill('zzzz-none');
    await expect(row).toHaveCount(0);
  } finally {
    await setApproval(false);
  }
});

test('거절하면 신청이 사라진다', async ({ page, browser }) => {
  const run = Math.random().toString(36).slice(2, 8);
  await page.request.post('/api/auth/login', { data: { email: 'admin@e2e.dev', password: 'password1' } });
  await page.request.patch('/api/settings', { data: { requireApproval: true } });
  try {
    const anon = await guestContext(browser);
    expect((await anon.page.request.post('/api/auth/register', { data: { email: `${run}@no.dev`, password: 'password1', name: `Reject ${run}` } })).status()).toBe(201);
    await anon.context.close();
    await page.goto('/settings/people');
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: `Reject Reject ${run}` }).click();
    await expect(page.getByRole('row', { name: new RegExp(`Reject ${run}`) })).toHaveCount(0);
  } finally {
    await page.request.patch('/api/settings', { data: { requireApproval: false } });
  }
});

test('설정: 내 정보와 비밀번호, Space의 태그를 관리한다', async ({ page }) => {
  const { me, space } = await openList(page, 'list');
  await sidebarSettings(page).click();
  await page.getByRole('link', { name: 'Preferences' }).click();
  const nameInput = page.getByLabel('Name', { exact: true });
  await nameInput.fill('Renamed Person');
  await nameInput.press('Enter');
  await expect.poll(async () => (await (await page.request.get('/api/auth/me')).json()).name).toBe('Renamed Person');
  await page.getByRole('radio', { name: '#e5484d' }).click();
  await expect.poll(async () => (await (await page.request.get('/api/auth/me')).json()).color).toBe('#e5484d');
  await page.getByLabel('Current password').fill('wrong-password');
  await page.getByLabel('New password').fill('password2');
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByLabel('Current password').fill('password1');
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByText(/Password changed/)).toBeVisible();
  expect((await page.request.post('/api/auth/login', { data: { email: me.email, password: 'password2' } })).status()).toBe(200);

  await page.getByRole('link', { name: 'Spaces' }).click();
  await page.getByRole('region', { name: space.name }).getByRole('button', { name: `Settings of ${space.name}` }).click();
  const card = page.getByRole('dialog', { name: `Settings of ${space.name}` });
  await card.getByRole('tab', { name: 'Tags' }).click();
  await card.getByLabel(`New tag in ${space.name}`).fill('urgent');
  await card.getByRole('button', { name: `Add tag to ${space.name}` }).click();
  const tag = card.getByLabel('Name of tag urgent');
  await expect(tag).toBeVisible();
  await tag.fill('blocker');
  await tag.press('Enter');
  await expect(card.getByLabel('Name of tag blocker')).toBeVisible();
  page.once('dialog', (d) => d.accept());
  await card.getByRole('button', { name: 'Delete tag blocker' }).click();
  await expect(card.getByLabel('Name of tag blocker')).toHaveCount(0);
  await card.getByRole('tab', { name: 'Statuses & fields' }).click();
  await card.getByRole('button', { name: `Edit statuses of ${space.name}` }).click();
  await expect(page.getByRole('dialog', { name: `Statuses in ${space.name}` })).toBeVisible();
  await page.keyboard.press('Escape');
  await card.getByRole('button', { name: `Edit fields of ${space.name}` }).click();
  await expect(page.getByRole('dialog', { name: `Fields in ${space.name}` })).toBeVisible();
  await page.keyboard.press('Escape');
  await card.getByRole('button', { name: 'Close' }).click();
  await page.locator('.rail').getByRole('link', { name: 'Space' }).click();
  await expect(page.getByRole('navigation', { name: 'Views' })).toBeVisible();
});
