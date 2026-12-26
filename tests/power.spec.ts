import type { Page } from '@playwright/test';
import { expect, openBothConnected, openConnected, reopenBothConnected, test } from './app.ts';

const FOOT_TO_HEAD = [6, 1, 5, 2, 4, 3, 8, 7, 16, 12, 9, 14, 10, 15, 11, 13, 17];
const HEAD_TO_FOOT = [17, 13, 11, 15, 10, 14, 9, 12, 16, 7, 8, 3, 4, 2, 5, 1, 6];
const DARK = Array(17).fill('#000000');
const BLUE_BREATHING = '55 AA 02 0B 01 02 5B 2B FF 00 00 00 50 58 00 00 00';
const RED_FLOW = '55 AA 02 0B 01 05 23 FF 38 00 00 00 50 58 00 00 00';

const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();

/** 07 명령이 바꾼 LED를 받은 순서대로. */
const changedLeds = (commands: string[]) =>
  commands.filter((hex) => hex.startsWith('55 AA 07')).map((hex) => parseInt(hex.split(' ')[4], 16));

/** 시계를 멈추고 조명 하나를 켜 둔다. */
async function lit(page: Page, name = '블루 브리딩', open = openConnected) {
  await page.clock.install({ time: 0 });
  await open(page);
  await page.clock.pauseAt(60_000);
  await press(page, name);
  await page.clock.runFor(500);
}

test('끄기를 누르면 본체와 베이스가 발부터 머리까지 2초 동안 꺼지고 연결은 남는다', async ({ page, body, stand }) => {
  await lit(page, '블루 브리딩', openBothConnected);
  for (const gadget of [body, stand]) await gadget.forget();
  await press(page, '끄기');
  await expect(page.getByText('꺼져 있어요')).toBeVisible();
  await expect(page.getByRole('button', { pressed: true })).toHaveCount(0);

  await page.clock.runFor(1000);
  for (const gadget of [body, stand]) {
    const leds = await gadget.leds();
    const dark = FOOT_TO_HEAD.filter((led) => leds[led - 1] === '#000000');
    expect(dark.length).toBeGreaterThan(6);
    expect(dark.length).toBeLessThan(11);
    expect(dark).toEqual(FOOT_TO_HEAD.slice(0, dark.length));
    for (const led of FOOT_TO_HEAD.slice(dark.length)) expect(leds[led - 1]).toBe('#2B5BFF');
    expect((await gadget.state()).bright).toBe(80);
  }

  await page.clock.runFor(1200);
  for (const gadget of [body, stand]) {
    expect(await gadget.leds()).toEqual(DARK);
    const received = await gadget.received();
    expect(changedLeds(received.map(({ hex }) => hex))).toEqual(FOOT_TO_HEAD);
    // 마지막은 17개를 한꺼번에 검게 하는 명령이다.
    expect(received.at(-1)!.hex).toMatch(/^55 AA 08 37( 00){51} /);
    const took = received.at(-1)!.at - received[0].at;
    expect(took).toBeGreaterThan(1800);
    expect(took).toBeLessThan(2200);
  }
  await expect(page.getByRole('status')).toHaveText('본체, 베이스 연결됨');
});

test('켜기를 누르면 머리부터 발까지 켜진 뒤 직전 조명과 밝기로 돌아온다', async ({ page, body, stand }) => {
  await lit(page, '블루 브리딩', openBothConnected);
  await page.getByRole('slider', { name: '밝기' }).press('ArrowLeft');
  await press(page, '끄기');
  await page.clock.runFor(2500);
  for (const gadget of [body, stand]) await gadget.forget();

  await press(page, '켜기');
  await expect(page.getByText('밝기 79%')).toBeVisible();
  await page.clock.runFor(1000);
  for (const gadget of [body, stand]) {
    const leds = await gadget.leds();
    const on = HEAD_TO_FOOT.filter((led) => leds[led - 1] === '#2B5BFF');
    expect(on.length).toBeGreaterThan(6);
    expect(on.length).toBeLessThan(11);
    expect(on).toEqual(HEAD_TO_FOOT.slice(0, on.length));
    for (const led of HEAD_TO_FOOT.slice(on.length)) expect(leds[led - 1]).toBe('#000000');
    expect((await gadget.state()).bright).toBe(79);
  }

  await page.clock.runFor(1200);
  for (const gadget of [body, stand]) {
    const commands = await gadget.commands();
    expect(changedLeds(commands)).toEqual(HEAD_TO_FOOT);
    expect(commands.at(-1)).toBe(BLUE_BREATHING.replace(' 50 58 ', ' 4F 58 '));
  }
  await expect(page.getByRole('button', { pressed: true })).toHaveText(['블루 브리딩']);
});

test('여러 색 조명은 대표 색으로 칠한 뒤 끄고, 켜면 원래 조명이 돌아온다', async ({ page, body }) => {
  await page.clock.install({ time: 0 });
  await openConnected(page);
  await page.getByRole('tab', { name: '여러 색' }).click();
  await page.clock.pauseAt(60_000);
  await press(page, '트라이컬러 퍼플');
  await page.clock.runFor(500);
  await press(page, '끄기');
  await page.clock.runFor(200);
  expect((await body.leds())[16]).toBe('#A44BFF');
  await page.clock.runFor(2500);
  expect(await body.leds()).toEqual(DARK);
  await press(page, '켜기');
  await page.clock.runFor(2500);
  expect((await body.commands()).at(-1)).toMatch(/^55 AA 02 0B 03 08 /);
});

test('꺼지는 도중에 조명을 누르면 바로 멈추고 그 조명이 켜진다', async ({ page, body }) => {
  await lit(page);
  await press(page, '끄기');
  await page.clock.runFor(700);
  await body.forget();
  await press(page, '레드 플로우');
  await expect(page.getByRole('button', { name: '끄기' })).toBeVisible();
  await page.clock.runFor(5000);
  expect(await body.commands()).toEqual([RED_FLOW]);
});

test('꺼지는 도중에 켜기를 누르면 바로 머리부터 켜진다', async ({ page, body }) => {
  await lit(page);
  await press(page, '끄기');
  await page.clock.runFor(700);
  await body.forget();
  await press(page, '켜기');
  await page.clock.runFor(200);
  expect((await body.leds())[16]).toBe('#2B5BFF');
  await page.clock.runFor(5000);
  const commands = await body.commands();
  expect(changedLeds(commands)).toEqual(HEAD_TO_FOOT);
  expect(commands.at(-1)).toBe(BLUE_BREATHING);
});

test('켜지는 도중에 밝기를 바꾸면 새 밝기로 바로 켜진다', async ({ page, body }) => {
  await lit(page);
  await press(page, '끄기');
  await page.clock.runFor(2500);
  await press(page, '켜기');
  await page.clock.runFor(700);
  await body.forget();
  await page.getByRole('slider', { name: '밝기' }).press('ArrowLeft');
  await page.clock.runFor(5000);
  expect(await body.commands()).toEqual([BLUE_BREATHING.replace(' 50 58 ', ' 4F 58 ')]);
});

test('끈 채로 다시 열면 켜지지 않고, 켜기를 누르면 직전 조명이 켜진다', async ({ page, body, stand }) => {
  await lit(page, '블루 브리딩', openBothConnected);
  await press(page, '끄기');
  await reopenBothConnected(page);
  await expect(page.getByText('꺼져 있어요')).toBeVisible();
  await page.clock.runFor(500);
  for (const gadget of [body, stand]) {
    expect(await gadget.leds()).toEqual(DARK);
    expect((await gadget.commands()).filter((hex) => /^55 AA 0[27]/.test(hex))).toEqual([]);
    expect((await gadget.commands()).at(-1)).toMatch(/^55 AA 08 37( 00){51} /);
  }

  await press(page, '켜기');
  await page.clock.runFor(2500);
  for (const gadget of [body, stand]) expect((await gadget.commands()).at(-1)).toBe(BLUE_BREATHING);
});

test('꺼져 있을 때 빛 창을 밀어도 그대로고, 조명을 누르면 바로 켜진다', async ({ page, body }) => {
  await lit(page);
  await press(page, '끄기');
  await page.clock.runFor(2500);
  await body.forget();
  const box = (await page.locator('.window').boundingBox())!;
  await page.mouse.move(box.x + 200, box.y + 50);
  await page.mouse.down();
  await page.mouse.move(box.x + 60, box.y + 50, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByRole('slider', { name: '밝기' })).toBeDisabled();
  await page.clock.runFor(500);
  expect(await body.commands()).toEqual([]);

  await press(page, '레드 플로우');
  await expect(page.getByText('밝기 80%')).toBeVisible();
  await page.clock.runFor(5000);
  expect(await body.commands()).toEqual([RED_FLOW]);
});

test('꺼지는 도중에 끊겨도 다시 연결되면 꺼진 채로 맞춘다', async ({ page, body, stand }) => {
  const errors: Error[] = [];
  page.on('pageerror', (error) => errors.push(error));
  await lit(page, '블루 브리딩', openBothConnected);
  await press(page, '끄기');
  await page.clock.runFor(700);
  await body.set({ refusals: 1 });
  await body.drop();
  await page.clock.runFor(2000);
  expect(await stand.leds()).toEqual(DARK);
  expect(await body.leds()).not.toEqual(DARK);

  await page.clock.runFor(1500);
  await expect(page.getByText('꺼져 있어요')).toBeVisible();
  expect(await body.leds()).toEqual(DARK);
  expect(errors).toEqual([]);
});

test('타이머가 늦게 깨어도 끄기가 늘어지지 않는다', async ({ page, body }) => {
  await lit(page);
  await press(page, '끄기');
  // 뒤로 간 페이지처럼, 밀린 타이머가 3초 뒤에 한 번만 깬다.
  await page.clock.fastForward(3000);
  await page.clock.runFor(500);
  expect(await body.leds()).toEqual(DARK);
});

test('끄기를 누르고 바로 화면이 꺼져 타이머가 1초에 한 번만 깨도 곧 모두 꺼진다', async ({ page, body, stand }) => {
  await lit(page, '블루 브리딩', openBothConnected);
  await press(page, '끄기');
  for (let i = 0; i < 6; i += 1) await page.clock.fastForward(1000);
  for (const gadget of [body, stand]) expect(await gadget.leds()).toEqual(DARK);
});

for (const [name, to] of [['끄기', '#000000'], ['켜기', '#2B5BFF']]) {
  test(`${name} 도중에 베이스 연결을 끊으면 둘 다 마지막 모습으로 맞춘 뒤 끊는다`, async ({ page, body, stand }) => {
    await lit(page, '블루 브리딩', openBothConnected);
    if (name === '켜기') {
      await press(page, '끄기');
      await page.clock.runFor(2500);
    }
    await press(page, name);
    await page.clock.runFor(700);
    await press(page, '설정');
    await press(page, '베이스 연결 끊기');
    await page.clock.runFor(500);
    for (const gadget of [body, stand]) expect(await gadget.leds()).toEqual(Array(17).fill(to));
    expect((await stand.state()).connected).toBe(false);
    await expect(page.getByRole('button', { name: '베이스 연결', exact: true })).toBeVisible();
  });
}

test('보내기가 끝나지 않는 기기도 연결 끊기를 누르면 곧 끊긴다', async ({ page, body }) => {
  await lit(page);
  await body.set({ stalls: true });
  await press(page, '끄기');
  await press(page, '설정');
  await press(page, '본체 연결 끊기');
  await page.clock.runFor(600);
  expect((await body.state()).connected).toBe(false);
});

test('LED를 따로 바꾸는 상태를 여는 두 명령 뒤에는 50ms씩 쉰다', async ({ page, body }) => {
  await lit(page);
  await body.forget();
  await press(page, '끄기');
  await page.clock.runFor(300);
  const received = (await body.received()).slice(0, 3);
  expect(received.map(({ hex }) => hex.slice(6, 8))).toEqual(['09', '0A', '08']);
  const [open, ready, frame] = received.map(({ at }) => at);
  expect(ready - open).toBeGreaterThanOrEqual(50);
  expect(frame - ready).toBeGreaterThanOrEqual(50);
});

test('빛 창은 아래에서 위로 꺼지고 위에서 아래로 켜진다', async ({ page }) => {
  await openConnected(page);
  await press(page, '블루 브리딩');
  /** 빛의 위쪽과 아래쪽이 잘린 정도(%). */
  const cut = () => page.locator('.window .fill').evaluate((fill) => {
    const [top, , bottom] = getComputedStyle(fill).clipPath.match(/inset\((.*?) round/)![1].split(/ (?![^(]*\))/);
    return { top: parseFloat(top), bottom: parseFloat(bottom ?? top) };
  });
  const halfway = async () => {
    await expect.poll(async () => (await cut()).bottom).toBeGreaterThan(5);
    const { top, bottom } = await cut();
    expect(top).toBe(0);
    expect(bottom).toBeLessThan(95);
  };
  await expect.poll(cut).toEqual({ top: 0, bottom: 0 });
  await press(page, '끄기');
  await halfway();
  await expect.poll(cut).toEqual({ top: 0, bottom: 100 });
  await press(page, '켜기');
  await expect.poll(async () => (await cut()).bottom).toBeLessThan(95);
  await halfway();
  await expect.poll(cut).toEqual({ top: 0, bottom: 0 });
});
