import { readFile } from 'node:fs/promises';
import { expect, openAtOldAddress, openAtOldAddressWithLight, press, test } from './app.ts';

test('옛 주소에서 열면 새 주소를 알려 준다', async ({ page }) => {
  await openAtOldAddress(page);
  await expect(page.getByRole('heading')).toHaveText('앱 주소가 바뀌었어요');
  await expect(page.getByRole('link', { name: '새 주소 열기' })).toHaveAttribute('href', 'https://unicorn-lamp.pages.dev');
});

test('옛 주소에서도 계속 쓸 수 있고, 다시 열면 또 알려 준다', async ({ page }) => {
  await openAtOldAddress(page);
  await press(page, '여기서 계속 쓰기');
  await press(page, '연결하기');
  await expect(page.getByRole('status')).toHaveText('연결됨');
  await page.reload();
  await expect(page.getByRole('heading')).toHaveText('앱 주소가 바뀌었어요');
});

test('내 조명이 없으면 내보내라고 하지 않는다', async ({ page }) => {
  await openAtOldAddress(page);
  await expect(page.getByRole('link', { name: '새 주소 열기' })).toBeVisible();
  await expect(page.getByRole('button', { name: '내 조명 내보내기' })).toHaveCount(0);
});

test('내 조명이 있으면 파일로 내보낼 수 있다', async ({ page }) => {
  await openAtOldAddressWithLight(page);
  const download = page.waitForEvent('download');
  await press(page, '내 조명 내보내기');
  const { lights } = JSON.parse(await readFile(await (await download).path(), 'utf8'));
  expect(lights.map(({ name }: { name: string }) => name)).toEqual(['블루 브리딩']);
  await expect(page.getByRole('button', { name: '저장했어요' })).toBeVisible();
});

test.describe('기기를 기억하는 휴대폰에서', () => {
  test.use({ fake: { remembers: true } });

  test('새 주소의 앱이 연결할 수 있게, 안내가 떠 있는 동안에는 기기를 붙잡지 않는다', async ({ page, body }) => {
    await page.clock.install();
    await openAtOldAddress(page);
    await press(page, '여기서 계속 쓰기');
    await press(page, '연결하기');
    await expect(page.getByRole('status')).toHaveText('연결됨');
    await page.reload();
    await expect(page.getByRole('button', { name: '여기서 계속 쓰기' })).toBeVisible();
    await page.clock.runFor(1000);
    expect(await body.attempts()).toEqual([]);
    await press(page, '여기서 계속 쓰기');
    await expect(page.getByRole('status')).toHaveText('연결됨');
  });
});
