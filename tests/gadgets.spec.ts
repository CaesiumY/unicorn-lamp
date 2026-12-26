import type { Page } from '@playwright/test';
import { BLUE_BREATHING, expect, openBothConnected, openConnected, press, reopenBothConnected, test, willPick } from './app.ts';

const HELLO = '55 AA 01 01 00 00 00';
const RED_FLOW = '55 AA 02 0B 01 05 23 FF 38 00 00 00 50 58 00 00 00';
const RED = Array(17).fill('#FF2338');

const title = (page: Page) => page.getByRole('heading', { level: 1 });
const status = (page: Page) => page.getByRole('status');
const rows = (page: Page) => page.locator('.gadget');
const row = (page: Page, nth: number) => rows(page).nth(nth - 1).getByRole('status');

test('기기를 더하면 설정에 머물고, 켜져 있던 조명이 새 기기에도 켜진다', async ({ page, body, stand }) => {
  await openConnected(page);
  await press(page, '레드 플로우');
  await expect.poll(() => body.commands()).toEqual([HELLO, RED_FLOW]);
  expect(await stand.commands()).toEqual([]);

  await press(page, '설정');
  await press(page, '기기 추가');
  await expect(row(page, 2)).toHaveText('연결됨');
  await expect(title(page)).toHaveText('설정');
  await expect.poll(() => stand.commands()).toEqual([HELLO, RED_FLOW]);
  expect(await body.commands()).toEqual([HELLO, RED_FLOW]);
  await press(page, '뒤로');
  await expect(status(page)).toHaveText('기기 2개 연결됨');
});

for (const [slow, quick] of [['본체', '베이스'], ['베이스', '본체']] as const) {
  test(`${slow}가 느리고 답하지 않아도 ${quick}는 바로 바뀐다`, async ({ page, body, stand }) => {
    await openBothConnected(page);
    const [slowOne, quickOne] = slow === '본체' ? [body, stand] : [stand, body];
    await slowOne.set({ stalls: true, replies: false });
    await page.getByRole('button', { name: '블루 브리딩' }).click();
    await page.getByRole('button', { name: '레드 플로우' }).click();
    await expect.poll(async () => (await quickOne.commands()).at(-1)).toBe(RED_FLOW);
    expect((await slowOne.commands()).at(-1)).toBe(BLUE_BREATHING);
  });
}

test('밝기를 바꾸면 본체와 베이스가 함께 바뀐다', async ({ page, body, stand }) => {
  await openBothConnected(page);
  await page.getByRole('button', { name: '레드 플로우' }).click();
  await page.getByRole('slider', { name: '밝기' }).press('ArrowLeft');
  await expect(page.getByText('밝기 79%')).toBeVisible();
  for (const gadget of [body, stand]) {
    await expect.poll(() => gadget.commands()).toEqual([HELLO, RED_FLOW, '55 AA 03 01 4F 00 00']);
  }
});

test('다시 열어 연결하면 본체와 베이스에 마지막 조명과 밝기가 켜진다', async ({ page, body, stand }) => {
  await openBothConnected(page);
  await page.getByRole('button', { name: '레드 플로우' }).click();
  await page.getByRole('slider', { name: '밝기' }).press('ArrowLeft');
  await expect(page.getByText('밝기 79%')).toBeVisible();

  await reopenBothConnected(page);
  for (const gadget of [body, stand]) {
    await expect.poll(() => gadget.commands()).toEqual([HELLO, RED_FLOW.replace(' 50 58 ', ' 4F 58 ')]);
  }
});

test('설정에서 본체와 베이스를 따로 끊고 다시 연결한다', async ({ page, body, stand }) => {
  await openBothConnected(page);
  await page.getByRole('button', { name: '설정' }).click();
  await expect(page.getByText('연결됨')).toHaveCount(2);

  await page.getByRole('button', { name: '기기 2 연결 끊기' }).click();
  await expect(page.getByRole('button', { name: '기기 2 연결', exact: true })).toHaveText('연결');
  expect((await stand.state()).connected).toBe(false);
  expect((await body.state()).connected).toBe(true);
  await page.getByRole('button', { name: '기기 2 연결', exact: true }).click();
  await expect(page.getByRole('button', { name: '기기 2 연결 끊기' })).toBeVisible();

  await page.getByRole('button', { name: '기기 1 연결 끊기' }).click();
  await expect(page.getByRole('button', { name: '기기 1 연결', exact: true })).toBeVisible();
  expect((await body.state()).connected).toBe(false);
  expect((await stand.state()).connected).toBe(true);
  await page.getByRole('button', { name: '기기 1 연결', exact: true }).click();
  await expect(page.getByRole('button', { name: '기기 1 연결 끊기' })).toBeVisible();
  await page.getByRole('button', { name: '뒤로' }).click();
  await expect(page.getByRole('status')).toHaveText('기기 2개 연결됨');
});

test.describe('기기를 기억하는 휴대폰에서', () => {
  test.use({ fake: { remembers: true } });
  test('설정에서 끊은 기기는 저절로 다시 연결되지 않는다', async ({ page, body, stand }) => {
    await page.clock.install();
    await openBothConnected(page);
    await page.getByRole('button', { name: '설정' }).click();
    await page.getByRole('button', { name: '기기 2 연결 끊기' }).click();
    await page.getByRole('button', { name: '기기 1 연결 끊기' }).click();
    await expect(page.getByText('연결 안 됨')).toHaveCount(2);

    await page.clock.runFor(120_000);
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.clock.runFor(120_000);
    for (const gadget of [body, stand]) expect(await gadget.commands()).toEqual([HELLO]);
    await expect(page.getByText('연결 안 됨')).toHaveCount(2);
  });
});

test('휴대폰의 뒤로 가기로 설정에서 첫 화면으로 돌아온다', async ({ page }) => {
  await openConnected(page);
  await page.getByRole('button', { name: '설정' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('설정');
  await page.goBack();
  await expect(page.getByRole('status')).toHaveText('연결됨');

  // 화면의 뒤로를 눌러도 기록이 쌓이지 않아, 다음 뒤로 가기는 앱을 나간다.
  await page.getByRole('button', { name: '설정' }).click();
  await page.getByRole('button', { name: '뒤로' }).click();
  await expect(page.getByRole('status')).toHaveText('연결됨');
  await page.goBack();
  expect(page.url()).toBe('about:blank');
});

test('쓰던 기기를 또 고르면 알리고, 끊거나 두 번 연결하지 않는다', async ({ page, body }) => {
  await openConnected(page);
  await press(page, '설정');
  await willPick(page, '본체');
  await press(page, '기기 추가');
  await expect(page.getByText('이미 연결한 기기예요')).toBeVisible();
  await expect(rows(page)).toHaveCount(1);
  expect((await body.state()).connected).toBe(true);
  expect(await body.attempts()).toHaveLength(1);

  await press(page, '뒤로');
  await expect(status(page)).toHaveText('연결됨');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await press(page, '설정');
  await expect(page.getByText('이미 연결한 기기예요')).toHaveCount(0);
});

test('더하려다 연결하지 못하면 알리고, 쓰던 기기는 그대로다', async ({ page, body, stand }) => {
  await openConnected(page);
  await press(page, '레드 브리딩');
  await press(page, '설정');
  await stand.set({ refusals: 1 });
  await press(page, '기기 추가');
  await expect(page.getByText('연결하지 못했어요')).toBeVisible();
  await expect(rows(page)).toHaveCount(1);
  expect(await body.state()).toMatchObject({ connected: true, leds: RED });

  await press(page, '기기 추가');
  await expect(row(page, 2)).toHaveText('연결됨');
  await expect(page.getByText('연결하지 못했어요')).toHaveCount(0);
});

test('더하려다 고르는 창을 닫으면 아무 일도 없다', async ({ page, body }) => {
  await openConnected(page);
  await press(page, '설정');
  await page.evaluate(() => { window.fakeBluetooth.options.cancelsChooser = true; });
  await press(page, '기기 추가');
  await expect(page.getByRole('button', { name: '기기 추가' })).toBeEnabled();
  await expect(rows(page)).toHaveCount(1);
  expect((await body.state()).connected).toBe(true);
});

test('저절로 다시 연결하는 중인 기기를 또 고르면, 하던 연결을 바로 이어서 한다', async ({ page, body }) => {
  await page.clock.install({ time: 0 });
  await openConnected(page);
  await page.clock.pauseAt(60_000);
  await press(page, '설정');
  await body.set({ refusals: 1 });
  await body.drop();
  await page.clock.runFor(1000);
  await expect(row(page, 1)).toHaveText('다시 연결하는 중');
  const before = (await body.attempts()).length;
  await willPick(page, '본체');
  await press(page, '기기 추가');
  await expect(row(page, 1)).toHaveText('연결됨');
  await page.clock.runFor(60_000);
  await expect(rows(page)).toHaveCount(1);
  expect(await body.attempts()).toHaveLength(before + 1);
  expect((await body.state()).connected).toBe(true);
});

test('포기한 연결이 늦게 붙어도 남기지 않고, 다시 고르면 그 기기 하나로 연결한다', async ({ page, stand }) => {
  await page.clock.install({ time: 0 });
  await openConnected(page);
  await page.clock.pauseAt(60_000);
  await press(page, '설정');
  await stand.set({ hangs: true });
  await press(page, '기기 추가');
  await page.clock.runFor(10_020);
  await expect(page.getByText('연결하지 못했어요')).toBeVisible();
  await stand.set({ hangs: false });
  await page.clock.runFor(100);
  expect((await stand.state()).connected).toBe(false);

  await stand.set({ hangs: true });
  await press(page, '기기 추가');
  await page.clock.runFor(10_020);
  await press(page, '기기 추가');
  await page.clock.runFor(40);
  await stand.set({ hangs: false });
  await page.clock.runFor(1000);
  await expect(row(page, 2)).toHaveText('연결됨');
  await expect(rows(page)).toHaveCount(2);
  expect((await stand.state()).connected).toBe(true);
});

test('연결을 끊은 기기만 지울 수 있고, 모두 지우면 처음 연결부터 시작한다', async ({ page }) => {
  await openBothConnected(page);
  await press(page, '레드 플로우');
  await press(page, '설정');
  await expect(page.getByRole('button', { name: /지우기/ })).toHaveCount(0);
  await press(page, '기기 1 연결 끊기');
  await press(page, '기기 1 지우기');
  await expect(rows(page)).toHaveCount(1);
  await expect(row(page, 1)).toHaveText('연결됨');
  await press(page, '뒤로');
  await expect(status(page)).toHaveText('연결됨');

  await press(page, '설정');
  await press(page, '기기 1 연결 끊기');
  await press(page, '기기 1 지우기');
  await press(page, '뒤로');
  await expect(title(page)).toHaveText('기기를 연결해 주세요');
  await expect(page.getByRole('button')).toHaveText(['연결하기']);
  // 마지막 조명은 기억한다.
  await press(page, '연결하기');
  await expect(title(page)).toHaveText('레드 플로우');
});

test('연결하지 못한 뒤 저절로 다시 연결하거나 끊으면 지금 상태가 보인다', async ({ page, body }) => {
  await page.clock.install();
  await openConnected(page);
  await body.set({ refusals: 99 });
  await body.drop();
  await expect(title(page)).toHaveText('다시 연결하는 중');
  await page.clock.runFor(70_000);
  await press(page, '설정');
  await press(page, '기기 1 연결');
  await expect(row(page, 1)).toHaveText('연결하지 못했어요');
  await body.set({ hangs: true });
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(row(page, 1)).toHaveText('다시 연결하는 중');
  await press(page, '기기 1 연결 끊기');
  await expect(row(page, 1)).toHaveText('연결 안 됨');
});

test.describe('다시 열었을 때', () => {
  const NAMES = { 본체: '632-같은 이름', 베이스: '632-같은 이름' };

  test.describe('기기를 기억하는 휴대폰에서', () => {
    test.use({ fake: { remembers: true, names: NAMES } });

    test('이름이 같은 두 기기를 각각 다시 연결한다', async ({ page, body, stand }) => {
      await openBothConnected(page);
      await page.reload();
      await expect(status(page)).toHaveText('기기 2개 연결됨');
      for (const gadget of [body, stand]) expect(await gadget.attempts()).toHaveLength(1);
    });

    test('지운 기기에는 저절로 연결하지 않는다', async ({ page, stand }) => {
      await openBothConnected(page);
      await press(page, '설정');
      await press(page, '기기 2 연결 끊기');
      await press(page, '기기 2 지우기');
      await press(page, '뒤로');
      await page.reload();
      await expect(status(page)).toHaveText('연결됨');
      expect(await stand.attempts()).toEqual([]);
    });
  });

  test.describe('본체와 베이스를 나눠 저장하던 첫 버전을 쓰던 휴대폰에서', () => {
    test.use({ fake: { remembers: true, remembered: ['본체', '베이스'] } });
    for (const [what, stand, text] of [['둘 다', true, '기기 2개 연결됨'], ['본체만', false, '연결됨']] as const) {
      test(`${what} 쓰던 사람은 다시 고르지 않아도 된다`, async ({ page }) => {
        await page.addInitScript((known) => localStorage.setItem('gadgets', JSON.stringify({
          body: { known: true, closed: false }, stand: { known, closed: false }, standPostponed: !known,
        })), stand);
        await page.goto('/');
        await expect(status(page)).toHaveText(text);
        await expect(page.getByRole('alert')).toHaveCount(0);
      });
    }

    test('쓴 적이 없으면 허락된 기기가 있어도 처음 연결부터 시작한다', async ({ page, body }) => {
      await page.goto('/');
      await expect(title(page)).toHaveText('기기를 연결해 주세요');
      expect(await body.attempts()).toEqual([]);
    });
  });

  test('브라우저가 붙인 id가 바뀌어도 같은 이름이면 그 자리에 연결한다', async ({ page }) => {
    await openConnected(page);
    await page.addInitScript(() => { Object.assign(window.fakeBluetooth.gadgets.본체, { id: '바뀐 값' }); });
    await page.reload();
    await press(page, '연결하기');
    await expect(status(page)).toHaveText('연결됨');
    await press(page, '설정');
    await expect(rows(page)).toHaveCount(1);
  });

  for (const broken of ['{"a":', '3', '[{"name":3},null]']) {
    test(`저장된 기기가 ${broken}처럼 깨져 있으면 처음 연결부터 시작한다`, async ({ page }) => {
      await page.addInitScript((value) => localStorage.setItem('linked-gadgets', value), broken);
      await page.goto('/');
      await expect(title(page)).toHaveText('기기를 연결해 주세요');
      await expect(page.getByRole('tab')).toHaveCount(0);
    });
  }
});

test('첫 화면에서 연결한 결과도 그 자리에서 알리고, 설정까지 따라가지 않는다', async ({ page, stand }) => {
  await openBothConnected(page);
  await page.goto('/');
  await press(page, '연결하기');
  await willPick(page, '본체');
  await press(page, '연결하기');
  await expect(page.getByRole('alert')).toContainText('이미 연결한 기기예요');
  await stand.set({ refusals: 1 });
  await willPick(page, '베이스');
  await press(page, '연결하기');
  await expect(page.getByRole('alert')).toContainText('연결하지 못했어요');
  await press(page, '설정');
  await expect(page.getByText(/이미 연결한|연결하지 못했어요/)).toHaveCount(0);
});

test('연결하지 못했다는 말은 연결되면 사라진다', async ({ page, body }) => {
  await openConnected(page);
  await page.clock.install();
  await press(page, '설정');
  await body.set({ hangs: true });
  await body.drop();
  await expect(row(page, 1)).toHaveText('다시 연결하는 중');
  await body.set({ hangs: false, refusals: 1 });
  await willPick(page, '본체');
  await press(page, '기기 추가');
  await expect(page.getByText('연결하지 못했어요')).toBeVisible();
  await page.clock.runFor(70_000);
  await expect(row(page, 1)).toHaveText('연결됨');
  await expect(page.getByText('연결하지 못했어요')).toHaveCount(0);
});

test('직접 끊은 기기는 첫 화면에서 알리지 않고, 연결하기는 다른 기기를 고르게 한다', async ({ page, body, stand }) => {
  await openBothConnected(page);
  await press(page, '설정');
  await press(page, '기기 2 연결 끊기');
  await expect(row(page, 2)).toHaveText('연결 안 됨');
  await press(page, '뒤로');
  await expect(status(page)).toHaveText('기기 1개 연결됨');
  await expect(page.getByRole('alert')).toHaveCount(0);

  await press(page, '설정');
  await press(page, '기기 2 연결');
  await expect(row(page, 2)).toHaveText('연결됨');
  await press(page, '뒤로');
  await page.goto('/');
  await press(page, '연결하기');
  await expect(status(page)).toHaveText('기기 1개 연결됨');
  await press(page, '설정');
  await press(page, '기기 1 연결 끊기');
  await expect(row(page, 1)).toHaveText('연결 안 됨');
  await press(page, '뒤로');
  await willPick(page, '베이스');
  await press(page, '연결하기');
  await expect(status(page)).toHaveText('기기 1개 연결됨');
  expect((await stand.state()).connected).toBe(true);
  expect((await body.state()).connected).toBe(false);
});

test('더하는 중에 앱을 닫으면, 연결해 보지 못한 기기는 기억하지 않는다', async ({ page, stand }) => {
  await openConnected(page);
  await press(page, '설정');
  await stand.set({ hangs: true });
  await press(page, '기기 추가');
  await press(page, '기기 1 연결 끊기');
  await expect(row(page, 1)).toHaveText('연결 안 됨');
  // 다시 열어도 보던 설정이 보인다.
  await page.reload();
  await expect(title(page)).toHaveText('설정');
  await expect(rows(page)).toHaveCount(1);
});

test.describe('이름이 같은 기기가 둘일 때', () => {
  const names = { 본체: '632-같은 이름', 베이스: '632-같은 이름' };

  test.describe('기기를 기억하는 휴대폰에서', () => {
    test.use({ fake: { remembers: true, names } });
    test('첫째를 지우고 다시 열면 남은 기기에만 연결한다', async ({ page, body, stand }) => {
      await openBothConnected(page);
      await press(page, '설정');
      await press(page, '기기 1 연결 끊기');
      await press(page, '기기 1 지우기');
      await expect(rows(page)).toHaveCount(1);
      await press(page, '뒤로');
      await page.goto('/');
      await expect(status(page)).toHaveText('연결됨');
      expect(await stand.attempts()).toHaveLength(1);
      expect(await body.attempts()).toEqual([]);
    });
  });

  test.describe('자동 연결이 막힌 휴대폰에서', () => {
    test.use({ fake: { names } });
    test('둘째를 고르면 둘째 자리에 연결한다', async ({ page }) => {
      await openBothConnected(page);
      await page.goto('/');
      await willPick(page, '베이스');
      await press(page, '연결하기');
      await expect(status(page)).toHaveText('기기 1개 연결됨');
      await press(page, '설정');
      await expect(row(page, 1)).toHaveText('연결 안 됨');
      await expect(row(page, 2)).toHaveText('연결됨');
    });

    test('다른 기기를 더하려다 실패해도 쓰던 기기의 자리를 차지하지 않는다', async ({ page, stand }) => {
      await openConnected(page);
      await page.goto('/');
      await press(page, '설정');
      await stand.set({ refusals: 1 });
      await willPick(page, '베이스');
      await press(page, '기기 추가');
      await expect(page.locator('.add-gadget').getByRole('status')).toHaveText('연결하지 못했어요');
      await willPick(page, '본체');
      await press(page, '기기 추가');
      await expect(row(page, 1)).toHaveText('연결됨');
      await expect(rows(page)).toHaveCount(1);
    });
  });
});

test.describe('첫 버전에서 직접 끊어 둔 기기는', () => {
  test.use({ fake: { remembers: true, remembered: ['본체'] } });
  test('옮긴 뒤에도 저절로 연결하지 않는다', async ({ page, body }) => {
    await page.addInitScript(() => localStorage.setItem('gadgets', JSON.stringify({ body: { known: true, closed: true }, stand: { known: false, closed: false } })));
    await page.goto('/');
    await expect(page.getByRole('button', { name: '연결하기' })).toBeVisible();
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    expect(await body.attempts()).toEqual([]);
  });
});

test('더하는 중에 첫 화면으로 가도, 연결하지 못하면 거기서 알린다', async ({ page, stand }) => {
  await page.clock.install();
  await openConnected(page);
  await press(page, '설정');
  await stand.set({ hangs: true });
  await press(page, '기기 추가');
  await press(page, '뒤로');
  await expect(status(page)).toHaveText(/연결됨/);
  await page.clock.runFor(11_000);
  await expect(page.getByRole('alert')).toContainText('연결하지 못했어요');
  // 거기서 바로 다시 고를 수 있다.
  await stand.set({ hangs: false });
  await page.clock.runFor(100);
  await press(page, '연결하기');
  await expect(status(page)).toHaveText('기기 2개 연결됨');
});

test.describe('첫 버전의 기록에서 이름으로 찾은 기기는', () => {
  test.use({ fake: { remembers: true, remembered: ['본체'] } });
  test('다시 골라 실패해도 잊지 않고, 앱으로 돌아오면 다시 연결한다', async ({ page, body }) => {
    await page.clock.install();
    await page.addInitScript(() => {
      localStorage.setItem('gadgets', JSON.stringify({ body: { known: true, closed: false }, stand: { known: false, closed: false } }));
      window.fakeBluetooth.gadgets.본체.switches.hangs = true;
    });
    await page.goto('/');
    await expect(title(page)).toHaveText('다시 연결하는 중');
    await press(page, '설정');
    await press(page, '기기 추가');
    await page.clock.runFor(40_000);
    await expect(page.locator('.add-gadget').getByRole('status')).toHaveText('연결하지 못했어요');
    await body.set({ hangs: false });
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.clock.runFor(1000);
    await expect(row(page, 1)).toHaveText('연결됨');
  });
});

test('연결된 기기가 없을 때 처음 보는 기기를 골라 실패해도 알린다', async ({ page, stand }) => {
  await openConnected(page);
  await page.goto('/');
  await stand.set({ refusals: 1 });
  await willPick(page, '베이스');
  await press(page, '연결하기');
  await expect(page.getByText('연결하지 못했어요')).toBeVisible();
  await expect(title(page)).toHaveText('기기를 연결해 주세요');
});
