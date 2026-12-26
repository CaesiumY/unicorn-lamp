import { expect, openBothConnected, openConnected, reopenConnected, test } from './app.ts';

const HELLO = '55 AA 01 01 00 00 00';
const BLUE_BREATHING = '55 AA 02 0B 01 02 5B 2B FF 00 00 00 50 58 00 00 00';
const RED_FLOW = '55 AA 02 0B 01 05 23 FF 38 00 00 00 50 58 00 00 00';

test('본체를 연결하면 베이스를 묻고, 연결하면 조명이 둘 다에서 바뀐다', async ({ page, body, stand }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '연결하기' }).click();
  await expect(page.getByRole('heading')).toHaveText('베이스도 연결할까요?');
  await expect(page.getByText('본체는 연결됐어요')).toBeVisible();
  await expect(page.getByRole('button')).toHaveText(['연결하기', '나중에']);
  expect(await stand.commands()).toEqual([]);

  await page.getByRole('button', { name: '연결하기' }).click();
  await expect(page.getByRole('status')).toHaveText('본체, 베이스 연결됨');
  await page.getByRole('button', { name: '레드 플로우' }).click();
  for (const gadget of [body, stand]) await expect.poll(() => gadget.commands()).toEqual([HELLO, RED_FLOW]);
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

  await reopenConnected(page);
  await page.getByRole('button', { name: '연결하기' }).click();
  await expect(page.getByRole('status')).toHaveText('본체, 베이스 연결됨');
  for (const gadget of [body, stand]) {
    await expect.poll(() => gadget.commands()).toEqual([HELLO, RED_FLOW.replace(' 50 58 ', ' 4F 58 ')]);
  }
});

test.describe('베이스 전원이 꺼져 있으면', () => {
  test.use({ fake: { gadgets: { 베이스: { powered: false } } } });
  test('본체가 대신 연결되지 않고, 다시 누르거나 미룰 수 있다', async ({ page, body }) => {
    await page.goto('/');
    await page.getByRole('button', { name: '연결하기' }).click();
    await expect(page.getByRole('heading')).toHaveText('베이스도 연결할까요?');
    await page.getByRole('button', { name: '연결하기' }).click();
    await expect(page.getByRole('button', { name: '연결하기' })).toBeEnabled();
    await expect(page.getByRole('heading')).toHaveText('베이스도 연결할까요?');
    await page.getByRole('button', { name: '나중에' }).click();
    await expect(page.getByRole('status')).toHaveText('본체 연결됨');
    expect(await body.commands()).toEqual([HELLO]);
  });
});

test.describe('본체 전원이 꺼져 있으면', () => {
  test.use({ fake: { gadgets: { 본체: { powered: false } } } });
  test('베이스가 대신 연결되지 않는다', async ({ page, stand }) => {
    await page.goto('/');
    await page.getByRole('button', { name: '연결하기' }).click();
    await expect(page.getByRole('button', { name: '연결하기' })).toBeEnabled();
    await expect(page.getByRole('heading')).toHaveText('본체를 연결해 주세요');
    expect((await stand.state()).connected).toBe(false);
  });
});

test.describe('베이스가 연결을 거부하면', () => {
  test.use({ fake: { gadgets: { 베이스: { refusals: 2 } } } });
  test('처음 안내와 설정에서 알려 주고 다시 누를 수 있다', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: '연결하기' }).click();
    await expect(page.getByRole('heading')).toHaveText('베이스도 연결할까요?');
    await page.getByRole('button', { name: '연결하기' }).click();
    await expect(page.getByRole('alert')).toHaveText('연결하지 못했어요. 다시 눌러 주세요');
    await page.getByRole('button', { name: '나중에' }).click();

    await page.getByRole('button', { name: '설정' }).click();
    await expect(page.getByText('연결 안 됨')).toBeVisible();
    await page.getByRole('button', { name: '베이스 연결', exact: true }).click();
    await expect(page.getByText('연결하지 못했어요')).toBeVisible();
    await page.getByRole('button', { name: '베이스 연결', exact: true }).click();
    await expect(page.getByRole('button', { name: '베이스 연결 끊기' })).toBeVisible();
  });
});

test('미룬 베이스를 설정에서 연결하면 켜져 있던 조명이 베이스에도 켜진다', async ({ page, body, stand }) => {
  await openConnected(page);
  await page.getByRole('button', { name: '레드 플로우' }).click();
  await expect.poll(() => body.commands()).toEqual([HELLO, RED_FLOW]);
  expect(await stand.commands()).toEqual([]);

  await page.getByRole('button', { name: '설정' }).click();
  await page.getByRole('button', { name: '베이스 연결', exact: true }).click();
  await expect.poll(() => stand.commands()).toEqual([HELLO, RED_FLOW]);
  expect(await body.commands()).toEqual([HELLO, RED_FLOW]);
  await page.getByRole('button', { name: '뒤로' }).click();
  await expect(page.getByRole('status')).toHaveText('본체, 베이스 연결됨');
});

test('설정에서 본체와 베이스를 따로 끊고 다시 연결한다', async ({ page, body, stand }) => {
  await openBothConnected(page);
  await page.getByRole('button', { name: '설정' }).click();
  await expect(page.getByText('연결됨')).toHaveCount(2);

  await page.getByRole('button', { name: '베이스 연결 끊기' }).click();
  await expect(page.getByRole('button', { name: '베이스 연결', exact: true })).toHaveText('연결');
  expect((await stand.state()).connected).toBe(false);
  expect((await body.state()).connected).toBe(true);
  await page.getByRole('button', { name: '베이스 연결', exact: true }).click();
  await expect(page.getByRole('button', { name: '베이스 연결 끊기' })).toBeVisible();

  await page.getByRole('button', { name: '본체 연결 끊기' }).click();
  await expect(page.getByRole('button', { name: '본체 연결', exact: true })).toBeVisible();
  expect((await body.state()).connected).toBe(false);
  expect((await stand.state()).connected).toBe(true);
  await page.getByRole('button', { name: '본체 연결', exact: true }).click();
  await expect(page.getByRole('button', { name: '본체 연결 끊기' })).toBeVisible();
  await page.getByRole('button', { name: '뒤로' }).click();
  await expect(page.getByRole('status')).toHaveText('본체, 베이스 연결됨');
});

test.describe('기기를 기억하는 휴대폰에서', () => {
  test.use({ fake: { remembers: true } });
  test('설정에서 끊은 기기는 저절로 다시 연결되지 않는다', async ({ page, body, stand }) => {
    await page.clock.install();
    await openBothConnected(page);
    await page.getByRole('button', { name: '설정' }).click();
    await page.getByRole('button', { name: '베이스 연결 끊기' }).click();
    await page.getByRole('button', { name: '본체 연결 끊기' }).click();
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
  await expect(page.getByRole('status')).toHaveText('본체 연결됨');

  // 화면의 뒤로를 눌러도 기록이 쌓이지 않아, 다음 뒤로 가기는 앱을 나간다.
  await page.getByRole('button', { name: '설정' }).click();
  await page.getByRole('button', { name: '뒤로' }).click();
  await expect(page.getByRole('status')).toHaveText('본체 연결됨');
  await page.goBack();
  expect(page.url()).toBe('about:blank');
});
