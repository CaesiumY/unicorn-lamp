import type { Page } from '@playwright/test';
import { connectFirstBody, expect, openConnected, press, test, willPick } from './app.ts';

const title = (page: Page) => page.getByRole('heading', { level: 1 });
const status = (page: Page) => page.getByRole('status');

test('아는 이름의 본체를 고르면 불을 켜지도 묻지도 않는다', async ({ page, body }) => {
  await page.goto('/');
  await connectFirstBody(page);
  await expect.poll(async () => (await body.commands()).at(-1)).toMatch(/^55 AA 08 37( 00){51} /);
  // 빨간 불을 켜는 명령에는 레드의 초록, 빨강, 파랑이 들어 있다.
  expect((await body.commands()).filter((hex) => hex.includes('23 FF 38'))).toEqual([]);
});

test.describe('아는 이름의 베이스를 먼저 고르면', () => {
  test.use({ fake: { picks: '베이스' } });
  test('묻지 않고 베이스로 연결한 뒤 본체를 연결하게 한다', async ({ page, body, stand }) => {
    await page.goto('/');
    await press(page, '연결하기');
    await expect(page.getByText('베이스는 연결됐어요')).toBeVisible();
    await expect(title(page)).toHaveText('본체를 연결해 주세요');

    await press(page, '연결하기');
    await expect(status(page)).toHaveText('본체, 베이스 연결됨');
    expect(await stand.attempts()).toHaveLength(1);
    await press(page, '설정');
    await press(page, '본체 연결 끊기');
    await expect.poll(async () => (await body.state()).connected).toBe(false);
    expect((await stand.state()).connected).toBe(true);
  });
});

test.describe('기기를 기억하는 휴대폰에서', () => {
  test.use({ fake: { remembers: true, remembered: ['본체', '베이스'] } });

  test('이름을 저장하지 않던 첫 버전을 쓰던 휴대폰은 다시 고르지 않아도 된다', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('gadgets', JSON.stringify({
      body: { known: true, closed: false }, stand: { known: true, closed: false }, standPostponed: false,
    })));
    await page.goto('/');
    await expect(status(page)).toHaveText('본체, 베이스 연결됨');
  });

  test('자동 연결 안내가 보이지 않는다', async ({ page }) => {
    await openConnected(page);
    await press(page, '설정');
    await expect(page.getByRole('button', { name: '본체 바꾸기' })).toBeVisible();
    await expect(page.getByRole('heading', { name: '자동 연결' })).toHaveCount(0);
  });
});

test.describe('이미 정한 기기를 빼지 못하는 옛 브라우저에서', () => {
  test.use({ fake: { excludes: false } });
  test('본체를 베이스로 또 고르면 연결하지 않고 다시 고르게 한다', async ({ page, body }) => {
    await page.goto('/');
    await connectFirstBody(page);
    await press(page, '연결하기');
    await expect(page.getByRole('alert')).toHaveText('연결하지 못했어요. 다시 눌러 주세요');
    expect((await body.state()).connected).toBe(true);
    await willPick(page, '베이스');
    await press(page, '연결하기');
    await expect(status(page)).toHaveText('본체, 베이스 연결됨');
  });
});

test('저장된 이름이 깨져 있으면 처음 연결부터 시작한다', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gadgets', '{"body":{"known":true,"name":3}}'));
  await page.goto('/');
  await expect(title(page)).toHaveText('본체를 연결해 주세요');
  await expect(page.getByRole('tab')).toHaveCount(0);
});
