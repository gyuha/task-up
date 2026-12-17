import { expect, test } from '@playwright/test';
import { openList } from './helpers';

test('검색창에 한글 조합 입력이 끊기지 않는다', async ({ page }) => {
  await openList(page, 'list', [{ title: '온라인 회의' }, { title: '다른 일' }]);
  const box = page.getByRole('searchbox', { name: 'Search tasks' });
  await box.click();
  const cdp = await page.context().newCDPSession(page);
  // 음절마다 조합 중 상태를 거쳐 확정한다. 조합 도중 입력값이 되돌려지면 자모가 흩어진다.
  for (const syllable of [['ㅇ', '오', '온'], ['ㄹ', '라'], ['ㅇ', '이', '인']]) {
    for (const composing of syllable) {
      await cdp.send('Input.imeSetComposition', { text: composing, selectionStart: composing.length, selectionEnd: composing.length });
    }
    await cdp.send('Input.insertText', { text: syllable.at(-1)! });
  }
  await expect(box).toHaveValue(/^온라인$/);
  await expect(page.locator('.row .title')).toHaveText(['온라인 회의']);
});
