import type { Page } from '@playwright/test';
import { expect, openBothConnected, openConnected, press, test } from './app.ts';
import type { GadgetName } from './fake/bluetooth.ts';

const HELLO = '55 AA 01 01 00 00 00';
const RED_FLOW = '55 AA 02 0B 01 05 23 FF 38 00 00 00 50 58 00 00 00';
const OTHERS = { 본체: '632-29a0b1c2d3e4f', 베이스: '632-28f7e6d5c4b3a' };
const PICKED_STAND = '베이스를 골랐어요. 본체를 골라 주세요';
const PICKED_BODY = '본체를 골랐어요. 베이스를 골라 주세요';

const status = (page: Page) => page.getByRole('status');
const pick = (page: Page, picks: GadgetName | null) =>
  page.evaluate((picks) => { window.fakeBluetooth.options.picks = picks; }, picks);
const choosers = (page: Page) => page.evaluate(() => window.fakeBluetooth.choosers);

test.describe('이름이 다른 본체와 베이스를', () => {
  test.use({ fake: { remembers: true, names: OTHERS } });

  test('골라 연결하고, 다시 열면 고르는 창 없이 연결된다', async ({ page, body, stand }) => {
    await openBothConnected(page);
    // 연결된 본체는 베이스를 고르는 창에 나오지 않는다.
    expect(await choosers(page)).toEqual([['본체', '베이스'], ['베이스']]);
    await press(page, '레드 플로우');
    await page.reload();
    await expect(status(page)).toHaveText('본체, 베이스 연결됨');
    for (const gadget of [body, stand]) await expect.poll(() => gadget.commands()).toEqual([HELLO, RED_FLOW]);
    expect(await choosers(page)).toEqual([]);
  });

  test('직접 끊고 다시 열어도, 연결을 누르면 고르는 창 없이 연결된다', async ({ page }) => {
    await openConnected(page);
    await press(page, '설정');
    await press(page, '본체 연결 끊기');
    await press(page, '뒤로');
    await page.reload();
    await press(page, '연결하기');
    await expect(status(page)).toHaveText('본체 연결됨');
    expect(await choosers(page)).toEqual([]);
  });
});

test.describe('자동 연결이 막힌 휴대폰에서', () => {
  test.use({ fake: { names: OTHERS } });
  test('다시 열어 연결하면 고르는 창에 전에 고른 기기만 나온다', async ({ page }) => {
    await openBothConnected(page);
    await page.reload();
    await press(page, '연결하기');
    await expect(status(page)).toHaveText('본체 연결됨');
    await press(page, '연결하기');
    await expect(status(page)).toHaveText('본체, 베이스 연결됨');
    expect(await choosers(page)).toEqual([['본체'], ['베이스']]);
  });
});

test.describe('기기 이름을 저장하지 않던 앱을 쓰던 휴대폰은', () => {
  test.use({ fake: { remembers: true, remembered: ['본체', '베이스'] } });
  test('다시 설정하지 않아도 둘 다 연결된다', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('gadgets', JSON.stringify({
      body: { known: true, closed: false }, stand: { known: true, closed: false }, standPostponed: false,
    })));
    await page.goto('/');
    await expect(status(page)).toHaveText('본체, 베이스 연결됨');
    expect(await choosers(page)).toEqual([]);
  });
});

test.describe('본체 자리에서 베이스를 고르면', () => {
  test.use({ fake: { remembers: true, names: OTHERS, picks: '베이스' } });

  test('연결을 끊고 알린 뒤 다시 고르게 한다', async ({ page, stand }) => {
    await page.goto('/');
    await press(page, '연결하기');
    await expect(page.getByRole('alert')).toHaveText(PICKED_STAND);
    expect((await stand.state()).connected).toBe(false);

    await pick(page, null);
    await press(page, '다시 고르기');
    await expect(page.getByRole('heading')).toHaveText('베이스도 연결할까요?');
    await expect(page.getByRole('alert')).toHaveCount(0);
    await press(page, '연결하기');
    await expect(status(page)).toHaveText('본체, 베이스 연결됨');
  });

  test('그래도 연결을 누르면 고르는 창 없이 연결하고, 다시 열어도 막지 않는다', async ({ page, stand }) => {
    await page.goto('/');
    await press(page, '연결하기');
    await press(page, '그래도 연결');
    await expect(page.getByRole('heading')).toHaveText('베이스도 연결할까요?');
    expect((await stand.state()).connected).toBe(true);
    expect(await choosers(page)).toHaveLength(1);
    await press(page, '나중에');
    await page.reload();
    await expect(status(page)).toHaveText('본체 연결됨');
    expect((await stand.state()).connected).toBe(true);
  });
});

test('베이스 자리에서 본체를 고르면 알리고, 설정에서도 그대로 연결할 수 있다', async ({ page, body, stand }) => {
  await openConnected(page);
  await press(page, '설정');
  await press(page, '본체 연결 끊기');
  await pick(page, '본체');
  await press(page, '베이스 연결');
  await expect(page.getByRole('alert')).toHaveText(PICKED_BODY);
  expect((await body.state()).connected).toBe(false);

  // 본체 자리에서 쓰던 기기를 베이스 자리로 옮기면, 본체는 처음부터 다시 고른다.
  await press(page, '그래도 연결');
  await expect(page.getByRole('button', { name: '베이스 연결 끊기' })).toBeVisible();
  await press(page, '뒤로');
  await expect(page.getByRole('heading')).toHaveText('본체를 연결해 주세요');
  expect((await stand.state()).connected).toBe(false);
});

test('첫 화면에서 베이스에만 켜는 조명을 누르고 다른 본체를 고르면 그 자리에서 알린다', async ({ page, stand }) => {
  await openConnected(page);
  await page.getByRole('tab', { name: '내 조명' }).click();
  await press(page, '조명 만들기');
  await press(page, '베이스만');
  await press(page, '저장');
  await stand.set({ kind: 0 });
  await press(page, '블루 브리딩');
  await expect(page.getByRole('alert')).toContainText(PICKED_BODY);
  await stand.set({ kind: 2 });
  await press(page, '다시 고르기');
  await expect(status(page)).toHaveText('본체, 베이스 연결됨');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

for (const [when, switches] of [['모르는 종류로 답하면', { kind: 9 }], ['인사에 답하지 않으면', { replies: false }]] as const) {
  test.describe(`고른 기기가 ${when}`, () => {
    test.use({ fake: { names: OTHERS, gadgets: { 본체: switches } } });
    test('고른 대로 연결한다', async ({ page, body }) => {
      await page.goto('/');
      await press(page, '연결하기');
      await expect(page.getByRole('heading')).toHaveText('베이스도 연결할까요?');
      expect(await body.commands()).toEqual([HELLO]);
    });
  });
}

test('써 온 본체 대신 다른 본체를 설정에서 고른다', async ({ page }) => {
  await openConnected(page);
  await press(page, '설정');
  await expect(page.getByRole('button', { name: '다른 본체 고르기' })).toHaveCount(0);
  await press(page, '본체 연결 끊기');
  await press(page, '다른 본체 고르기');
  await expect(page.getByRole('button', { name: '본체 연결 끊기' })).toBeVisible();
  expect((await choosers(page)).at(-1)).toEqual(['본체', '베이스']);
});
