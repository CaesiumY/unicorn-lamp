import { expect, openConnected, test } from './app.ts';

const HELLO = '55 AA 01 01 00 00 00';
// 색은 초록, 빨강, 파랑 순서. 뒤는 밝기 80(50), 속도 88(58), 방향 0.
const BLUE_BREATHING = '55 AA 02 0B 01 02 5B 2B FF 00 00 00 50 58 00 00 00';
const WHITE_SOLID = '55 AA 02 0B 01 01 FF FF FF 00 00 00 50 58 00 00 00';
const RED_FLOW = '55 AA 02 0B 01 05 23 FF 38 00 00 00 50 58 00 00 00';

test('처음 열면 안내와 연결하기만 보이고, 연결하면 첫 화면으로 바뀐다', async ({ page, body, stand }) => {
  await page.goto('/');
  await expect(page.getByRole('heading')).toHaveText('본체를 연결해 주세요');
  await expect(page.getByRole('button')).toHaveText(['연결하기']);

  await page.getByRole('button', { name: '연결하기' }).click();
  await page.getByRole('button', { name: '나중에' }).click();

  await expect(page.getByRole('status')).toHaveText('본체 연결됨');
  await expect(page.getByText('본체를 연결해 주세요')).toBeHidden();
  expect(await body.commands()).toEqual([HELLO]);
  expect(await stand.commands()).toEqual([]);
});

test('조명을 누르면 본체가 그 명령을 받고 이름과 켜짐이 보인다', async ({ page, body }) => {
  await openConnected(page);
  for (const [name, command, color] of [
    ['블루 브리딩', BLUE_BREATHING, '#2B5BFF'],
    ['화이트 솔리드', WHITE_SOLID, '#FFFFFF'],
    ['레드 플로우', RED_FLOW, '#FF2338'],
  ]) {
    await body.forget();
    await page.getByRole('button', { name, exact: true }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
    await expect(page.getByText('밝기 80%')).toBeVisible();
    await expect(page.getByRole('button', { pressed: true })).toHaveText([name]);
    await expect.poll(() => body.commands()).toEqual([command]);
    expect(await body.leds()).toEqual(Array(17).fill(color));
  }
});

test('같은 종류의 명령이 밀리면 마지막 것만, 20ms 이상 띄워 보낸다', async ({ page, body }) => {
  await page.clock.install({ time: 0 });
  await openConnected(page);
  await page.clock.pauseAt(60_000);
  await body.forget();

  for (const name of ['블루 브리딩', '화이트 솔리드', '레드 플로우']) await page.getByRole('button', { name, exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('레드 플로우');
  expect(await body.commands()).toEqual([BLUE_BREATHING]);

  await page.clock.runFor(19);
  expect(await body.commands()).toEqual([BLUE_BREATHING]);
  await page.clock.runFor(1000);
  const received = await body.received();
  expect(received.map(({ hex }) => hex)).toEqual([BLUE_BREATHING, RED_FLOW]);
  expect(received[1].at - received[0].at).toBeGreaterThanOrEqual(20);
});

test('본체가 답하지 않아도 다음 조명을 켤 수 있다', async ({ page, body }) => {
  await openConnected(page);
  await body.set({ replies: false });
  await page.getByRole('button', { name: '블루 브리딩' }).click();
  await page.getByRole('button', { name: '화이트 솔리드', exact: true }).click();
  await expect.poll(async () => (await body.commands()).at(-1)).toBe(WHITE_SOLID);
});

test.describe('연결을 거부하면', () => {
  test.use({ fake: { gadgets: { 본체: { refusals: 1 } } } });
  test('알려 주고 다시 누를 수 있다', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: '연결하기' }).click();
    await expect(page.getByRole('alert')).toHaveText('연결하지 못했어요. 다시 눌러 주세요');
    await page.getByRole('button', { name: '연결하기' }).click();
    await expect(page.getByRole('heading')).toHaveText('베이스도 연결할까요?');
  });
});

test.describe('고르는 창을 그냥 닫으면', () => {
  test.use({ fake: { cancelsChooser: true } });
  test('처음 안내가 그대로 남는다', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: '연결하기' }).click();
    await expect(page.getByRole('button', { name: '연결하기' })).toBeEnabled();
    await expect(page.getByRole('heading')).toHaveText('본체를 연결해 주세요');
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
});

test('연결이 끊기면 연결 안내로 돌아가고, 다시 연결해 조명을 켤 수 있다', async ({ page, body }) => {
  await openConnected(page);
  await body.drop();
  await expect(page.getByRole('heading')).toHaveText('본체를 연결해 주세요');
  await page.getByRole('button', { name: '연결하기' }).click();
  await page.getByRole('button', { name: '레드 플로우' }).click();
  await expect.poll(() => body.commands()).toEqual([HELLO, HELLO, RED_FLOW]);
});

test.describe('블루투스를 못 쓰는 브라우저', () => {
  test.use({ fake: { supported: false } });
  test('쓸 수 없다는 안내만 나온다', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading')).toHaveText('이 브라우저에서는 쓸 수 없어요');
    await expect(page.getByText('안드로이드 휴대폰의 Chrome에서 열어 주세요')).toBeVisible();
    await expect(page.getByRole('button')).toHaveCount(0);
  });
});
