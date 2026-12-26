import type { Page } from '@playwright/test';
import { enlarge, expect, expectButtonsFit, expectNothingHidden, LARGE_TEXT, press, test, willPick } from './app.ts';

// 앱이 모르는 이름이라, 어느 쪽인지 불빛으로 물어야 한다.
const STRANGERS = { names: { 본체: '632-aaaaaaaaaaaaa', 베이스: '632-bbbbbbbbbbbbb' } };
test.use({ fake: STRANGERS });

const RED = Array(17).fill('#FF2338');
const BLACK = Array(17).fill('#000000');

const title = (page: Page) => page.getByRole('heading', { level: 1 });
const status = (page: Page) => page.getByRole('status');

test('처음 고른 기기에 빨간 불을 켜고 본체인지 물은 뒤, 답하면 불을 끈다', async ({ page, body }) => {
  await page.goto('/');
  await press(page, '연결하기');
  await expect(title(page)).toHaveText('본체가 빨갛게 켜졌나요?');
  await expect(page.getByRole('button')).toHaveText(['네', '아니요']);
  await expectButtonsFit(page);
  await expect.poll(() => body.leds()).toEqual(RED);
  expect((await body.state()).bright).toBe(80);

  await press(page, '네');
  await expect(title(page)).toHaveText('베이스도 연결할까요?');
  await expect.poll(() => body.leds()).toEqual(BLACK);
});

test.describe('베이스를 먼저 고르면', () => {
  test.use({ fake: { ...STRANGERS, picks: '베이스' } });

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
    test.use({ fake: { ...STRANGERS, picks } });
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
    await expect(page.getByText('고른 기기와 연결이 끊겼어요')).toBeVisible();
    await press(page, '연결하기');
    await expect(title(page)).toHaveText('본체가 빨갛게 켜졌나요?');
    expect((await stand.state()).connected).toBe(true);
  });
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
  await press(page, '연결하기');
  await press(page, '네');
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

test('빨간 불을 켜지 못하면 묻지 않고, 다시 켠 뒤에 묻는다', async ({ page, body }) => {
  await page.addInitScript(() => { window.fakeBluetooth.gadgets.본체.switches.rejects = true; });
  await page.goto('/');
  await press(page, '연결하기');
  await expect(title(page)).toHaveText('불을 켜지 못했어요');
  await expect(page.getByRole('button')).toHaveText(['다시 켜기', '처음부터 다시', '불이 켜져 있어요']);
  await expectButtonsFit(page);
  await body.set({ rejects: false });
  await press(page, '다시 켜기');
  await expect.poll(() => body.leds()).toEqual(RED);
  await press(page, '네');
  await expect(title(page)).toHaveText('베이스도 연결할까요?');
});

test('불은 켜졌는데 답하지 않는 기기도 연결할 수 있다', async ({ page, body }) => {
  await page.clock.install();
  await page.addInitScript(() => { window.fakeBluetooth.gadgets.본체.switches.replies = false; });
  await page.goto('/');
  await press(page, '연결하기');
  await expect.poll(() => body.leds()).toEqual(RED);
  await page.clock.runFor(3000);
  await expect(title(page)).toHaveText('불을 켜지 못했어요');
  expect(await body.leds()).toEqual(RED);
  await press(page, '불이 켜져 있어요');
  await press(page, '네');
  await expect(title(page)).toHaveText('베이스도 연결할까요?');
});

test.describe('기기를 기억하는 휴대폰에서', () => {
  test.use({ fake: { ...STRANGERS, remembers: true } });
  test('이름을 모르는 기기도 다시 열면 묻지 않고 저절로 연결한다', async ({ page }) => {
    await page.goto('/');
    await press(page, '연결하기');
    await press(page, '네');
    await press(page, '연결하기');
    await expect(status(page)).toHaveText('본체, 베이스 연결됨');
    await page.reload();
    await expect(status(page)).toHaveText('본체, 베이스 연결됨');
  });

  test('처음부터 다시를 누른 뒤에는 앱을 다시 열어도 저절로 연결하지 않는다', async ({ page, stand }) => {
    await page.goto('/');
    await willPick(page, '베이스');
    await press(page, '연결하기');
    await press(page, '아니요');
    await press(page, '처음부터 다시');
    await page.reload();
    await expect(title(page)).toHaveText('본체를 연결해 주세요');
    expect(await stand.attempts()).toEqual([]);
  });
});

test('불이 켜졌다는 답을 받기 전에는 본체인지 묻지 않는다', async ({ page, body }) => {
  await page.clock.install();
  await page.addInitScript(() => { Object.assign(window.fakeBluetooth.gadgets.본체.switches, { rejects: true }); });
  await page.goto('/');
  await page.clock.pauseAt(Date.now() + 60_000);
  await press(page, '연결하기');
  await expect(page.getByRole('button', { name: '연결하는 중' })).toBeVisible();
  await page.clock.runFor(1000);
  await expect(title(page)).toHaveText('불을 켜지 못했어요');

  await body.set({ rejects: false, replies: false });
  await press(page, '다시 켜기');
  await page.clock.runFor(1000);
  await expect(page.getByRole('button', { name: '불을 켜는 중' })).toBeVisible();
  await page.clock.runFor(3000);
  await expect(page.getByRole('button', { name: '다시 켜기' })).toBeVisible();
});

test('베이스를 정한 뒤 다시 열면, 끊긴 베이스를 연결됐다고 하지 않는다', async ({ page }) => {
  await page.goto('/');
  await willPick(page, '베이스');
  await press(page, '연결하기');
  await press(page, '아니요');
  await expect(page.getByText('베이스는 연결됐어요')).toBeVisible();
  await page.reload();
  await expect(page.getByText('이제 본체만 고르면 돼요')).toBeVisible();
  await expect(page.getByText('베이스는 연결됐어요')).toHaveCount(0);
});

for (const large of LARGE_TEXT) {
  test(`${large[0]} 처음 연결 화면의 글이 버튼에 가리지 않는다`, async ({ page, body }) => {
    await page.goto('/');
    await enlarge(page, large);
    await body.set({ refusals: 1 });
    await press(page, '연결하기');
    await expect(page.getByRole('alert')).toBeVisible();
    await expectNothingHidden(page);
    await body.set({ rejects: true });
    await press(page, '연결하기');
    await expect(title(page)).toHaveText('불을 켜지 못했어요');
    await expectNothingHidden(page);
    await body.set({ rejects: false });
    await press(page, '다시 켜기');
    await expect(title(page)).toHaveText('본체가 빨갛게 켜졌나요?');
    await expectNothingHidden(page);
    await press(page, '아니요');
    await expect(page.getByText('베이스는 연결됐어요')).toBeVisible();
    await expectNothingHidden(page);
  });
}

test('다시 고른 기기에 연결하지 못하면, 돌아와도 앞서 고른 기기에 연결하지 않는다', async ({ page, body, stand }) => {
  await page.clock.install();
  await page.goto('/');
  await press(page, '연결하기');
  await expect(title(page)).toHaveText('본체가 빨갛게 켜졌나요?');
  await body.set({ refusals: 99 });
  await body.drop();
  await expect(title(page)).toHaveText('다시 연결하는 중');
  await page.clock.runFor(70_000);
  await willPick(page, '베이스');
  await stand.set({ refusals: 1 });
  await press(page, '연결하기');
  await expect(page.getByRole('alert')).toContainText('연결하지 못했어요');
  const before = (await body.attempts()).length;
  await body.set({ refusals: 0 });
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.clock.runFor(1000);
  expect(await body.attempts()).toHaveLength(before);
  await expect(page.getByRole('alert')).toContainText('연결하지 못했어요');
});
