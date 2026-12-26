import type { Page } from '@playwright/test';
import { BLUE_BREATHING, expect, openBothConnected, openConnected, press, test } from './app.ts';

const DARK = Array(17).fill('#000000');
const MINUTE = 60_000;
const RED_FLOW = /^55 AA 02 0B 01 05 23 FF 38 00 00 00 (..) 58 00 00 00$/;

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const left = (page: Page) => page.getByRole('timer');
const comeBack = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

/** 끝난 화면의 큰 글자. */
const ended = (page: Page) => page.getByRole('status');

/** 지금 나고 있는 소리의 수. */
const sounds = (page: Page) =>
  page.evaluate(() => window.fakeAudio.sounds.filter(({ state }) => state === 'running').length);

/** 멈춘 시계로 오후 3시 정각에 블루 브리딩을 켜 두고 타이머 화면을 연다. */
async function openTimer(page: Page, open = openBothConnected) {
  await page.clock.install({ time: new Date('2026-12-26T14:59:00+09:00') });
  await open(page);
  await page.clock.pauseAt(new Date('2026-12-26T14:59:59+09:00'));
  await press(page, '블루 브리딩');
  await page.clock.runFor(1000);
  await press(page, '타이머');
}

/** 15분 타이머를 시작하고, 끝나기 seconds초 전까지 간다. */
async function runUntil(page: Page, seconds: number, open = openBothConnected) {
  await openTimer(page, open);
  await press(page, '15분');
  await press(page, '시작');
  await page.clock.runFor(15 * MINUTE - seconds * 1000);
}

test.use({ timezoneId: 'Asia/Seoul' });

test('시간을 고르거나 5분씩 조절하면 꺼질 시각이 보인다', async ({ page }) => {
  await openTimer(page);
  const picked = page.getByRole('heading', { name: /분$/ });
  await expect(picked).toHaveText('30분');
  await expect(page.getByText('오후 3시 30분에 불이 꺼져요')).toBeVisible();
  for (const [name, minutes, at] of [['15분', '15분', '3시 15분'], ['1시간', '60분', '4시 0분'], ['2시간', '120분', '5시 0분']]) {
    await press(page, name);
    await expect(picked).toHaveText(minutes);
    await expect(button(page, name)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText(`오후 ${at}에 불이 꺼져요`)).toBeVisible();
  }
  await press(page, '5분 늘리기');
  await expect(picked).toHaveText('125분');
  await press(page, '15분');
  for (let i = 0; i < 4; i += 1) await press(page, '5분 줄이기');
  await expect(picked).toHaveText('5분');
  await expect(page.getByText('오후 3시 5분에 불이 꺼져요')).toBeVisible();
  // 고르는 동안 시간이 가면 꺼질 시각도 따라간다.
  await page.clock.runFor(MINUTE);
  await expect(page.getByText('오후 3시 6분에 불이 꺼져요')).toBeVisible();
  expect(await sounds(page)).toBe(0);
});

test('시작하면 남은 시간만 보이고, 페이지가 멈췄다 돌아와도 밀리지 않는다', async ({ page }) => {
  await openTimer(page);
  await press(page, '2시간');
  await press(page, '시작');
  await expect(left(page)).toHaveText('2:00:00');
  await expect(page.getByRole('paragraph').filter({ hasText: '불이 꺼져요' })).toHaveText('오후 5시 0분에 불이 꺼져요');
  await expect.poll(() => sounds(page)).toBe(1);
  await page.clock.runFor(1000);
  await expect(left(page)).toHaveText('1:59:59');
  // 그동안의 타이머는 한 번만 깬다.
  await page.clock.fastForward(100 * MINUTE);
  await expect(left(page)).toHaveText('19:59');
  await expect(page.getByText(/화면을 켜 두세요/)).toHaveCount(0);
});

test('마지막 10초 동안 어두워지고 순서 없이 한꺼번에 꺼진 뒤, 켜면 원래 밝기로 돌아온다', async ({ page, body, stand }) => {
  await runUntil(page, 10);
  for (const gadget of [body, stand]) {
    expect((await gadget.state()).bright).toBe(80);
    await gadget.forget();
  }
  await expect(left(page)).toHaveText('00:10');
  await expect(page.getByText('서서히 꺼지는 중')).toBeVisible();
  await page.clock.runFor(5100);
  for (const gadget of [body, stand]) {
    const { bright, leds } = await gadget.state();
    expect(bright).toBeGreaterThan(35);
    expect(bright).toBeLessThan(45);
    expect(leds[0]).toBe('#2B5BFF');
  }
  await page.clock.runFor(4800);
  for (const gadget of [body, stand]) expect((await gadget.state()).bright).toBeLessThan(5);
  await expect(page.getByText('불을 껐어요')).toHaveCount(0);

  await page.clock.runFor(500);
  await expect(page.getByText('불을 껐어요')).toBeVisible();
  for (const gadget of [body, stand]) {
    expect(await gadget.leds()).toEqual(DARK);
    const commands = await gadget.commands();
    expect(commands.filter((hex) => hex.startsWith('55 AA 07'))).toEqual([]);
    const brights = commands.filter((hex) => hex.startsWith('55 AA 03')).map((hex) => parseInt(hex.split(' ')[4], 16));
    expect(brights).toEqual(brights.toSorted((a, b) => b - a));
  }
  await expect.poll(() => sounds(page)).toBe(0);

  // 화면을 다시 켜도, 시간이 지나도 어두운 화면 그대로다.
  await comeBack(page);
  await page.clock.runFor(60 * MINUTE);
  await expect(page.getByText('불을 껐어요')).toBeVisible();
  await expect(button(page, '켜기')).toHaveCount(0);

  await press(page, '조명 바꾸기');
  await expect(page.getByText('꺼져 있어요')).toBeVisible();
  await press(page, '켜기');
  await page.clock.runFor(2500);
  for (const gadget of [body, stand]) expect((await gadget.commands()).at(-1)).toBe(BLUE_BREATHING);
  await expect(page.getByText('밝기 80%')).toBeVisible();
});

test('조명 바꾸기를 눌러도 타이머는 계속 가고, 첫 화면의 남은 시간을 누르면 돌아온다', async ({ page, body }) => {
  await runUntil(page, 10 * 60);
  await press(page, '조명 바꾸기');
  await expect(button(page, '타이머 10:00')).toBeVisible();
  await press(page, '레드 플로우');
  await page.clock.runFor(1000);
  await expect(button(page, '타이머 09:59')).toHaveText('09:59');
  expect((await body.leds())[0]).toBe('#FF2338');
  await press(page, '타이머 09:59');
  await expect(left(page)).toHaveText('09:59');

  // 첫 화면을 보고 있어도 끝나면 어두운 화면이 된다.
  await press(page, '조명 바꾸기');
  await page.clock.runFor(10 * MINUTE);
  await expect(page.getByText('불을 껐어요')).toBeVisible();
  expect(await body.leds()).toEqual(DARK);
  await press(page, '조명 바꾸기');
  await expect(button(page, '타이머')).toBeVisible();
});

test('어두워지는 도중에 취소하면 원래 밝기로 돌아오고 소리가 멈춘다', async ({ page, body, stand }) => {
  await runUntil(page, 3);
  expect((await body.state()).bright).toBeLessThan(30);
  await press(page, '타이머 취소');
  await expect(button(page, '시작')).toBeVisible();
  await expect.poll(() => sounds(page)).toBe(0);
  await page.clock.runFor(MINUTE);
  for (const gadget of [body, stand]) {
    expect((await gadget.state()).bright).toBe(80);
    expect((await gadget.leds())[0]).toBe('#2B5BFF');
  }
});

test('어두워지는 도중에 조명을 바꾸면 그 조명도 어둡게 켜져 제시간에 꺼진다', async ({ page, body }) => {
  await runUntil(page, 5);
  await press(page, '조명 바꾸기');
  await body.forget();
  await press(page, '레드 플로우');
  await expect(page.getByText('밝기 80%')).toBeVisible();
  await page.clock.runFor(100);
  const bright = parseInt((await body.commands())[0].match(RED_FLOW)![1], 16);
  expect(bright).toBeGreaterThan(30);
  expect(bright).toBeLessThan(45);

  await page.getByRole('slider', { name: '밝기' }).press('End');
  await expect(page.getByText('밝기 100%')).toBeVisible();
  await page.clock.runFor(300);
  expect((await body.state()).bright).toBeLessThan(55);
  await page.clock.runFor(5000);
  expect(await body.leds()).toEqual(DARK);

  await press(page, '조명 바꾸기');
  await press(page, '켜기');
  await page.clock.runFor(2500);
  expect((await body.commands()).at(-1)!.match(RED_FLOW)![1]).toBe('64');
});

test('손으로 꺼도 타이머는 계속 가고, 끝날 때 한 번 더 끈다', async ({ page, body }) => {
  await runUntil(page, 60);
  await press(page, '조명 바꾸기');
  await press(page, '끄기');
  await page.clock.runFor(3000);
  await body.forget();
  await expect(button(page, '타이머 00:57')).toBeVisible();
  await page.clock.runFor(57_500);
  await expect(page.getByText('불을 껐어요')).toBeVisible();
  // 꺼진 동안에는 밝기를 보내지 않는다.
  expect((await body.commands()).map((hex) => hex.slice(6, 8))).toEqual(['09', '0A', '08']);
});

test('끝날 때 켜지는 중이어도 꺼진다', async ({ page, body }) => {
  await runUntil(page, 60);
  await press(page, '조명 바꾸기');
  await press(page, '끄기');
  await page.clock.runFor(59_000);
  await press(page, '켜기');
  await page.clock.runFor(6000);
  await expect(page.getByText('불을 껐어요')).toBeVisible();
  expect(await body.leds()).toEqual(DARK);
});

test('이어서 재생과 연출이 도는 중이어도 꺼지고, 더 켜지지 않는다', async ({ page, body, stand }) => {
  await runUntil(page, 60);
  await press(page, '조명 바꾸기');
  await page.getByRole('tab', { name: '연출' }).click();
  await page.getByRole('tabpanel', { name: '연출' }).getByRole('button', { name: '이어서 재생' }).click();
  await page.clock.runFor(MINUTE - 100);
  expect((await body.state()).bright).toBeLessThan(5);
  await page.clock.runFor(10 * MINUTE);
  await expect(page.getByText('불을 껐어요')).toBeVisible();
  for (const gadget of [body, stand]) expect(await gadget.leds()).toEqual(DARK);
  await press(page, '조명 바꾸기');
  await expect(button(page, '멈추기')).toHaveCount(0);
  await press(page, '켜기');
  await page.clock.runFor(2500);
  for (const gadget of [body, stand]) {
    expect((await gadget.state()).bright).toBe(80);
    expect(await gadget.leds()).not.toContain('#000000');
  }
});

test('조명을 고치는 중에 끝나면 꺼진 첫 화면으로 돌아오고, 켜도 고치는 화면이 다시 열리지 않는다', async ({ page, body }) => {
  await runUntil(page, 60);
  await press(page, '조명 바꾸기');
  await press(page, '블루 브리딩 고치기');
  await press(page, '핑크');
  await page.clock.runFor(61_000);
  expect(await body.leds()).toEqual(DARK);
  await press(page, '조명 바꾸기');
  await expect(page.getByText('꺼져 있어요')).toBeVisible();
  await press(page, '켜기');
  await page.clock.runFor(2500);
  await expect(button(page, '끄기')).toBeVisible();
  expect((await body.leds())[0]).toBe('#2B5BFF');
});

test('조명을 만드는 중에 끝나도 꺼지고, 고르던 것은 남는다', async ({ page, body }) => {
  await runUntil(page, 60);
  await press(page, '조명 바꾸기');
  await page.getByRole('tab', { name: '내 조명' }).click();
  await press(page, '조명 만들기');
  await press(page, '핑크');
  await page.clock.runFor(61_000);
  await expect(page.getByText('불을 껐어요')).toBeVisible();
  expect(await body.leds()).toEqual(DARK);
  await press(page, '조명 바꾸기');
  await expect(button(page, '핑크')).toHaveAttribute('aria-pressed', 'true');
  await page.clock.runFor(1000);
  expect(await body.leds()).toEqual(DARK);

  // 실물이 꺼져 있으니 빛 창도 꺼져 있다가, 무엇이든 고르면 다시 함께 켜진다.
  await expect(page.getByText('꺼져 있어요')).toBeVisible();
  await expect(page.getByRole('slider', { name: '밝기' })).toBeDisabled();
  await press(page, '레드');
  await page.clock.runFor(500);
  await expect(page.getByText('밝기 80%')).toBeVisible();
  await expect(page.getByRole('slider', { name: '밝기' })).toBeEnabled();
  expect((await body.leds())[0]).toBe('#FF2338');
});

test.describe('끝나는 순간 끊겨 있으면', () => {
  test.use({ fake: { remembers: true } });

  test('다시 연결해 끈 뒤에 껐다고 한다', async ({ page, body }) => {
    await runUntil(page, 5);
    await body.set({ hangs: true });
    await body.drop();
    await page.clock.runFor(6000);
    await expect(page.getByText('불을 끄는 중')).toBeVisible();
    await expect(page.getByText('불을 껐어요')).toHaveCount(0);
    expect(await sounds(page)).toBe(1);
    await body.set({ hangs: false });
    await page.clock.runFor(1000);
    await expect(page.getByText('불을 껐어요')).toBeVisible();
    expect(await body.leds()).toEqual(DARK);
  });

  test('못 껐으면 그렇다고 알리고, 다시 끌 수 있다', async ({ page, stand }) => {
    await runUntil(page, 5);
    await stand.set({ refusals: 100 });
    await stand.drop();
    await page.clock.runFor(MINUTE);
    await expect(page.getByText('불을 끄지 못했어요')).toBeVisible();
    await expect(page.getByText('불을 껐어요')).toHaveCount(0);
    await expect.poll(() => sounds(page)).toBe(0);
    await stand.set({ refusals: 0 });
    await press(page, '다시 끄기');
    await page.clock.runFor(1000);
    await expect(page.getByText('불을 껐어요')).toBeVisible();
    expect(await stand.leds()).toEqual(DARK);
  });

  test('못 껐다고 한 뒤에 저절로 연결되면 끄고 고쳐 알린다', async ({ page, body }) => {
    await runUntil(page, 5);
    await body.setPower(false);
    await page.clock.runFor(MINUTE);
    await expect(page.getByText('불을 끄지 못했어요')).toBeVisible();
    await body.setPower(true);
    await comeBack(page);
    await page.clock.runFor(1000);
    await expect(page.getByText('불을 껐어요')).toBeVisible();
    expect(await body.leds()).toEqual(DARK);
  });

  test('끄는 중에 조명을 고르면, 늦게 연결된 기기도 그 조명으로 켜진다', async ({ page, body, stand }) => {
    await runUntil(page, 5);
    await stand.set({ hangs: true });
    await stand.drop();
    await page.clock.runFor(6000);
    await expect(ended(page)).toHaveText('불을 끄는 중');
    await press(page, '조명 바꾸기');
    await press(page, '레드 플로우');
    await stand.set({ hangs: false });
    await page.clock.runFor(5000);
    for (const gadget of [body, stand]) expect(await gadget.leds()).toEqual(Array(17).fill('#FF2338'));
  });

  /** 둘 다 써 온 앱을 베이스 전원이 꺼진 채 다시 연다. */
  async function reopenWithoutStand(page: Page) {
    await openBothConnected(page);
    await page.addInitScript(() => { window.fakeBluetooth.gadgets.베이스.switches.powered = false; });
    await page.reload();
    await expect(page.getByRole('status')).toHaveText(/^기기 1개 연결됨/);
  }

  test('앱을 연 뒤로 연결된 적 없는 베이스에 닿지 않으면, 본체만 껐다고 한다', async ({ page, body }) => {
    await runUntil(page, 0, reopenWithoutStand);
    await page.clock.runFor(MINUTE);
    await expect(ended(page)).toHaveText('연결된 기기만 껐어요');
    await expect(page.getByText('다른 기기는 연결되어 있지 않아요')).toBeVisible();
    expect(await body.leds()).toEqual(DARK);
  });

  test('직접 끊은 기기만 켜져 있으면, 다시 끄기는 닿지 않는 기기 대신 그 기기를 끈다', async ({ page, body }) => {
    await runUntil(page, 60, reopenWithoutStand);
    await press(page, '조명 바꾸기');
    await press(page, '설정');
    await press(page, '기기 1 연결 끊기');
    await page.clock.runFor(90_000);
    await expect(ended(page)).toHaveText('불을 끄지 못했어요');
    await press(page, '다시 끄기');
    await page.clock.runFor(1000);
    expect(await body.leds()).toEqual(DARK);
  });

  test('다시 끄기가 닿지 않는 기기를 기다리는 동안 시작한 새 타이머는 끝내지 않는다', async ({ page, body, stand }) => {
    await runUntil(page, 60);
    await press(page, '조명 바꾸기');
    await press(page, '설정');
    await press(page, '기기 1 연결 끊기');
    await press(page, '기기 2 연결 끊기');
    await page.clock.runFor(61_000);
    await expect(ended(page)).toHaveText('불을 끄지 못했어요');
    await stand.set({ hangs: true });
    await press(page, '다시 끄기');
    await page.clock.runFor(1000);
    await press(page, '조명 바꾸기');
    await press(page, '뒤로');
    await press(page, '레드 플로우');
    await press(page, '타이머');
    await press(page, '15분');
    await press(page, '시작');
    await page.clock.runFor(60_000);
    await expect(left(page)).toHaveText('14:00');
    expect(await body.leds()).toEqual(Array(17).fill('#FF2338'));
  });

  test('앱을 연 뒤로 연결된 적 없는 베이스도 닿으면 끈다', async ({ page, stand }) => {
    await runUntil(page, 5, reopenWithoutStand);
    await stand.setPower(true);
    await page.clock.runFor(6000);
    await expect(ended(page)).toHaveText('불을 껐어요');
    expect((await stand.commands()).at(-1)).toMatch(/^55 AA 08 37( 00){51} /);
  });

  test('직접 끊은 베이스는 건드리지 않고, 본체만 껐다고 한다', async ({ page, stand }) => {
    await runUntil(page, 60);
    await press(page, '조명 바꾸기');
    await press(page, '설정');
    await press(page, '기기 2 연결 끊기');
    await stand.forget();
    await page.clock.runFor(61_000);
    await expect(ended(page)).toHaveText('연결된 기기만 껐어요');
    await expect(page.getByText('다른 기기는 연결되어 있지 않아요')).toBeVisible();
    expect(await stand.commands()).toEqual([]);
  });

  test('모두 직접 끊었으면 껐다고 하지 않는다', async ({ page }) => {
    await runUntil(page, 60);
    await press(page, '조명 바꾸기');
    await press(page, '설정');
    await press(page, '기기 1 연결 끊기');
    await press(page, '기기 2 연결 끊기');
    await page.clock.runFor(61_000);
    await expect(ended(page)).toHaveText('불을 끄지 못했어요');
    // 다시 끄기를 누르면 연결부터 해서 끈다.
    await press(page, '다시 끄기');
    await page.clock.runFor(1000);
    await expect(ended(page)).toHaveText('불을 껐어요');
  });
});

test('기기가 끄기에 답하지 않으면 껐다고 하지 않는다', async ({ page, body }) => {
  await runUntil(page, 5, openConnected);
  await body.set({ replies: false });
  await page.clock.runFor(15_000);
  await expect(page.getByText('불을 끄지 못했어요')).toBeVisible();
  await body.set({ replies: true });
  await press(page, '다시 끄기');
  await page.clock.runFor(500);
  await expect(page.getByText('불을 껐어요')).toBeVisible();
});

test('소리가 막히면 화면을 켜 두라고 알리고, 소리가 나면 알림이 사라진다', async ({ page }) => {
  await openTimer(page, openConnected);
  await page.evaluate(() => { window.fakeAudio.blocked = true; });
  await press(page, '시작');
  await page.clock.runFor(1000);
  await expect(page.getByRole('alert')).toHaveText('화면을 켜 두세요 화면이 꺼지면 타이머가 멈출 수 있어요');
  await expect(left(page)).toHaveText('29:59');
  await page.evaluate(() => { window.fakeAudio.blocked = false; });
  await page.clock.runFor(1000);
  await expect.poll(() => sounds(page)).toBe(1);
  await page.clock.runFor(1000);
  await expect(page.getByRole('alert')).toHaveCount(0);

  // 전화가 와서 멈춘 것처럼 소리를 멈춰도 다시 난다.
  await page.evaluate(() => window.fakeAudio.sounds[0].suspend());
  await expect.poll(() => sounds(page)).toBe(1);
  await expect(page.locator('audio')).toHaveCount(0);
});

test('끝난 화면에서 휴대폰의 뒤로 가기를 누르면 첫 화면이다', async ({ page }) => {
  await runUntil(page, 0);
  await page.clock.runFor(500);
  await expect(page.getByText('불을 껐어요')).toBeVisible();
  await page.goBack();
  await expect(page.getByText('꺼져 있어요')).toBeVisible();
});
