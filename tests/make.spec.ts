import type { Page } from '@playwright/test';
import { BLUE_BREATHING, expect, openBothConnected, openConnected, press, reopenBothConnected, reopenConnected, test } from './app.ts';

const nameBox = (page: Page) => page.getByRole('textbox', { name: '조명 이름' });

async function openMake(page: Page) {
  await page.getByRole('tab', { name: '내 조명' }).click();
  await press(page, '조명 만들기');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('조명 만들기');
}

test('만든 조명을 저장하면 내 조명에 생기고 다시 열어도 남아 있다', async ({ page, body }) => {
  await openConnected(page);
  await page.getByRole('tab', { name: '내 조명' }).click();
  await expect(page.getByRole('tabpanel').getByRole('button')).toHaveText(['조명 만들기']);
  await expect(page.getByRole('tabpanel')).toHaveText('조명 만들기');

  await openMake(page);
  await press(page, '레드');
  await press(page, '스택');
  await expect(nameBox(page)).toHaveValue('레드 스택');
  await expect.poll(async () => (await body.commands()).at(-1)).toBe('55 AA 02 0B 01 06 23 FF 38 00 00 00 50 58 00 00 00');
  await press(page, '저장');

  const mine = page.getByRole('tabpanel', { name: '내 조명' });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('레드 스택');
  await expect(mine.locator('.light')).toHaveText(['레드 스택', '조명 만들기']);
  await expect(mine.getByText('1개')).toBeVisible();
  await expect(page.getByRole('button', { pressed: true })).toHaveText(['레드 스택']);

  await reopenConnected(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('레드 스택');
  await expect(mine.locator('.light')).toHaveText(['레드 스택', '조명 만들기']);
});

const RED_FLOW = '55 AA 02 0B 01 05 23 FF 38 00 00 00 50 58 00 00 00';

test('이름은 고른 것을 따라 바뀌고, 직접 쓰면 그 이름을 유지한다', async ({ page }) => {
  await openConnected(page);
  await openMake(page);
  await expect(nameBox(page)).toHaveValue('블루 브리딩');
  await press(page, '핑크');
  await expect(nameBox(page)).toHaveValue('핑크 브리딩');
  await page.getByLabel('직접 고르기').fill('#123456');
  await expect(nameBox(page)).toHaveValue('내 색 브리딩');
  await press(page, '여러 색');
  await press(page, '트라이컬러 퍼플');
  await expect(nameBox(page)).toHaveValue('트라이컬러 퍼플');

  await nameBox(page).fill('');
  await expect(nameBox(page)).toHaveValue('');
  await nameBox(page).fill('자기 전');
  await press(page, '한 가지 색');
  await press(page, '레드');
  await expect(nameBox(page)).toHaveValue('자기 전');
  await press(page, '저장');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('자기 전');
});

test('고르는 동안 본체가 바로 따라 바뀌고, 속도와 방향과 밝기는 그것만 보낸다', async ({ page, body }) => {
  await openConnected(page);
  await openMake(page);
  await expect.poll(async () => (await body.commands()).at(-1)).toBe(BLUE_BREATHING);
  const follows = async (hex: string) => {
    await expect.poll(() => body.commands()).toEqual([hex]);
    await body.forget();
  };
  await body.forget();
  await page.getByLabel('직접 고르기').fill('#123456');
  await follows('55 AA 02 0B 01 02 34 12 56 00 00 00 50 58 00 00 00');
  await page.getByRole('slider', { name: '속도' }).fill('30');
  await follows('55 AA 04 01 1E 00 00');
  await press(page, '반대로');
  await follows('55 AA 05 01 01 00 00');
  await page.getByRole('slider', { name: '밝기' }).press('ArrowLeft');
  await follows('55 AA 03 01 4F 00 00');
  await press(page, '여러 색');
  await follows('55 AA 02 0B 03 01 00 00 00 00 00 00 4F 1E 01 00 00');
});

test('검은색을 직접 골라도 머리까지 검고, 저장해 다시 켜도 그렇다', async ({ page, body }) => {
  const black = Array(17).fill('#000000');
  await openConnected(page);
  await openMake(page);
  await press(page, '레드');
  await expect.poll(() => body.leds()).toEqual(Array(17).fill('#FF2338'));
  await page.getByLabel('직접 고르기').fill('#000000');
  await expect.poll(() => body.leds()).toEqual(black);
  await press(page, '저장');
  await page.getByRole('tab', { name: '한 가지 색' }).click();
  await press(page, '레드 플로우');
  await expect.poll(() => body.leds()).toEqual(Array(17).fill('#FF2338'));
  await page.getByRole('tab', { name: '내 조명' }).click();
  await press(page, '내 색 브리딩');
  await expect.poll(() => body.leds()).toEqual(black);
});

test('솔리드에서는 속도와 방향이 보이지 않는다', async ({ page }) => {
  await openConnected(page);
  await openMake(page);
  const moving = [page.getByRole('slider', { name: '속도' }), page.getByRole('button', { name: '반대로' })];
  for (const control of moving) await expect(control).toBeVisible();
  await press(page, '솔리드');
  for (const control of moving) await expect(control).toHaveCount(0);
  await press(page, '여러 색');
  for (const control of moving) await expect(control).toBeVisible();
});

test('효과 9개와 여러 색 14개만 고를 수 있다', async ({ page }) => {
  await openConnected(page);
  await openMake(page);
  await expect(page.locator('.effects').getByRole('button')).toHaveText(
    ['솔리드', '브리딩', '스트로브', '코멧', '플로우', '스택', '마퀴', '체이스', '커튼']);
  await press(page, '여러 색');
  await expect(page.getByRole('button', { name: /^(레인보우|트라이컬러)/ })).toHaveCount(14);
  for (const name of ['투톤', '일렉트로']) await expect(page.getByRole('button', { name })).toHaveCount(0);
});

for (const [way, leave] of [
  ['화면의 뒤로', (page: Page) => press(page, '뒤로')],
  ['휴대폰의 뒤로 가기', (page: Page) => page.goBack()],
] as const) {
  test(`${way}로 저장하지 않고 나가면 만들기 전 조명과 밝기로 돌아간다`, async ({ page, body, stand }) => {
    await openBothConnected(page);
    await press(page, '레드 플로우');
    await page.getByRole('slider', { name: '밝기' }).press('ArrowLeft');
    await openMake(page);
    await press(page, '그린');
    await page.getByRole('slider', { name: '밝기' }).fill('20');
    for (const gadget of [body, stand]) {
      await expect.poll(async () => (await gadget.state()).leds).toEqual(Array(17).fill('#2BD964'));
      await expect.poll(async () => (await gadget.state()).bright).toBe(20);
    }

    await leave(page);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('레드 플로우');
    await expect(page.getByText('밝기 79%')).toBeVisible();
    for (const gadget of [body, stand]) {
      await expect.poll(async () => (await gadget.commands()).at(-1)).toBe(RED_FLOW.replace(' 50 58 ', ' 4F 58 '));
    }
    await expect(page.getByRole('tabpanel', { name: '내 조명' }).getByRole('button')).toHaveText(['조명 만들기']);
  });
}

test('만드는 도중에 앱이 닫혀도 마지막 조명은 만들기 전 조명이다', async ({ page }) => {
  await openConnected(page);
  await press(page, '레드 플로우');
  await openMake(page);
  await press(page, '그린');
  await reopenConnected(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('레드 플로우');
});

test('켜 둔 조명이 없었으면 저장하지 않고 나갈 때 머리까지 꺼진다', async ({ page, body }) => {
  await openConnected(page);
  await openMake(page);
  await expect.poll(() => body.leds()).toEqual(Array(17).fill('#2B5BFF'));
  await press(page, '뒤로');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('조명을 골라 주세요');
  await expect.poll(() => body.leds()).toEqual(Array(17).fill('#000000'));
});

test('꺼 둔 채 만들면 만드는 동안만 켜지고, 저장하지 않고 나가면 다시 꺼진다', async ({ page, body }) => {
  await page.clock.install();
  await openConnected(page);
  await press(page, '레드 플로우');
  await press(page, '끄기');
  await page.clock.runFor(3000);
  await openMake(page);
  await page.clock.runFor(500);
  expect(await body.leds()).toEqual(Array(17).fill('#2B5BFF'));
  await press(page, '뒤로');
  await expect(page.getByText('꺼져 있어요')).toBeVisible();
  await page.clock.runFor(500);
  expect(await body.leds()).toEqual(Array(17).fill('#000000'));
});

test('꺼지는 도중에 "본체만" 조명을 켜면 베이스는 마저 꺼진다', async ({ page, body, stand }) => {
  await page.clock.install();
  await openBothConnected(page);
  await openMake(page);
  await press(page, '본체만');
  await press(page, '저장');
  await page.getByRole('tab', { name: '한 가지 색' }).click();
  await press(page, '레드 플로우');
  await press(page, '끄기');
  await page.clock.runFor(1000);
  await page.getByRole('tab', { name: '내 조명' }).click();
  await page.getByRole('tabpanel', { name: '내 조명' }).getByRole('button', { name: '블루 브리딩' }).click();
  await page.clock.runFor(3000);
  expect(await body.leds()).toEqual(Array(17).fill('#2B5BFF'));
  expect(await stand.leds()).toEqual(Array(17).fill('#000000'));
});

for (const [target, picked, other] of [['본체만', '본체', '베이스'], ['베이스만', '베이스', '본체']] as const) {
  test(`"${target}"으로 저장한 조명은 ${picked}에만 켜지고 ${other}는 켜져 있던 조명 그대로다`, async ({ page, body, stand }) => {
    const [mine, theirs] = picked === '본체' ? [body, stand] : [stand, body];
    await openBothConnected(page);
    await press(page, '레드 플로우');
    await openMake(page);
    await expect.poll(async () => (await theirs.commands()).at(-1)).toBe(BLUE_BREATHING);
    // 한쪽만 고르는 순간 다른 쪽은 만들기 전 조명으로 돌아간다.
    await press(page, target);
    await expect.poll(async () => (await theirs.commands()).at(-1)).toBe(RED_FLOW);
    await theirs.forget();
    await press(page, '그린');
    await press(page, '저장');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('그린 브리딩');
    await page.getByRole('slider', { name: '밝기' }).press('ArrowLeft');
    await expect.poll(async () => (await mine.commands()).at(-1)).toBe('55 AA 03 01 4F 00 00');

    await page.getByRole('tabpanel').getByRole('button', { name: '그린 브리딩', exact: true }).click();
    await expect(page.getByText('밝기 80%')).toBeVisible();
    await expect.poll(async () => (await mine.commands()).at(-1)).toBe('55 AA 02 0B 01 02 D9 2B 64 00 00 00 50 58 00 00 00');
    expect(await theirs.commands()).toEqual([]);

    // 다시 열어 연결해도 양쪽이 각자의 조명으로 켜진다.
    await reopenBothConnected(page);
    await expect.poll(() => mine.leds()).toEqual(Array(17).fill('#2BD964'));
    await expect.poll(async () => (await theirs.commands()).at(-1)).toBe(RED_FLOW);

    await page.getByRole('tab', { name: '한 가지 색' }).click();
    await press(page, '레드 플로우');
    for (const gadget of [body, stand]) await expect.poll(async () => (await gadget.commands()).at(-1)).toBe(RED_FLOW);
  });
}

test('이름이 같은 조명도 따로 저장되고, 누른 것만 켜진 것으로 보인다', async ({ page }) => {
  await openConnected(page);
  for (const _ of [1, 2]) {
    await openMake(page);
    await press(page, '저장');
  }
  const rows = page.getByRole('tabpanel').getByRole('button', { name: '블루 브리딩', exact: true });
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await rows.nth(0).click();
  await expect(rows.nth(0)).toHaveAttribute('aria-pressed', 'true');
  await expect(rows.nth(1)).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('tab', { name: '한 가지 색' }).click();
  await expect(page.getByRole('button', { pressed: true })).toHaveCount(0);
});

test('저장된 값이 깨져 있어도 앱이 열리고, 읽을 수 있는 조명은 남는다', async ({ page }) => {
  await openConnected(page);
  await openMake(page);
  await press(page, '저장');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('블루 브리딩');
  await page.evaluate(() => {
    const [good] = JSON.parse(localStorage.getItem('saved-lights')!);
    localStorage.setItem('saved-lights', JSON.stringify([{ ...good, effect: '없는 효과' }, null, good]));
    localStorage.setItem('last-light', '{');
  });
  await reopenConnected(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('조명을 골라 주세요');
  await page.getByRole('tab', { name: '내 조명' }).click();
  await expect(page.getByRole('tabpanel').locator('.light')).toHaveText(['블루 브리딩', '조명 만들기']);
});

test('낮은 화면에서도 저장 버튼이 잘리지 않고 누르는 곳은 44px 이상이다', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 560 });
  await openConnected(page);
  await openMake(page);
  const save = page.getByRole('button', { name: '저장' });
  await save.scrollIntoViewIfNeeded();
  const box = (await save.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(560);
  for (const target of await page.locator('button').all()) {
    const { width, height } = (await target.boundingBox())!;
    expect(Math.min(width, height)).toBeGreaterThanOrEqual(44);
  }
});
