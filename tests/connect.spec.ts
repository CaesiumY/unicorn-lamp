import type { Page } from '@playwright/test';
import { connectFirstBody, expect, openBothConnected, openConnected, press, test, willPick } from './app.ts';

const RED = Array(17).fill('#FF2338');
const BLACK = Array(17).fill('#000000');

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

test('기기 다시 고르기는 둘을 잊고 처음부터 시작하지만, 조명은 남는다', async ({ page, body, stand }) => {
  await openBothConnected(page);
  await press(page, '레드 플로우');
  await press(page, '레드 플로우 고치기');
  await press(page, '저장');
  await press(page, '설정');
  await press(page, '기기 다시 고르기');
  await expect(title(page)).toHaveText('본체를 연결해 주세요');
  for (const gadget of [body, stand]) await expect.poll(async () => (await gadget.state()).connected).toBe(false);

  await connectFirstBody(page);
  await press(page, '나중에');
  await expect(title(page)).toHaveText('레드 플로우');
  await expect.poll(async () => (await body.commands()).at(-1)).toBe('55 AA 02 0B 01 05 23 FF 38 00 00 00 50 58 00 00 00');
  await expect(page.getByRole('tabpanel').locator('.light')).toHaveText(['레드 플로우', '조명 만들기']);
});

test.describe('기기를 기억하는 휴대폰에서', () => {
  test.use({ fake: { remembers: true, remembered: ['본체', '베이스'] } });

  test('다시 고르기를 누른 뒤에는 앱을 다시 열어도 저절로 연결하지 않는다', async ({ page, body }) => {
    await openConnected(page);
    await press(page, '설정');
    await press(page, '기기 다시 고르기');
    await page.reload();
    await expect(title(page)).toHaveText('본체를 연결해 주세요');
    expect(await body.attempts()).toEqual([]);
  });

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
    await expect(page.getByRole('button', { name: '기기 다시 고르기' })).toBeVisible();
    await expect(page.getByRole('heading', { name: '자동 연결' })).toHaveCount(0);
  });
});

test('자동 연결이 안 되는 휴대폰에서는 설정에서 주소를 복사할 수 있다', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openConnected(page);
  await press(page, '설정');
  await press(page, '주소 복사');
  await expect(page.getByText('복사했어요')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText()))
    .toBe('chrome://flags/#enable-web-bluetooth-new-permissions-backend');
});

test('기기 다시 고르기를 누르면 켜 둔 불을 끄고 끊는다', async ({ page, body, stand }) => {
  await openBothConnected(page);
  await press(page, '레드 브리딩');
  for (const gadget of [body, stand]) await expect.poll(() => gadget.leds()).toEqual(RED);
  await press(page, '설정');
  await press(page, '기기 다시 고르기');
  // 끊기는 사이에 바로 골라도 새 연결이 함께 끊기지 않는다.
  await press(page, '연결하기');
  await expect(title(page)).toHaveText('베이스도 연결할까요?');
  await expect.poll(() => body.leds()).toEqual(RED);
  expect(await stand.state()).toMatchObject({ connected: false, leds: BLACK });
  expect((await body.state()).connected).toBe(true);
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
