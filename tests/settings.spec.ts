import type { Page } from '@playwright/test';
import { enlarge, expect, expectButtonsFit, expectNothingHidden, LARGE_TEXT, openBothConnected, openConnected, press, test } from './app.ts';

const row = (page: Page, nth: number) => page.locator('.gadget').nth(nth - 1).getByRole('status');

/** 세 낱말이 넘는 안내인데 마지막 줄에 낱말이 하나만 남은 것. */
const strayWords = (page: Page) => page.locator('.auto').evaluate((group) => {
  const found: string[] = [];
  const texts = document.createTreeWalker(group, NodeFilter.SHOW_TEXT);
  for (let node = texts.nextNode(); node; node = texts.nextNode()) {
    const text = node.textContent!.trim();
    const last = text.lastIndexOf(' ');
    if (node.parentElement!.closest('code, button') || text.split(' ').length <= 3) continue;
    const topOf = (from: number, to: number) => {
      const range = document.createRange();
      range.setStart(node!, from);
      range.setEnd(node!, to);
      return range.getBoundingClientRect().top;
    };
    if (topOf(last - 1, last) < topOf(last + 1, text.length)) found.push(text);
  }
  return found;
});

async function openSettings(page: Page) {
  await openBothConnected(page);
  await press(page, '설정');
}

test('자동 연결은 Chrome인지 물은 뒤 방법을 알려 주고, 주소를 복사한다', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openConnected(page);
  await press(page, '설정');
  await expect(page.getByRole('button', { name: '주소 복사' })).toHaveCount(0);
  const copied = () => page.evaluate(() => navigator.clipboard.readText());

  await press(page, '네');
  await press(page, '주소 복사');
  await expect(page.getByRole('button', { name: '복사했어요' })).toBeVisible();
  expect(await copied()).toBe('chrome://flags/#enable-web-bluetooth-new-permissions-backend');

  await press(page, '아니요');
  await expect(page.getByText('자동 연결은 Chrome에서만 돼요')).toBeVisible();
  await press(page, '앱 주소 복사');
  await expect.poll(copied).toBe(new URL(page.url()).origin);
});

test('좁은 화면에서도 설정의 버튼이 넘치지 않는다', async ({ page }) => {
  await page.setViewportSize({ width: 340, height: 640 });
  await openSettings(page);
  await expectButtonsFit(page);
  for (const answer of ['네', '아니요']) {
    await press(page, answer);
    await expectButtonsFit(page);
  }
});

for (const large of LARGE_TEXT) {
  test(`${large[0]} 설정의 글이 버튼에 가리지 않는다`, async ({ page, body, stand }) => {
    await page.clock.install();
    await openSettings(page);
    await enlarge(page, large);
    await expectNothingHidden(page);
    for (const gadget of [body, stand]) {
      await gadget.set({ hangs: true });
      await gadget.drop();
    }
    for (const nth of [1, 2]) await expect(row(page, nth)).toHaveText('다시 연결하는 중');
    await expectNothingHidden(page);
    await press(page, '기기 2 연결 끊기');
    await expect(row(page, 2)).toHaveText('연결 안 됨');
    await stand.set({ hangs: false, refusals: 1 });
    await press(page, '기기 2 연결');
    await expect(row(page, 2)).toHaveText('연결하지 못했어요');
    await expectNothingHidden(page);
    for (const answer of ['네', '아니요']) {
      await press(page, answer);
      await expectNothingHidden(page);
      expect(await strayWords(page)).toEqual([]);
    }
    // 저장했다는 말은 잠깐만 보여서, 시계를 멈추고 잰다.
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
    await press(page, '파일로 내보내기');
    // 저장했다는 말은 버튼 안의 오른쪽에 겹쳐 보인다. 버튼의 글자와 만나지만 않으면 된다.
    const edges = await page.locator('.backup').evaluate((group) => {
      const range = document.createRange();
      const boxOf = (el: Element) => { range.selectNodeContents(el); return range.getBoundingClientRect(); };
      const [label, note] = [boxOf(group.querySelector('button')!), boxOf(group.querySelector('.saved-note')!)];
      const middle = (box: DOMRect) => (box.top + box.bottom) / 2;
      return { label: label.right, note: note.left, lower: middle(note) - middle(label) };
    });
    expect(edges.note).toBeGreaterThan(edges.label);
    expect(Math.abs(edges.lower)).toBeLessThan(3);
  });

  test(`${large[0]} 처음 연결 화면의 글이 버튼에 가리지 않는다`, async ({ page, body }) => {
    await page.goto('/');
    await enlarge(page, large);
    await body.set({ refusals: 1 });
    await press(page, '연결하기');
    await expect(page.getByRole('alert')).toBeVisible();
    await expectNothingHidden(page);
  });
}

test('보통 글자에서는 어떤 상태든 버튼이 이름과 같은 줄에 있다', async ({ page, body }) => {
  await openSettings(page);
  const inLine = async (text: string) => {
    await expect(row(page, 1)).toHaveText(text);
    const gadget = page.locator('.gadget').first();
    const [name, button] = [await gadget.locator('> span').boundingBox(), await gadget.getByRole('button').first().boundingBox()];
    expect(button!.y).toBeLessThan(name!.y + name!.height);
  };
  await inLine('연결됨');
  await body.set({ hangs: true });
  await body.drop();
  await inLine('다시 연결하는 중');
  await press(page, '기기 1 연결 끊기');
  await inLine('연결 안 됨');
  await body.set({ hangs: false, refusals: 1 });
  await press(page, '기기 1 연결');
  await inLine('연결하지 못했어요');
});
