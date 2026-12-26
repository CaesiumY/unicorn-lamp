import type { Page } from '@playwright/test';
import { expect, openBothConnected, openConnected, reopenConnected, test } from './app.ts';

const HELLO = '55 AA 01 01 00 00 00';
const BLUE_BREATHING = '55 AA 02 0B 01 02 5B 2B FF 00 00 00 50 58 00 00 00';
const RED_FLOW = '55 AA 02 0B 01 05 23 FF 38 00 00 00 50 58 00 00 00';

const title = (page: Page) => page.getByRole('heading', { level: 1 });
const status = (page: Page) => page.getByRole('status');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const comeBack = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

/** 앱을 열기 전에 시계를 멈춘다. 이후 시간은 page.clock.runFor로만 간다. */
async function stopClock(page: Page) {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
}

test.describe('기기를 기억하는 휴대폰에서', () => {
  test.use({ fake: { remembers: true } });

  test('다시 열면 고르는 창 없이 둘 다 연결되고 마지막 조명이 켜진다', async ({ page, body, stand }) => {
    await openBothConnected(page);
    await button(page, '레드 플로우').click();
    await page.reload();
    await expect(status(page)).toHaveText('본체, 베이스 연결됨');
    await expect(title(page)).toHaveText('레드 플로우');
    for (const gadget of [body, stand]) await expect.poll(() => gadget.commands()).toEqual([HELLO, RED_FLOW]);
  });

  test('베이스를 미룬 뒤 다시 열면 묻지 않는다', async ({ page }) => {
    await openConnected(page);
    await page.reload();
    await expect(status(page)).toHaveText('본체 연결됨');
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('직접 끊은 본체에는 다시 열어도, 돌아와도 연결하지 않는다', async ({ page, body }) => {
    await page.clock.install();
    await openConnected(page);
    await button(page, '설정').click();
    await button(page, '본체 연결 끊기').click();
    await button(page, '뒤로').click();
    await page.reload();
    await expect(button(page, '연결하기')).toBeVisible();
    await comeBack(page);
    await page.clock.runFor(120_000);
    expect(await body.attempts()).toEqual([]);

    await button(page, '연결하기').click();
    await expect(status(page)).toHaveText('본체 연결됨');
  });

  test('본체 전원이 꺼진 채 열면 10초 기다린 뒤 다시 연결이 보인다', async ({ page, body }) => {
    await openConnected(page);
    await page.addInitScript(() => { window.fakeBluetooth.gadgets.본체.switches.powered = false; });
    await stopClock(page);
    await page.reload();
    await expect(title(page)).toHaveText('다시 연결하는 중');
    await page.clock.runFor(9_000);
    await expect(title(page)).toHaveText('다시 연결하는 중');
    await page.clock.runFor(1_500);
    await expect(title(page)).toHaveText('연결이 끊겼어요');
    await expect(page.getByText('전원을 확인해 주세요')).toBeVisible();

    await body.setPower(true);
    await button(page, '다시 연결').click();
    await expect(status(page)).toHaveText('본체 연결됨');
  });

  test('바로 안 붙으면 신호를 기다렸다가 켜지는 대로 연결한다', async ({ page, body }) => {
    await openConnected(page);
    await page.addInitScript(() => { window.fakeBluetooth.gadgets.본체.switches.powered = false; });
    await stopClock(page);
    await page.reload();
    await page.clock.runFor(8_000);
    expect(await body.attempts()).toHaveLength(1);
    await body.setPower(true);
    await expect(status(page)).toHaveText('본체 연결됨');
    expect(await body.attempts()).toHaveLength(2);
  });
});

test.describe('허락해 둔 기기를 찾는 데 오래 걸려도', () => {
  test.use({ fake: { remembers: true, recallMs: 2000 } });
  test('그사이 직접 끊은 본체에는 연결하지 않는다', async ({ page, body }) => {
    await openConnected(page);
    await stopClock(page);
    await page.reload();
    await button(page, '설정').click();
    await button(page, '본체 연결 끊기').click();
    await page.clock.runFor(5_000);
    expect(await body.attempts()).toEqual([]);
    await page.reload();
    await page.clock.runFor(5_000);
    expect(await body.attempts()).toEqual([]);
  });
});

test.describe('앱에는 기록이 없어도 휴대폰이 허락해 둔 본체는', () => {
  test.use({ fake: { remembers: true, remembered: ['본체'] } });
  test('저절로 연결된다', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading')).toHaveText('베이스도 연결할까요?');
  });
});

test('자동 연결이 막힌 휴대폰에서 다시 열면 연결하기가 보이고, 베이스도 한 번에 연결한다', async ({ page }) => {
  await openBothConnected(page);
  await page.reload();
  await expect(title(page)).toHaveText('본체를 연결해 주세요');
  await expect(button(page, '블루 브리딩')).toBeVisible();
  await button(page, '연결하기').click();
  await expect(status(page)).toHaveText('본체 연결됨');
  await expect(page.getByRole('alert')).toContainText('베이스를 연결해 주세요');
  await button(page, '연결하기').click();
  await expect(status(page)).toHaveText('본체, 베이스 연결됨');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('자동 연결이 막힌 휴대폰에서 조명을 누르면 그 자리에서 기기를 고르고 켠다', async ({ page, body }) => {
  await openConnected(page);
  await page.reload();
  await button(page, '레드 플로우').click();
  await expect(title(page)).toHaveText('레드 플로우');
  await expect.poll(() => body.commands()).toEqual([HELLO, RED_FLOW]);
});

test('끊기면 1, 2, 4, 8, 15, 30초 간격으로 다시 시도한 뒤 다시 연결을 보여 준다', async ({ page, body }) => {
  await stopClock(page);
  await openConnected(page);
  await button(page, '레드 플로우').click();
  await body.set({ refusals: 6 });
  const before = (await body.attempts()).length;
  const dropped = await page.evaluate(() => Date.now());
  await body.drop();
  await expect(title(page)).toHaveText('다시 연결하는 중');
  await expect(page.getByRole('button', { pressed: true })).toHaveCount(0);

  for (const gap of [1, 2, 4, 8, 15]) await page.clock.runFor(gap * 1000);
  await expect(title(page)).toHaveText('다시 연결하는 중');
  await expect(button(page, '다시 연결')).toHaveCount(0);
  await page.clock.runFor(30_000);
  await expect(title(page)).toHaveText('연결이 끊겼어요');
  await page.clock.runFor(120_000);
  expect((await body.attempts()).slice(before).map((at) => (at - dropped) / 1000)).toEqual([1, 3, 7, 15, 30, 60]);

  await body.forget();
  await button(page, '다시 연결').click();
  await expect(title(page)).toHaveText('레드 플로우');
  await page.clock.runFor(100);
  expect(await body.commands()).toEqual([HELLO, RED_FLOW]);
});

test('도중에 다시 붙으면 켜져 있던 조명으로 맞춘다', async ({ page, body }) => {
  await page.clock.install();
  await openConnected(page);
  await button(page, '레드 플로우').click();
  await body.set({ refusals: 1 });
  await body.forget();
  await body.drop();
  await page.clock.runFor(3_500);
  await expect(status(page)).toHaveText('본체 연결됨');
  await page.clock.runFor(100);
  expect(await body.commands()).toEqual([HELLO, RED_FLOW]);
});

test('다른 앱에서 돌아오면 기다리지 않고 바로 한 번 시도한다', async ({ page, body }) => {
  await stopClock(page);
  await openConnected(page);
  await body.set({ refusals: 6 });
  await body.drop();
  await page.clock.runFor(60_000);
  await expect(title(page)).toHaveText('연결이 끊겼어요');
  const before = (await body.attempts()).length;
  await body.set({ refusals: 1 });
  await comeBack(page);
  await expect(title(page)).toHaveText('연결이 끊겼어요');
  await page.clock.runFor(60_000);
  expect(await body.attempts()).toHaveLength(before + 1);

  await comeBack(page);
  await expect(status(page)).toHaveText('본체 연결됨');
});

test('끊긴 상태에서 조명을 누르면 바로 연결한 뒤 그 조명만 켜진다', async ({ page, body, stand }) => {
  await stopClock(page);
  await openBothConnected(page);
  await button(page, '레드 플로우').click();
  await page.clock.runFor(100);
  for (const gadget of [body, stand]) {
    await gadget.drop();
    await gadget.forget();
  }
  await button(page, '블루 브리딩').click();
  await expect(title(page)).toHaveText('블루 브리딩');
  await expect(status(page)).toHaveText('본체, 베이스 연결됨');
  await page.clock.runFor(100);
  for (const gadget of [body, stand]) expect(await gadget.commands()).toEqual([HELLO, BLUE_BREATHING]);
});

test('베이스만 끊기면 본체는 계속 바뀌고, 베이스만 다시 연결할 수 있다', async ({ page, body, stand }) => {
  await stopClock(page);
  await openBothConnected(page);
  await stand.set({ refusals: 6 });
  await stand.drop();
  await expect(status(page)).toHaveText('본체 연결됨, 베이스 연결하는 중');
  for (const gap of [1, 2, 4, 8, 15, 30]) await page.clock.runFor(gap * 1000);
  await expect(page.getByRole('alert')).toContainText('베이스 연결이 끊겼어요');
  await expect(status(page)).toHaveText('본체 연결됨');

  await body.forget();
  await stand.forget();
  await button(page, '레드 플로우').click();
  await expect(title(page)).toHaveText('레드 플로우');
  await page.clock.runFor(100);
  expect(await body.commands()).toEqual([RED_FLOW]);

  await button(page, '다시 연결').click();
  await expect(status(page)).toHaveText('본체, 베이스 연결됨');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.clock.runFor(100);
  expect(await stand.commands()).toEqual([HELLO, RED_FLOW]);
  expect(await body.commands()).toEqual([RED_FLOW]);
});

test('끝나지 않는 연결은 포기하고, 늦게 붙어도 남겨 두지 않는다', async ({ page, body }) => {
  await stopClock(page);
  await openConnected(page);
  await body.set({ hangs: true });
  await body.drop();
  await page.clock.runFor(1_000);
  await page.clock.runFor(10_000);
  // 첫 시도를 포기하고 다음 시도(2초 뒤)를 기다리는 사이에 붙는다.
  await body.set({ hangs: false });
  await page.clock.runFor(100);
  expect((await body.state()).connected).toBe(false);
  await page.clock.runFor(2_000);
  await expect(status(page)).toHaveText('본체 연결됨');
});

test('다시 연결하는 도중 연결 끊기를 누르면 늦게 붙어도 끊는다', async ({ page, body }) => {
  await stopClock(page);
  await openConnected(page);
  await body.set({ hangs: true });
  await body.drop();
  await page.clock.runFor(1_000);
  await button(page, '설정').click();
  await button(page, '본체 연결 끊기').click();
  await expect(button(page, '본체 연결')).toBeVisible();
  await body.set({ hangs: false });
  await page.clock.runFor(120_000);
  expect((await body.state()).connected).toBe(false);
  expect(await body.attempts()).toHaveLength(2);
});

test.describe('첫 연결이 끝나지 않으면', () => {
  test.use({ fake: { gadgets: { 본체: { hangs: true } } } });
  test('포기하고 알려 준다', async ({ page }) => {
    await stopClock(page);
    await page.goto('/');
    await button(page, '연결하기').click();
    await expect(button(page, '연결하는 중')).toBeVisible();
    await page.clock.runFor(10_000);
    await expect(page.getByRole('alert')).toHaveText('연결하지 못했어요. 다시 눌러 주세요');
    await expect(button(page, '연결하기')).toBeEnabled();
  });
});

test('저장된 연결 기록이 깨져 있으면 처음 안내부터 시작한다', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gadgets', '{"body":3'));
  await page.goto('/');
  await expect(title(page)).toHaveText('본체를 연결해 주세요');
  await openConnected(page);
});

const FAILED = '조명을 바꾸지 못했어요';

test('답이 3초 안에 없으면 알리고, 다시 적용을 누르면 다시 보낸다', async ({ page, body }) => {
  await stopClock(page);
  await openConnected(page);
  await body.set({ replies: false });
  await button(page, '레드 플로우').click();
  await page.clock.runFor(2_900);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.clock.runFor(200);
  await expect(page.getByRole('alert')).toContainText(FAILED);

  await body.forget();
  await button(page, '다시 적용').click();
  await page.clock.runFor(3_100);
  expect(await body.commands()).toEqual([RED_FLOW]);
  await expect(page.getByRole('alert')).toContainText(FAILED);

  await body.set({ replies: true });
  await button(page, '다시 적용').click();
  await page.clock.runFor(4_000);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

for (const trouble of ['rejects', 'stalls'] as const) {
  test(`보내기가 ${trouble === 'rejects' ? '실패하면' : '끝나지 않으면'} 알리고, 다음 조명이 켜지면 알림이 사라진다`, async ({ page, body }) => {
    await stopClock(page);
    await openConnected(page);
    await body.set({ [trouble]: true, replies: false });
    await button(page, '레드 플로우').click();
    await page.clock.runFor(3_100);
    await expect(page.getByRole('alert')).toContainText(FAILED);
    await body.set({ [trouble]: false, replies: true });
    await button(page, '블루 브리딩').click();
    await page.clock.runFor(100);
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect((await body.commands()).at(-1)).toBe(BLUE_BREATHING);
  });
}

test('조명이 안 바뀐 채 밝기만 바뀌면 알림이 남는다', async ({ page, body }) => {
  await stopClock(page);
  await openConnected(page);
  await body.set({ replies: false });
  await button(page, '레드 플로우').click();
  await page.clock.runFor(3_100);
  await body.set({ replies: true });
  await page.getByRole('slider', { name: '밝기' }).press('ArrowLeft');
  await page.clock.runFor(100);
  await expect(page.getByRole('alert')).toContainText(FAILED);
});

test('밀려서 보내지 않은 명령은 답이 없다고 치지 않는다', async ({ page, body }) => {
  await stopClock(page);
  await openConnected(page);
  await page.clock.runFor(100);
  await body.forget();
  for (const name of ['레드 플로우', '화이트 솔리드', '블루 브리딩']) await button(page, name).click();
  await page.clock.runFor(5_000);
  expect(await body.commands()).toEqual([RED_FLOW, BLUE_BREATHING]);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('베이스만 못 바꿨으면 다시 적용은 베이스에만 보낸다', async ({ page, body, stand }) => {
  await stopClock(page);
  await openBothConnected(page);
  await stand.set({ replies: false });
  await button(page, '레드 플로우').click();
  await page.clock.runFor(3_100);
  await stand.set({ replies: true });
  await body.forget();
  await stand.forget();
  await button(page, '다시 적용').click();
  await page.clock.runFor(100);
  expect(await stand.commands()).toEqual([RED_FLOW]);
  expect(await body.commands()).toEqual([]);
});

test('베이스를 미룬 뒤 자동 연결이 막힌 휴대폰에서 다시 열어도 묻지 않는다', async ({ page }) => {
  await openConnected(page);
  await reopenConnected(page);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(title(page)).toHaveText('조명을 골라 주세요');
});

test('끄지 못했으면 알리고, 다시 적용을 누르면 꺼진다', async ({ page, body }) => {
  await stopClock(page);
  await openConnected(page);
  await button(page, '레드 플로우').click();
  await page.clock.runFor(100);
  await body.set({ rejects: true });
  await button(page, '끄기').click();
  await page.clock.runFor(2_500);
  await expect(page.getByRole('alert')).toContainText(FAILED);
  await body.set({ rejects: false });
  await button(page, '다시 적용').click();
  await page.clock.runFor(100);
  expect(await body.leds()).toEqual(Array(17).fill('#000000'));
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('베이스만 끊긴 채 베이스에만 켜는 조명을 누르면 베이스를 연결한 뒤 켠다', async ({ page, body, stand }) => {
  await stopClock(page);
  await openBothConnected(page);
  await page.getByRole('tab', { name: '내 조명' }).click();
  await button(page, '조명 만들기').click();
  await button(page, '베이스만').click();
  await button(page, '저장').click();
  await page.clock.runFor(200);
  await stand.drop();
  for (const gadget of [body, stand]) await gadget.forget();
  await button(page, '블루 브리딩').click();
  await expect(status(page)).toHaveText('본체, 베이스 연결됨');
  await page.clock.runFor(100);
  expect(await stand.commands()).toEqual([HELLO, BLUE_BREATHING]);
  expect(await body.commands()).toEqual([]);
});
