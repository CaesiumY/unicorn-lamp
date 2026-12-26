import type { Locator, Page } from '@playwright/test';
import { BLUE_BREATHING, enlarge, expect, expectNothingHidden, LARGE_TEXT, openConnected, reopenConnected, test } from './app.ts';

const lightWindow = (page: Page) => page.locator('.window');

async function lit(page: Page, name = '블루 브리딩') {
  await openConnected(page);
  await page.getByRole('button', { name, exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
}

/** 빛 창 가운데를 누른 채 dx, dy만큼 끌고 놓는다. */
async function drag(page: Page, dx: number, dy = 0) {
  const box = (await lightWindow(page).boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 10 });
  await page.mouse.up();
}

test('빛 창을 옆으로 밀면 민 만큼만 밝기가 바뀌고 다음 조명에도 이어진다', async ({ page, body }) => {
  await lit(page);
  await expect.poll(async () => (await body.commands()).at(-1)).toBe(BLUE_BREATHING);
  await body.forget();
  // 창의 폭 가운데 (폭 - 34px)이 밝기 99칸이고, 처음 8px는 스친 것인지 가리는 데 쓴다.
  const { width } = (await lightWindow(page).boundingBox())!;
  await drag(page, -((width - 34) / 99 * 30 + 8));
  await expect(page.getByText('밝기 50%')).toBeVisible();
  await expect.poll(async () => (await body.state()).bright).toBe(50);
  expect((await body.commands()).at(-1)).toBe('55 AA 03 01 32 00 00');
  expect((await body.commands()).filter((hex) => !hex.startsWith('55 AA 03'))).toEqual([]);

  await page.getByRole('button', { name: '레드', exact: true }).click();
  await expect(page.getByText('밝기 50%')).toBeVisible();
  await expect.poll(async () => (await body.commands()).at(-1)).toBe('55 AA 02 0B 01 C9 23 FF 38 00 00 00 32 58 00 00 00');

  await drag(page, -1000);
  await expect(page.getByText('밝기 1%')).toBeVisible();
  await drag(page, 1000);
  await expect(page.getByText('밝기 100%')).toBeVisible();
});

test('빛 창을 누르거나 스치기만 하면 밝기가 바뀌지 않는다', async ({ page, body }) => {
  await lit(page);
  await expect.poll(async () => (await body.commands()).at(-1)).toBe(BLUE_BREATHING);
  await body.forget();
  await lightWindow(page).click({ position: { x: 20, y: 20 } });
  await drag(page, 6);
  await drag(page, 40, 70);
  await expect(page.getByText('밝기 80%')).toBeVisible();
  expect(await body.commands()).toEqual([]);
});

test('키보드로도 밝기를 바꿀 수 있다', async ({ page, body }) => {
  await lit(page);
  await page.getByRole('slider', { name: '밝기' }).press('ArrowLeft');
  await expect(page.getByText('밝기 79%')).toBeVisible();
  await expect.poll(async () => (await body.state()).bright).toBe(79);
});

test('다시 열어도 마지막 조명과 밝기를 기억한다', async ({ page }) => {
  await openConnected(page);
  await page.getByRole('tab', { name: '여러 색' }).click();
  await page.getByRole('button', { name: '트라이컬러 퍼플' }).click();
  await page.getByRole('slider', { name: '밝기' }).press('ArrowRight');
  await expect(page.getByText('밝기 81%')).toBeVisible();

  await reopenConnected(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('트라이컬러 퍼플');
  await expect(page.getByText('밝기 81%')).toBeVisible();
  await expect(page.getByRole('button', { pressed: true })).toHaveText(['트라이컬러 퍼플']);
});

async function insideScreen(page: Page, target: Locator) {
  const box = (await target.boundingBox())!;
  const { width, height } = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(width);
  expect(box.y + box.height).toBeLessThanOrEqual(height);
  return box;
}

for (const [name, size, textSize] of [
  ['보통 화면', { width: 390, height: 844 }, '100%'],
  ['낮은 화면에 큰 글자', { width: 360, height: 560 }, '130%'],
] as const) {
  test(`${name}에서 목록만 스크롤되고 빛 창과 버튼이 잘리지 않는다`, async ({ page }) => {
    await page.setViewportSize(size);
    await lit(page);
    await page.addStyleTag({ content: `html { text-size-adjust: ${textSize}; }` });
    const fixed = [lightWindow(page), ...await page.getByRole('tab').all()];
    const before = [];
    for (const target of fixed) before.push(await insideScreen(page, target));
    expect(before[0].height).toBeGreaterThanOrEqual(160);

    const last = page.getByRole('button', { name: '블루 스트로브' });
    await last.scrollIntoViewIfNeeded();
    await insideScreen(page, last);
    for (const [i, target] of fixed.entries()) expect(await target.boundingBox()).toEqual(before[i]);

    for (const target of await page.locator('button').all()) {
      const box = (await target.boundingBox())!;
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
      expect(await target.evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true);
    }
  });
}

test.describe('움직임 줄이기를 켜면', () => {
  const moving = (page: Page) => page.evaluate(() =>
    document.getAnimations().filter((animation) => animation.playState === 'running').length);

  test('빛 창이 움직이지 않는다', async ({ page }) => {
    await lit(page);
    expect(await moving(page)).toBeGreaterThan(0);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect.poll(() => moving(page)).toBe(0);
  });
});

for (const large of LARGE_TEXT) {
  test(`${large[0]} 안내 제목과 타이머가 잘리지 않는다`, async ({ page }) => {
    await openConnected(page);
    await page.reload();
    await enlarge(page, large);
    const title = page.getByRole('heading', { level: 1 });
    const whole = () => title.evaluate((el) => el.scrollWidth <= el.clientWidth);
    await expect(title).toHaveText('기기를 연결해 주세요');
    expect(await whole()).toBe(true);
    await page.getByRole('button', { name: '연결하기' }).click();
    await expect(title).toHaveText('조명을 골라 주세요');
    expect(await whole()).toBe(true);
    await page.getByRole('button', { name: '타이머' }).click();
    await page.getByRole('button', { name: '2시간' }).click();
    await expectNothingHidden(page);
    for (const button of await page.locator('.minutes button').all()) {
      const box = (await button.boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(large[1].width);
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    }
    await page.getByRole('button', { name: '시작' }).click();
    await expect(page.getByRole('timer')).toHaveText(/^1:59:5|^2:00:00/);
    await expectNothingHidden(page);
  });
}

for (const large of LARGE_TEXT) {
  test(`${large[0]} 조명 만들기의 색도 44px 이상이다`, async ({ page }) => {
    await openConnected(page);
    await enlarge(page, large);
    await page.getByRole('tab', { name: '내 조명' }).click();
    await page.getByRole('button', { name: '조명 만들기' }).click();
    for (const color of await page.locator('.color').all()) {
      expect((await color.boundingBox())!.width).toBeGreaterThanOrEqual(44);
    }
  });
}
