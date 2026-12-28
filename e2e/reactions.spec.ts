import { expect, test, type Page } from '@playwright/test';
import { join, openList } from './helpers';

const picker = (page: Page) => page.locator('.emoji-picker');

test('댓글과 설명에 이모지 반응을 달고, 다른 사람 화면에 바로 보인다', async ({ page, browser }) => {
  const { created } = await openList(page, 'list', [{ title: '반응할 작업', description: '설명입니다' }]);
  await page.request.post(`/api/tasks/${created[0].id}/comments`, { data: { body: '확인했습니다' } });
  const other = await join(browser, page, 'Bo Ram');
  for (const p of [page, other]) await p.getByText('반응할 작업').click();
  const comment = (p: Page) => p.locator('.comment').filter({ hasText: '확인했습니다' });
  const detail = (p: Page) => p.locator('.detail');

  // 첫 반응을 달기 전에도 버튼은 댓글 아래에 있다.
  const [body, add] = [(await comment(other).locator('.comment-body').boundingBox())!, (await comment(other).getByRole('button', { name: 'Add reaction' }).boundingBox())!];
  expect(add.y).toBeGreaterThanOrEqual(body.y + body.height);

  // 남의 댓글에도 달 수 있다. 한국어로도 찾는다.
  await comment(other).hover();
  await comment(other).getByRole('button', { name: 'Add reaction' }).click();
  await picker(other).getByLabel('Search emoji').fill('좋아요');
  await picker(other).getByRole('button', { name: 'thumbs up', exact: true }).click();
  await expect(picker(other)).toHaveCount(0);
  const thumbs = comment(page).getByRole('button', { name: /^👍/ });
  await expect(thumbs).toHaveAccessibleName('👍 1: Bo Ram');
  await expect(thumbs).toHaveAttribute('aria-pressed', 'false');

  // 이미 있는 반응은 누르면 함께하고, 다시 누르면 빠진다.
  await thumbs.click();
  await expect(thumbs).toHaveAccessibleName('👍 2: Bo Ram, You');
  await expect(thumbs).toHaveAttribute('aria-pressed', 'true');
  // 마우스를 올리면 누가 눌렀는지 보이고, 벗어나면 사라진다.
  await thumbs.hover();
  const who = page.getByRole('tooltip');
  await expect(who).toContainText('thumbs up');
  await expect(who.getByRole('listitem')).toHaveText([/Bo Ram.*👍/, /You.*👍/]);
  await page.mouse.move(0, 0);
  await expect(who).toHaveCount(0);
  await expect(comment(other).getByRole('button', { name: /^👍 2/ })).toBeVisible();
  await thumbs.click();
  await expect(thumbs).toHaveAccessibleName('👍 1: Bo Ram');

  // 설명의 반응은 댓글과 따로이고, 고른 이모지는 최근에 남는다.
  await detail(page).getByRole('button', { name: 'Add reaction' }).click();
  await picker(page).getByRole('button', { name: 'Animals & nature' }).click();
  await expect(picker(page).getByRole('region', { name: 'Animals & nature' }).getByRole('button').first()).toBeInViewport();
  await picker(page).getByLabel('Search emoji').fill('penguin');
  await picker(page).getByRole('button', { name: 'penguin' }).click();
  await expect(detail(other).getByRole('button', { name: /^🐧 1/ })).toBeVisible();
  await expect(comment(page).getByRole('button', { name: /^🐧/ })).toHaveCount(0);
  await detail(page).getByRole('button', { name: 'Add reaction' }).click();
  await expect(picker(page).getByRole('region', { name: 'Recent' }).getByRole('button').first()).toHaveAccessibleName('penguin');
  await picker(page).getByLabel('Search emoji').fill('없는이모지');
  await expect(picker(page).getByText('No emoji matches')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(picker(page)).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: '반응할 작업' })).toBeVisible();
});

test('댓글 본문은 버튼 자리를 비우지 않고 오른쪽 끝까지 쓴다', async ({ page }) => {
  const { created } = await openList(page, 'list', [{ title: '긴 댓글' }]);
  await page.request.post(`/api/tasks/${created[0].id}/comments`, { data: { body: '오른쪽 끝까지 채워야 하는 긴 댓글입니다. '.repeat(8) } });
  await page.getByText('긴 댓글').click();
  const comment = page.locator('.comment');
  await comment.locator('.comment-body').hover();
  const remove = comment.getByRole('button', { name: 'Delete comment' });
  await expect(remove).toHaveCSS('opacity', '1');
  const [body, button] = [(await comment.locator('.comment-body').boundingBox())!, (await remove.boundingBox())!];
  expect(body.x + body.width).toBeCloseTo(button.x + button.width, 0);
  expect(button.y + button.height).toBeLessThanOrEqual(body.y + 2);
});
