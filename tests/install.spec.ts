import type { Page } from '@playwright/test';
import { expect, openConnected, test } from './app.ts';

test.use({ serviceWorkers: 'allow' });

const waitUntilSaved = (page: Page) => page.evaluate(async () => { await navigator.serviceWorker.ready; });

test('인터넷이 없어도 열리고 조명을 켤 수 있다', async ({ page, context, body }) => {
  await page.goto('/');
  await waitUntilSaved(page);
  await context.setOffline(true);
  await openConnected(page);
  await page.getByRole('button', { name: '화이트 솔리드', exact: true }).click();
  await expect.poll(async () => (await body.commands()).length).toBe(2);
});

test('휴대폰에 앱처럼 설치할 수 있다', async ({ page, context }) => {
  await page.goto('/');
  await waitUntilSaved(page);
  const chrome = await context.newCDPSession(page);
  const { installabilityErrors } = await chrome.send('Page.getInstallabilityErrors');
  expect(installabilityErrors.map(({ errorId }) => errorId).filter((id) => id !== 'in-incognito')).toEqual([]);
});

test('설치 창에 설명과 사진이 나오고, 사진은 휴대폰에 저장하지 않는다', async ({ page }) => {
  await page.goto('/');
  await waitUntilSaved(page);
  const { description, images, saved } = await page.evaluate(async () => {
    const { description, icons, screenshots } = await (await fetch('/manifest.webmanifest')).json();
    const images = await Promise.all([...icons, ...screenshots].map(async ({ src, sizes }) => {
      const { width, height } = await createImageBitmap(await (await fetch(src)).blob());
      return { src, sizes, actual: `${width}x${height}` };
    }));
    const names = await caches.keys();
    const requests = await Promise.all(names.map(async (name) => (await caches.open(name)).keys()));
    return { description, images, saved: requests.flat().map(({ url }) => new URL(url).pathname) };
  });
  expect(description).toBeTruthy();
  expect(images.filter(({ src }) => src.startsWith('/screenshots/')).length).toBeGreaterThan(0);
  for (const { src, sizes, actual } of images) expect(actual, src).toBe(sizes);
  expect(saved).toContain('/icon-192.png');
  expect(saved.filter((path) => path.startsWith('/screenshots'))).toEqual([]);
});

for (const [name, answer] of [
  ['로그인 화면으로 돌려보내도', { status: 302, headers: { location: '/login' } }],
  ['로그인하라는 답이 와도', { status: 401, contentType: 'text/html', body: '로그인하세요' }],
] as const) {
  test(`저장하는 동안 ${name} 그것을 앱 화면으로 저장하지 않는다`, async ({ page, context }) => {
    let asked = 0;
    await context.route('**/login', (route) => route.fulfill({ contentType: 'text/html', body: '로그인하세요' }));
    await context.route((url) => url.pathname === '/', (route) => {
      if (!route.request().serviceWorker()) return route.continue();
      asked += 1;
      return route.fulfill(answer);
    });
    await page.goto('/');
    await expect.poll(() => asked).toBeGreaterThan(0);
    await expect.poll(() => page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      return registration?.installing ? '저장하는 중' : '끝남';
    })).toBe('끝남');
    await page.reload();
    await expect(page.getByRole('heading')).toHaveText('기기를 연결해 주세요');
  });
}
