import type { Page } from '@playwright/test';
import { expect, expectButtonsFit, openBothConnected, openConnected, press, test, willPick } from './app.ts';

const RED = Array(17).fill('#FF2338');
const BLACK = Array(17).fill('#000000');

const row = (page: Page, name: string) => page.locator('.gadget').filter({ hasText: name }).getByRole('status');

async function openSettings(page: Page) {
  await openBothConnected(page);
  await press(page, '레드 브리딩');
  await press(page, '설정');
}

test.describe('기기를 기억하는 휴대폰에서', () => {
  test.use({ fake: { remembers: true } });
  test('본체를 이름이 같은 새 킷으로 바꾸면 설정에 머물고, 다시 열어도 새 킷에 연결한다', async ({ page, body, stand, newBody }) => {
    await openSettings(page);
    await expect.poll(() => body.leds()).toEqual(RED);
    await newBody.setPower(true);
    await willPick(page, '새 본체');
    await press(page, '본체 바꾸기');

    await expect.poll(() => newBody.leds()).toEqual(RED);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('설정');
    await expect(row(page, '본체')).toHaveText('연결됨');
    await expect.poll(() => body.state()).toMatchObject({ connected: false, leds: BLACK });
    expect(await stand.attempts()).toHaveLength(1);

    await page.addInitScript(() => { window.fakeBluetooth.gadgets['새 본체'].switches.powered = true; });
    await page.reload();
    await expect(row(page, '본체')).toHaveText('연결됨');
    expect((await body.attempts()).length).toBe(0);
  });
});

test('고르는 창을 그냥 닫으면 쓰던 기기가 그대로다', async ({ page, body }) => {
  await openSettings(page);
  await page.evaluate(() => { window.fakeBluetooth.options.cancelsChooser = true; });
  await press(page, '본체 바꾸기');
  await expect(row(page, '본체')).toHaveText('연결됨');
  expect(await body.state()).toMatchObject({ connected: true });
  await expect.poll(() => body.leds()).toEqual(RED);
});

test('바꾸지 못하면 알리고 쓰던 기기를 그대로 쓴다', async ({ page, body, newBody }) => {
  await openSettings(page);
  await newBody.setPower(true);
  await newBody.set({ refusals: 1 });
  await willPick(page, '새 본체');
  await press(page, '본체 바꾸기');
  await expect(row(page, '본체')).toHaveText('바꾸지 못했어요');
  expect(await body.state()).toMatchObject({ connected: true });

  await press(page, '뒤로');
  await press(page, '설정');
  await expect(row(page, '본체')).toHaveText('연결됨');
});

test('바꾸는 동안에는 맞바꿀 수 없고, 연결되면 다시 할 수 있다', async ({ page, body, newBody }) => {
  await openSettings(page);
  await newBody.setPower(true);
  await newBody.set({ hangs: true });
  await willPick(page, '새 본체');
  await press(page, '본체 바꾸기');
  await expect(row(page, '본체')).toHaveText('바꾸는 중');
  const swap = page.getByRole('button', { name: '본체와 베이스 맞바꾸기' });
  await expect(swap).toBeDisabled();
  // 새 기기가 연결될 때까지 쓰던 기기는 켜져 있다.
  expect(await body.state()).toMatchObject({ connected: true, leds: RED });
  await newBody.set({ hangs: false });
  await expect(row(page, '본체')).toHaveText('연결됨');
  await expect(swap).toBeEnabled();
});

test('지금 쓰는 기기를 또 고르면 알리고 끊지 않는다', async ({ page, body }) => {
  await openSettings(page);
  await press(page, '본체 바꾸기');
  await expect(row(page, '본체')).toHaveText('지금 쓰는 기기예요');
  expect(await body.state()).toMatchObject({ connected: true });
});

test('맞바꾸면 다시 고르지 않고 본체와 베이스가 서로 바뀐다', async ({ page, body, stand }) => {
  await openSettings(page);
  await press(page, '본체와 베이스 맞바꾸기');
  await expect(page.getByText('맞바꿨어요')).toBeVisible();
  // 이제 앱이 본체로 아는 것은 원래 베이스였던 기기다.
  await press(page, '본체 연결 끊기');
  await expect.poll(async () => (await stand.state()).connected).toBe(false);
  expect(await body.state()).toMatchObject({ connected: true });
  expect(await body.attempts()).toHaveLength(1);
});

test('베이스가 없으면 맞바꾸기도 베이스 바꾸기도 보이지 않는다', async ({ page }) => {
  await openConnected(page);
  await press(page, '설정');
  await expect(page.getByRole('button', { name: '본체 바꾸기' })).toBeVisible();
  await expect(page.getByRole('button', { name: '베이스 바꾸기' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '본체와 베이스 맞바꾸기' })).toHaveCount(0);
});

test('자동 연결은 Chrome인지 물은 뒤 방법을 알려 주고, 주소를 복사한다', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openConnected(page);
  await press(page, '설정');
  await expect(page.getByRole('button', { name: '주소 복사' })).toHaveCount(0);
  const copied = () => page.evaluate(() => navigator.clipboard.readText());

  await press(page, '네');
  await press(page, '주소 복사');
  await expect(page.getByRole('button', { name: '복사했어요' })).toBeVisible();
  expect(await copied()).toBe('chrome://flags/#enable-web-bluetooth-new-permissions-backend');

  await press(page, '아니요');
  await expect(page.getByText('자동 연결은 Chrome에서만 돼요')).toBeVisible();
  await press(page, '앱 주소 복사');
  await expect.poll(copied).toBe(new URL(page.url()).origin);
});

test('좁은 화면에서도 설정의 버튼이 넘치지 않는다', async ({ page }) => {
  await page.setViewportSize({ width: 340, height: 640 });
  await openSettings(page);
  await expectButtonsFit(page);
  for (const answer of ['네', '아니요']) {
    await press(page, answer);
    await expectButtonsFit(page);
  }
});
