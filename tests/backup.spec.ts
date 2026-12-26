import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, openConnected, press, test } from './app.ts';

const section = (page: Page) => page.getByRole('region', { name: '내 조명 백업' });
const mine = (page: Page) => page.getByRole('tabpanel', { name: '내 조명' });

async function make(page: Page, ...picks: string[]) {
  await page.getByRole('tab', { name: '내 조명' }).click();
  await press(page, '조명 만들기');
  for (const pick of picks) await press(page, pick);
  await press(page, '저장');
  await expect(mine(page)).toBeVisible();
}

async function exportFile(page: Page) {
  const download = page.waitForEvent('download');
  await press(page, '파일로 내보내기');
  return JSON.parse(await readFile(await (await download).path(), 'utf8'));
}

async function importFile(page: Page, content: unknown) {
  const chooser = page.waitForEvent('filechooser');
  await press(page, '파일에서 불러오기');
  const text = typeof content === 'string' ? content : JSON.stringify(content);
  await (await chooser).setFiles({ name: '내 조명.json', mimeType: 'application/json', buffer: Buffer.from(text) });
}

async function showMine(page: Page) {
  await press(page, '뒤로');
  await page.getByRole('tab', { name: '내 조명' }).click();
}

const LIGHT = {
  name: '자기 전', kind: '한 가지 색', color: '#2B5BFF', effect: '브리딩',
  speed: 88, direction: 0, bright: 80, target: '함께',
};
const fileOf = (...lights: unknown[]) => ({ version: 1, lights });

test('내보낸 파일을 다시 불러오면 조명과 순서가 그대로다', async ({ page }) => {
  await page.clock.install();
  await openConnected(page);
  await make(page);
  await make(page, '그린', '스택', '반대로', '본체만');
  await make(page, '여러 색', '트라이컬러 퍼플', '베이스만');
  await press(page, '설정');
  const file = await exportFile(page);
  await expect(section(page).getByRole('button', { name: '저장했어요' })).toBeVisible();
  await page.clock.runFor(1600);
  await expect(section(page).getByRole('button', { name: '파일로 내보내기' })).toBeVisible();
  expect(file.version).toBe(1);
  expect(file.lights.map(({ name }: { name: string }) => name)).toEqual(['블루 브리딩', '그린 스택', '트라이컬러 퍼플']);

  // 새 휴대폰처럼 비운다.
  await press(page, '뒤로');
  await page.evaluate(() => localStorage.clear());
  await openConnected(page);
  await press(page, '설정');
  await importFile(page, file);
  await expect(section(page)).toContainText('조명 3개를 더했어요');
  expect(await exportFile(page)).toEqual(file);
  await showMine(page);
  await expect(mine(page).locator('.light')).toHaveText(['블루 브리딩', '그린 스택', '트라이컬러 퍼플', '조명 만들기']);
});

test('똑같은 조명은 건너뛰고, 있던 조명은 남는다', async ({ page }) => {
  await openConnected(page);
  await make(page);
  await press(page, '설정');
  const file = fileOf(
    { ...LIGHT, name: '블루 브리딩', color: '#2b5bff', id: '남의 것' },
    { ...LIGHT, id: '겹침' },
    { ...LIGHT, id: '다름' },
    { ...LIGHT, bright: 20, id: '겹침' },
  );
  await importFile(page, file);
  await expect(section(page)).toContainText('조명 2개를 더했어요');
  // 같은 파일을 곧바로 다시 골라도 읽는다.
  await importFile(page, file);
  await expect(section(page)).toContainText('새로 더할 조명이 없어요');

  await showMine(page);
  await expect(mine(page).locator('.light')).toHaveText(['블루 브리딩', '자기 전', '자기 전', '조명 만들기']);
  await mine(page).getByRole('button', { name: '자기 전' }).nth(1).click();
  await expect(page.getByRole('button', { pressed: true })).toHaveCount(1);
  await expect(page.getByText('밝기 20%')).toBeVisible();
});

for (const [what, content, reason] of [
  ['JSON이 아닌 파일', '사진', '백업 파일이 아니에요'],
  ['버전이 없는 파일', { lights: [LIGHT] }, '백업 파일이 아니에요'],
  ['조명 목록이 없는 파일', { version: 1 }, '백업 파일이 아니에요'],
  ['더 새 버전의 파일', { version: 2, lights: [LIGHT] }, '앱보다 새 버전의 파일이에요'],
  ['하나가 잘못된 파일', fileOf(LIGHT, { ...LIGHT, bright: 0 }), '읽을 수 없는 조명이 있어요'],
  ['연출이 든 파일', fileOf({ ...LIGHT, name: 'NT-D', kind: '연출' }), '읽을 수 없는 조명이 있어요'],
] as const) {
  test(`${what}은 이유를 알리고 아무것도 바꾸지 않는다`, async ({ page }) => {
    await openConnected(page);
    await make(page);
    await press(page, '설정');
    await importFile(page, content);
    await expect(section(page).getByRole('status').last()).toHaveText(reason);
    await showMine(page);
    await expect(mine(page).locator('.light')).toHaveText(['블루 브리딩', '조명 만들기']);
  });
}

test('저장 공간이 가득 차면 알리고 아무것도 바꾸지 않는다', async ({ page }) => {
  await openConnected(page);
  await press(page, '설정');
  await page.evaluate(() => {
    Storage.prototype.setItem = () => { throw new DOMException('', 'QuotaExceededError'); };
  });
  await importFile(page, fileOf(LIGHT));
  await expect(section(page)).toContainText('저장 공간이 가득 찼어요');
  await showMine(page);
  await expect(mine(page).locator('.light')).toHaveText(['조명 만들기']);
});
