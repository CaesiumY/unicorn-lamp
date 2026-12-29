// docs/design/icon.svg에서 앱 아이콘을 뽑아 public에 둔다.
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';

const svg = readFileSync('docs/design/icon.svg', 'base64');

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [file, size, radius] of [
  ['icon-192', 192, '22%'],
  ['icon-512', 512, '22%'],
  // 휴대폰이 제 모양대로 자르는 아이콘이라 모서리까지 채운다.
  ['icon-maskable-512', 512, '0'],
]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>body { margin: 0; } img { display: block; width: 100%; border-radius: ${radius}; }</style><img src="data:image/svg+xml;base64,${svg}">`);
  await page.locator('img').evaluate((img) => img.decode());
  await page.screenshot({ path: `public/${file}.png`, omitBackground: true });
}
await browser.close();
