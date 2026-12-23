import { expect, test } from '@playwright/test';

test('설치할 수 있고, 연결이 없으면 안내 화면을 보여 준 뒤 이어지면 다시 연다', async ({ page, context }) => {
  await page.goto('/');
  const cdp = await context.newCDPSession(page);
  const { errors } = await cdp.send('Page.getAppManifest');
  expect(errors).toEqual([]);
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  // 테스트 브라우저는 시크릿 창이라 그 이유 하나만 남는다.
  expect(installabilityErrors.map((e) => e.errorId).filter((id) => id !== 'in-incognito')).toEqual([]);

  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.goto('/docs');
  await expect(page.getByRole('heading', { name: '서버에 연결할 수 없습니다' })).toBeVisible();
  await context.setOffline(false);
  await expect(page.locator('#root')).toBeAttached({ timeout: 15_000 });
  await expect(page).toHaveURL(/\/docs$/);
});
