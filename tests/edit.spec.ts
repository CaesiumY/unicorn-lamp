import type { Page } from '@playwright/test';
import { expect, openBothConnected, openConnected, reopenConnected, test } from './app.ts';

const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
const nameBox = (page: Page) => page.getByRole('textbox', { name: '조명 이름' });
const title = (page: Page) => page.getByRole('heading', { level: 1 });
const showMine = (page: Page) => page.getByRole('tab', { name: '내 조명' }).click();
const mine = (page: Page) => page.getByRole('tabpanel', { name: '내 조명' }).locator('.light:not(.add)');

/** 이름을 붙인 블루 브리딩을 차례로 만든다. 마지막 것이 켜져 있다. */
async function make(page: Page, ...names: string[]) {
  await showMine(page);
  for (const name of names) {
    await press(page, '조명 만들기');
    await nameBox(page).fill(name);
    await press(page, '저장');
    await expect(title(page)).toHaveText(name);
  }
}

async function openEdit(page: Page, name: string) {
  await press(page, `${name} 고치기`);
  await expect(title(page)).toHaveText('조명 고치기');
}

test('"고치기"는 켜진 조명 줄에만 보인다', async ({ page }) => {
  await openConnected(page);
  const edits = page.getByRole('button', { name: /고치기$/ });
  await expect(edits).toHaveCount(0);
  await press(page, '레드 플로우');
  await expect(edits).toHaveAccessibleName('레드 플로우 고치기');
  await press(page, '끄기');
  await expect(edits).toHaveCount(0);
});

test('내 조명을 고쳐 저장하면 같은 자리에 남고, 다시 열어도 고친 조명이 켜진다', async ({ page, body }) => {
  await openConnected(page);
  await make(page, '하나', '둘', '셋');
  await press(page, '둘');
  await openEdit(page, '둘');
  await expect(nameBox(page)).toHaveValue('둘');
  await press(page, '레드');
  await press(page, '스택');
  await expect(nameBox(page)).toHaveValue('둘');
  await nameBox(page).fill('새 둘');
  await page.getByRole('slider', { name: '밝기' }).fill('30');
  await press(page, '저장');

  const check = async () => {
    await expect(title(page)).toHaveText('새 둘');
    await expect(page.getByText('밝기 30%')).toBeVisible();
    await expect(mine(page)).toHaveText(['하나', '새 둘', '셋']);
    await expect(page.getByRole('button', { pressed: true })).toHaveText(['새 둘']);
  };
  await check();
  await reopenConnected(page);
  await check();
  await expect.poll(async () => (await body.commands()).at(-1)).toBe('55 AA 02 0B 01 06 23 FF 38 00 00 00 1E 58 00 00 00');
});

test('기본 조명을 고쳐 저장하면 내 조명에 새로 생기고 기본 조명은 그대로다', async ({ page, body }) => {
  await openConnected(page);
  await make(page, '하나');
  await page.getByRole('tab', { name: '한 가지 색' }).click();
  await press(page, '레드 플로우');
  await openEdit(page, '레드 플로우');
  await expect(nameBox(page)).toHaveValue('레드 플로우');
  await press(page, '그린');
  await expect(nameBox(page)).toHaveValue('그린 플로우');
  await press(page, '저장');
  // 새로 생긴 조명이 보이게 내 조명 목록으로 돌아온다.
  await expect(mine(page)).toHaveText(['하나', '그린 플로우']);
  await expect(page.getByRole('button', { pressed: true })).toHaveText(['그린 플로우']);

  await page.getByRole('tab', { name: '한 가지 색' }).click();
  await expect(page.getByRole('tabpanel').getByText('16개')).toBeVisible();
  await press(page, '레드 플로우');
  await expect.poll(async () => (await body.commands()).at(-1)).toBe('55 AA 02 0B 01 05 23 FF 38 00 00 00 50 58 00 00 00');
});

test('이름을 직접 쓰지 않은 내 조명은 고칠 때도 이름이 따라 바뀐다', async ({ page }) => {
  await openConnected(page);
  await showMine(page);
  await press(page, '조명 만들기');
  await press(page, '저장');
  await openEdit(page, '블루 브리딩');
  await press(page, '레드');
  await press(page, '저장');
  await expect(mine(page)).toHaveText(['레드 브리딩']);
});

for (const [way, leave] of [
  ['화면의 뒤로', (page: Page) => press(page, '뒤로')],
  ['휴대폰의 뒤로 가기', (page: Page) => page.goBack()],
] as const) {
  test(`${way}로 저장하지 않고 나가면 고치기 전 모습과 조명, 순서로 돌아간다`, async ({ page, body, stand }) => {
    await openBothConnected(page);
    await make(page, '하나', '둘');
    // 첫 화면에서 바꾼 밝기도 고치기 전 모습이다.
    await page.getByRole('slider', { name: '밝기' }).press('ArrowLeft');
    await openEdit(page, '둘');
    await press(page, '그린');
    await nameBox(page).fill('새 둘');
    await page.getByRole('slider', { name: '밝기' }).fill('20');
    await press(page, '목록에서 위로');
    for (const gadget of [body, stand]) {
      await expect.poll(async () => (await gadget.state()).bright).toBe(20);
      expect(await gadget.leds()).toEqual(Array(17).fill('#2BD964'));
    }

    await leave(page);
    await expect(title(page)).toHaveText('둘');
    await expect(page.getByText('밝기 79%')).toBeVisible();
    await expect(mine(page)).toHaveText(['하나', '둘']);
    for (const gadget of [body, stand]) {
      await expect.poll(async () => (await gadget.commands()).at(-1)).toBe('55 AA 02 0B 01 02 5B 2B FF 00 00 00 4F 58 00 00 00');
    }
  });
}

for (const [list, name, command] of [
  ['한 가지 색', '레드', '55 AA 02 0B 01 C9 23 FF 38 00 00 00 50 58 00 00 00'],
  ['여러 색', '투톤', '55 AA 02 0B 01 CB 23 FF 38 00 00 00 50 58 00 00 00'],
] as const) {
  test(`점점 켜지는 "${name}"은 고치기를 열거나 그대로 저장해도 모습이 바뀌지 않는다`, async ({ page, body }) => {
    await openConnected(page);
    await page.getByRole('tab', { name: list }).click();
    await press(page, name);
    await expect.poll(async () => (await body.commands()).at(-1)).toBe(command);
    await body.forget();
    await openEdit(page, name);
    await expect(nameBox(page)).toHaveValue(name);
    await press(page, '저장');
    await expect(mine(page)).toHaveText([name]);
    // 열거나 저장할 때 명령이 갔다면 이 밝기 명령보다 먼저 와 있다.
    await page.getByRole('slider', { name: '밝기' }).press('ArrowLeft');
    await expect.poll(() => body.commands()).toEqual(['55 AA 03 01 4F 00 00']);

    await page.getByRole('slider', { name: '밝기' }).press('ArrowRight');
    await mine(page).click();
    await expect.poll(async () => (await body.commands()).at(-1)).toBe(command);
  });
}

test('점점 켜지는 조명은 그럴 수 없는 색을 고르면 솔리드가 된다', async ({ page, body }) => {
  await openConnected(page);
  await press(page, '레드');
  await openEdit(page, '레드');
  await press(page, '그린');
  await expect(nameBox(page)).toHaveValue('그린');
  await expect.poll(async () => (await body.commands()).at(-1)).toBe('55 AA 02 0B 01 CA D9 2B 64 00 00 00 50 58 00 00 00');
  await press(page, '핑크');
  await expect(nameBox(page)).toHaveValue('핑크 솔리드');
  await expect(page.getByRole('button', { name: '솔리드', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await body.commands()).at(-1)).toBe('55 AA 02 0B 01 01 6F FF A8 00 00 00 50 58 00 00 00');
});

test('순서 바꾸기는 저장할 때 목록에 반영되고, 끝에서는 더 옮길 수 없다', async ({ page }) => {
  await openConnected(page);
  await make(page, '하나', '둘', '셋');
  await openEdit(page, '셋');
  const up = page.getByRole('button', { name: '목록에서 위로' });
  const down = page.getByRole('button', { name: '목록에서 아래로' });
  await expect(down).toBeDisabled();
  await up.click();
  await expect(page.getByText('목록에서 2번째')).toBeVisible();
  await up.click();
  await expect(up).toBeDisabled();
  await down.click();
  await press(page, '저장');
  await expect(mine(page)).toHaveText(['하나', '셋', '둘']);
  await reopenConnected(page);
  await expect(title(page)).toHaveText('셋');
  await expect(mine(page)).toHaveText(['하나', '셋', '둘']);
});

test('삭제와 순서 바꾸기는 내 조명을 고칠 때만 보인다', async ({ page }) => {
  await openConnected(page);
  const tools = page.getByRole('button', { name: /^(목록에서 위로|목록에서 아래로|삭제)$/ });
  await press(page, '레드 플로우');
  await openEdit(page, '레드 플로우');
  await expect(tools).toHaveCount(0);
  await press(page, '뒤로');
  await showMine(page);
  await press(page, '조명 만들기');
  await expect(tools).toHaveCount(0);
  await press(page, '저장');
  await openEdit(page, '블루 브리딩');
  await expect(tools).toHaveCount(3);
});

test('삭제는 한 번 더 물어보고, 지워도 고치기 전 조명이 켜져 있다', async ({ page, body }) => {
  await openConnected(page);
  // 이름이 같은 기본 조명이 켜진 것으로 보이면 안 된다.
  await make(page, '하나', '레드 플로우');
  await openEdit(page, '레드 플로우');
  await press(page, '그린');
  await press(page, '삭제');
  const ask = page.getByRole('alertdialog');
  await expect(ask).toHaveAccessibleName('이 조명을 지울까요?');
  await press(page, '취소');
  await expect(ask).toHaveCount(0);
  await expect(title(page)).toHaveText('조명 고치기');

  await press(page, '삭제');
  await ask.getByRole('button', { name: '삭제' }).click();
  const check = async () => {
    await expect(title(page)).toHaveText('레드 플로우');
    await expect(mine(page)).toHaveText(['하나']);
    await expect(page.getByRole('button', { name: '끄기' })).toBeVisible();
    await expect.poll(() => body.leds()).toEqual(Array(17).fill('#2B5BFF'));
  };
  await check();
  await reopenConnected(page);
  await check();
  await page.getByRole('tab', { name: '한 가지 색' }).click();
  await expect(page.getByRole('button', { pressed: true })).toHaveCount(0);
});

test('낮은 화면에서도 고치기 화면의 누르는 곳은 44px 이상이고 잘리지 않는다', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 560 });
  await openConnected(page);
  await make(page, '하나');
  const reachable = async () => {
    for (const target of await page.locator('button').all()) {
      const { x, width, height } = (await target.boundingBox())!;
      expect(Math.min(width, height)).toBeGreaterThanOrEqual(44);
      expect(x + width).toBeLessThanOrEqual(360);
    }
  };
  await reachable();
  await openEdit(page, '하나');
  await reachable();
  await press(page, '삭제');
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await reachable();
});

test('이어서 재생 중에 고치기를 열면 재생이 멈추고, 나가도 그 조명이 그대로 켜져 있다', async ({ page }) => {
  await page.clock.install();
  await openConnected(page);
  await press(page, '이어서 재생');
  await openEdit(page, '블루 브리딩');
  await page.clock.runFor(20_000);
  await press(page, '뒤로');
  await expect(title(page)).toHaveText('블루 브리딩');
  await expect(page.getByRole('button', { name: '이어서 재생' })).toBeVisible();
});
