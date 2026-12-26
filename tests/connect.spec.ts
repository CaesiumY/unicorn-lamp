import type { Page } from '@playwright/test';
import { connectFirstBody, expect, openBothConnected, openConnected, press, test, willPick } from './app.ts';

const RED = Array(17).fill('#FF2338');
const BLACK = Array(17).fill('#000000');

const title = (page: Page) => page.getByRole('heading', { level: 1 });
const status = (page: Page) => page.getByRole('status');

test('처음 고른 기기에 빨간 불을 켜고 본체인지 물은 뒤, 답하면 불을 끈다', async ({ page, body }) => {
  await page.goto('/');
  await press(page, '연결하기');
  await expect(title(page)).toHaveText('본체가 빨갛게 켜졌나요?');
  await expect(page.getByRole('button')).toHaveText(['네', '아니요']);
  await expect.poll(() => body.leds()).toEqual(RED);
  expect((await body.state()).bright).toBe(80);

  await press(page, '네');
  await expect(title(page)).toHaveText('베이스도 연결할까요?');
  await expect.poll(() => body.leds()).toEqual(BLACK);
});

test.describe('베이스를 먼저 고르면', () => {
  test.use({ fake: { picks: '베이스' } });

  test('아니요라고 답한 기기는 베이스가 되고, 본체는 묻지 않고 연결한다', async ({ page, body, stand }) => {
    await page.goto('/');
    await press(page, '연결하기');
    await expect.poll(() => stand.leds()).toEqual(RED);
    await press(page, '아니요');
    await expect(title(page)).toHaveText('본체를 연결해 주세요');
    await expect(page.getByText('베이스는 연결됐어요')).toBeVisible();

    await press(page, '연결하기');
    await expect(status(page)).toHaveText('본체, 베이스 연결됨');
    expect(await stand.attempts()).toHaveLength(1);

    await press(page, '설정');
    await press(page, '본체 연결 끊기');
    await expect.poll(async () => (await body.state()).connected).toBe(false);
    expect((await stand.state()).connected).toBe(true);
  });

  test('잘못 답했으면 처음부터 다시 할 수 있다', async ({ page, stand }) => {
    await page.goto('/');
    await press(page, '연결하기');
    await press(page, '아니요');
    await press(page, '처음부터 다시');
    await expect.poll(async () => (await stand.state()).connected).toBe(false);
    await press(page, '연결하기');
    await expect(title(page)).toHaveText('본체가 빨갛게 켜졌나요?');
  });
});

for (const [target, picks, answer, checked] of [
  ['본체만', '베이스', '아니요', 'stand'],
  ['베이스만', '본체', '네', 'body'],
] as const) {
  test.describe(`마지막 조명이 "${target}"이면`, () => {
    test.use({ fake: { picks } });
    test(`${picks}에 확인하느라 켠 불을 끈다`, async ({ page, body, stand }) => {
      await page.addInitScript((target) => localStorage.setItem('last-light', JSON.stringify({
        name: '레드 플로우', kind: '한 가지 색', color: '#FF2338', effect: '플로우', speed: 88, direction: 0, bright: 80, target,
      })), target);
      const gadget = { body, stand }[checked];
      await page.goto('/');
      await press(page, '연결하기');
      await expect.poll(() => gadget.leds()).toEqual(RED);
      await press(page, answer);
      await expect.poll(() => gadget.leds()).toEqual(BLACK);
    });
  });
}

test('답하기 전에 앱을 다시 열면 처음부터 묻는다', async ({ page }) => {
  await page.goto('/');
  await press(page, '연결하기');
  await expect(title(page)).toHaveText('본체가 빨갛게 켜졌나요?');
  await page.reload();
  await expect(title(page)).toHaveText('본체를 연결해 주세요');
});

test.describe('답하기 전에 고른 기기가 꺼지면', () => {
  test('다른 기기를 고를 수 있다', async ({ page, body, stand }) => {
    await page.clock.install();
    await page.goto('/');
    await press(page, '연결하기');
    await expect(title(page)).toHaveText('본체가 빨갛게 켜졌나요?');
    await body.setPower(false);
    await expect(page.getByRole('button', { name: '연결하는 중' })).toBeVisible();
    await page.clock.runFor(70_000);
    await press(page, '연결하기');
    await expect(title(page)).toHaveText('본체가 빨갛게 켜졌나요?');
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

test('답하기 전에 끊긴 베이스에 켠 불은, 나중에 베이스로 연결하면 꺼진다', async ({ page, stand }) => {
  await page.clock.install();
  await page.goto('/');
  await willPick(page, '베이스');
  await press(page, '연결하기');
  await expect.poll(() => stand.leds()).toEqual(RED);
  await stand.set({ refusals: 1 });
  await stand.drop();
  await expect(page.getByRole('button', { name: '연결하는 중' })).toBeVisible();
  await press(page, '처음부터 다시');
  await willPick(page, '본체');
  await stand.set({ refusals: 0 });
  await connectFirstBody(page);
  await press(page, '연결하기');
  await expect(status(page)).toHaveText('본체, 베이스 연결됨');
  await page.clock.runFor(500);
  expect(await stand.leds()).toEqual(BLACK);
});

test('연결하는 도중 처음부터 다시를 누르면, 그만둔 연결의 실패를 알리지 않는다', async ({ page, body }) => {
  await page.clock.install();
  await page.goto('/');
  await willPick(page, '베이스');
  await press(page, '연결하기');
  await press(page, '아니요');
  await body.set({ hangs: true });
  await press(page, '연결하기');
  await expect(page.getByRole('button', { name: '연결하는 중' })).toBeVisible();
  await press(page, '처음부터 다시');
  await expect(page.getByRole('button', { name: '연결하기' })).toBeEnabled();
  await page.clock.runFor(11_000);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('빨간 불을 켜지 못하면 알리고, 다시 켤 수 있다', async ({ page, body }) => {
  await page.addInitScript(() => { window.fakeBluetooth.gadgets.본체.switches.rejects = true; });
  await page.goto('/');
  await press(page, '연결하기');
  await expect(page.getByRole('alert')).toContainText('불을 켜지 못했어요');
  await expect(page.getByText('불이 켜진 뒤에 답해 주세요')).toBeVisible();
  await body.set({ rejects: false });
  await press(page, '다시 켜기');
  await expect.poll(() => body.leds()).toEqual(RED);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await press(page, '네');
  await expect(title(page)).toHaveText('베이스도 연결할까요?');
});

test('기기 다시 고르기를 누르면 켜 둔 불을 끄고 끊는다', async ({ page, body, stand }) => {
  await openBothConnected(page);
  await press(page, '레드 브리딩');
  for (const gadget of [body, stand]) await expect.poll(() => gadget.leds()).toEqual(RED);
  await press(page, '설정');
  await press(page, '기기 다시 고르기');
  // 끊기는 사이에 바로 골라도 새 연결이 함께 끊기지 않는다.
  await press(page, '연결하기');
  await expect(title(page)).toHaveText('본체가 빨갛게 켜졌나요?');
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
