import type { Page } from '@playwright/test';
import { expect, openBothConnected, openConnected, press, reopenConnected, test } from './app.ts';

const RED = '#FF2338';
const GREEN = '#2BD964';
const WHITE = '#FFFFFF';
const all = (color: string) => Array(17).fill(color);

/** 켜지는 순서. 한 줄의 LED는 함께 바뀐다. */
const CHEST_OUTWARD = [[14, 10], [15, 11, 13, 9], [17, 16, 12, 8, 7], [4, 3], [5, 2], [6, 1]];
const FOOT_TO_HEAD = [[6, 1], [5, 2], [4, 3], [8, 7], [9], [16, 12], [14, 10], [15, 11], [13], [17]];
const HEAD_TO_FOOT = [[17], [13], [15, 11], [14, 10], [16, 12], [9], [8, 7], [4, 3], [5, 2], [6, 1]];

const NTD_FINAL = '55 AA 02 0B 01 01 23 FF 38 00 00 00 50 58 00 00 00';
const RED_FLOW = '55 AA 02 0B 01 05 23 FF 38 00 00 00 50 58 00 00 00';


/** 시계를 멈추고 연출 목록을 연다. */
async function openShows(page: Page, open = openConnected) {
  await page.clock.install({ time: 0 });
  await open(page);
  await page.getByRole('tab', { name: '연출' }).click();
  await page.clock.pauseAt(60_000);
}

/** 각 LED가 그 색이 된 순서. 여러 번 바뀐 LED는 마지막 것만 친다. */
function reached(commands: string[], color: string) {
  const [r, g, b] = [1, 3, 5].map((i) => color.slice(i, i + 2));
  const leds = commands.filter((hex) => hex.startsWith('55 AA 07') && hex.includes(` 01 ${g} ${r} ${b} `))
    .map((hex) => parseInt(hex.split(' ')[4], 16));
  return leds.filter((led, i) => leds.lastIndexOf(led) === i);
}

/** 순서를 줄마다 끊는다. 한 줄 안의 순서는 따지지 않는다. */
function inRows(leds: number[], rows: number[][]) {
  const rest = [...leds];
  return rows.map((row) => rest.splice(0, row.length).sort((a, b) => a - b));
}
const sorted = (rows: number[][]) => rows.map((row) => [...row].sort((a, b) => a - b));

for (const { name, first, last, rows } of [
  { name: 'NT-D', first: '#000000', last: RED, rows: CHEST_OUTWARD },
  { name: '각성', first: RED, last: GREEN, rows: FOOT_TO_HEAD },
  { name: '시스템 부트', first: '#000000', last: WHITE, rows: HEAD_TO_FOOT },
]) {
  test(`${name}: 연결된 기기가 모두 정한 순서대로 바뀌어 마지막 모습으로 남는다`, async ({ page, body, stand }) => {
    await openShows(page, openBothConnected);
    await press(page, name);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
    await expect(page.getByRole('button', { pressed: true })).toHaveText([name]);
    await expect(page.getByRole('button', { name: /고치기/ })).toHaveCount(0);

    await page.clock.runFor(140);
    for (const gadget of [body, stand]) expect(await gadget.leds()).toEqual(all(first));

    await page.clock.runFor(1400);
    for (const gadget of [body, stand]) {
      const halfway = (await gadget.leds()).filter((led) => led === last).length;
      expect(halfway).toBeGreaterThan(1);
      expect(halfway).toBeLessThan(16);
    }

    await page.clock.runFor(2000);
    for (const gadget of [body, stand]) {
      expect(inRows(reached(await gadget.commands(), last), rows)).toEqual(sorted(rows));
      expect(await gadget.leds()).toEqual(all(last));
    }

    const commands = await body.commands();
    const count = commands.length;
    await page.clock.runFor(10_000);
    expect(await body.commands()).toHaveLength(count);
    for (const gadget of [body, stand]) expect(await gadget.state()).toMatchObject({ leds: all(last), bright: 80 });
  });
}

test('도중에 다른 조명을 누르면 바로 멈추고 그 조명이 켜진다', async ({ page, body }) => {
  await openShows(page);
  await press(page, 'NT-D');
  await page.clock.runFor(1000);
  await body.forget();
  await page.getByRole('tab', { name: '단색' }).click();
  await press(page, '레드 플로우');
  await page.clock.runFor(5000);
  expect(await body.commands()).toEqual([RED_FLOW]);
});

test('도중에 끄기를 누르면 바로 꺼지고, 켜기를 누르면 연출 없이 마지막 모습으로 돌아온다', async ({ page, body }) => {
  await openShows(page);
  await press(page, '각성');
  await page.clock.runFor(1500);
  await body.forget();
  await press(page, '끄기');
  await page.clock.runFor(5000);
  expect(await body.leds()).toEqual(all('#000000'));
  expect(reached(await body.commands(), GREEN)).toEqual([]);

  await body.forget();
  await press(page, '켜기');
  await page.clock.runFor(5000);
  expect(await body.leds()).toEqual(all(GREEN));
  // 처음의 빨강이 다시 나오지 않는다.
  expect((await body.commands()).filter((hex) => hex.includes('23 FF 38'))).toEqual([]);
});

test('끝난 뒤 끄기를 누르면 마지막 모습에서 발부터 꺼진다', async ({ page, body }) => {
  await openShows(page);
  await press(page, '시스템 부트');
  await page.clock.runFor(4000);
  await press(page, '끄기');
  await page.clock.runFor(1000);
  const leds = await body.leds();
  expect([leds[5], leds[0], leds[16]]).toEqual(['#000000', '#000000', WHITE]);
  await page.clock.runFor(1500);
  expect(await body.leds()).toEqual(all('#000000'));
});

test('같은 연출을 다시 누르면 처음부터 다시 보여 준다', async ({ page, body }) => {
  await openShows(page);
  /** 빛 창의 움직임이 시작된 시각. */
  const startedAt = () => page.locator('.window .glow').last()
    .evaluate(async (glow) => (await glow.getAnimations()[0].ready).startTime as number);
  await press(page, 'NT-D');
  const before = await startedAt();
  await page.clock.runFor(1500);
  await body.forget();
  await press(page, 'NT-D');
  expect(await startedAt()).toBeGreaterThan(before);
  await page.clock.runFor(140);
  expect(await body.leds()).toEqual(all('#000000'));
  await page.clock.runFor(4000);
  expect(inRows(reached(await body.commands(), RED), CHEST_OUTWARD)).toEqual(sorted(CHEST_OUTWARD));
  expect(await body.leds()).toEqual(all(RED));
});

test('밝기를 도중에 바꾸면 새 밝기의 마지막 모습이 되고, 끝난 뒤에도 바꿀 수 있다', async ({ page, body, stand }) => {
  await openShows(page, openBothConnected);
  await press(page, 'NT-D');
  await page.clock.runFor(1000);
  for (const gadget of [body, stand]) await gadget.forget();
  await page.getByRole('slider', { name: '밝기' }).press('ArrowLeft');
  await page.clock.runFor(5000);
  for (const gadget of [body, stand]) {
    expect(await gadget.commands()).toEqual([NTD_FINAL.replace(' 50 58 ', ' 4F 58 ')]);
  }

  await page.getByRole('slider', { name: '밝기' }).press('ArrowLeft');
  await page.clock.runFor(500);
  for (const gadget of [body, stand]) {
    expect(await gadget.leds()).toEqual(all(RED));
    expect((await gadget.state()).bright).toBe(78);
  }
});

test('도중에 하나가 끊겼다가 다시 연결되면 그것만 마지막 모습으로 맞추고, 남은 하나는 연출을 마친다', async ({ page, body, stand }) => {
  await openShows(page, openBothConnected);
  await press(page, 'NT-D');
  await page.clock.runFor(700);
  await body.drop();
  await body.forget();
  await expect(page.getByRole('status')).toHaveText('기기 1개 연결됨, 연결하는 중');
  // 1초 뒤 저절로 다시 붙을 때 연출은 아직 끝나지 않았다.
  await page.clock.runFor(1200);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('NT-D');
  await page.clock.runFor(5000);
  // 인사 뒤에 마지막 모습만 보내고, 남은 순서는 이어 가지 않는다.
  expect((await body.commands()).slice(1)).toEqual([NTD_FINAL]);
  expect(inRows(reached(await stand.commands(), RED), CHEST_OUTWARD)).toEqual(sorted(CHEST_OUTWARD));
  for (const gadget of [body, stand]) expect(await gadget.leds()).toEqual(all(RED));
});

test('다시 열면 연출을 되풀이하지 않고 마지막 모습으로 켠다', async ({ page, body }) => {
  await openShows(page);
  await press(page, 'NT-D');
  await page.clock.runFor(4000);
  await reopenConnected(page);
  await expect(page.getByRole('button', { pressed: true })).toHaveText(['NT-D']);
  await page.clock.runFor(4000);
  expect((await body.commands()).slice(1)).toEqual([NTD_FINAL]);
  expect(await page.locator('.window .glow').evaluate((glow) => getComputedStyle(glow).animationName)).toBe('none');
});

for (const how of ['연출을 누르면', '이어서 재생을 누르면']) {
  test(`기기가 끊겨 있을 때 ${how} 연결한 뒤 처음부터 보여 준다`, async ({ page, body }) => {
    await openShows(page);
    await body.set({ hangs: true });
    await body.drop();
    await body.forget();
    await press(page, how === '연출을 누르면' ? 'NT-D' : '이어서 재생');
    await page.clock.runFor(5000);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('다시 연결하는 중');
    await body.set({ hangs: false });
    await page.clock.runFor(150);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('NT-D');
    expect(await body.leds()).toEqual(all('#000000'));
    await page.clock.runFor(3000);
    expect(inRows(reached(await body.commands(), RED), CHEST_OUTWARD)).toEqual(sorted(CHEST_OUTWARD));
    expect(await body.leds()).toEqual(all(RED));
  });
}

test('연결을 기다리는 연출은 다른 조명을 누르면 취소된다', async ({ page, body }) => {
  await openShows(page);
  await body.set({ hangs: true });
  await body.drop();
  await body.forget();
  await press(page, 'NT-D');
  await page.getByRole('tab', { name: '단색' }).click();
  await press(page, '레드 플로우');
  await body.set({ hangs: false });
  await page.clock.runFor(5000);
  expect((await body.commands()).slice(1)).toEqual([RED_FLOW]);
});

test('연출 도중에 하나를 끊으면 둘 다 마지막 모습으로 맞춘 뒤 끊는다', async ({ page, body, stand }) => {
  await openShows(page, openBothConnected);
  await press(page, 'NT-D');
  await page.clock.runFor(1000);
  await press(page, '설정');
  await press(page, '기기 1 연결 끊기');
  await page.clock.runFor(500);
  for (const gadget of [body, stand]) expect(await gadget.leds()).toEqual(all(RED));
  expect((await body.state()).connected).toBe(false);
  expect((await stand.state()).connected).toBe(true);
});

test('하나뿐인 기기가 도중에 끊겼다가 다시 연결되면 마지막 모습으로 맞춘다', async ({ page, body }) => {
  await openShows(page);
  await press(page, 'NT-D');
  await page.clock.runFor(700);
  await body.drop();
  await body.forget();
  await page.clock.runFor(1200);
  expect((await body.commands()).slice(1)).toEqual([NTD_FINAL]);
  expect(await page.locator('.window .glow').evaluate((glow) => getComputedStyle(glow).animationName)).toBe('none');
  await page.clock.runFor(5000);
  expect((await body.commands()).slice(1)).toEqual([NTD_FINAL]);
});

test('재생 중인 연출 도중에 다시 적용하면, 그 기기에는 LED를 하나씩 바꾸는 명령을 더 보내지 않는다', async ({ page, body }) => {
  await openShows(page);
  await press(page, '이어서 재생');
  await page.clock.runFor(700);
  await body.set({ rejects: true });
  await page.clock.runFor(100);
  await body.set({ rejects: false });
  await body.forget();
  await press(page, '다시 적용');
  await page.clock.runFor(1000);
  const commands = await body.commands();
  expect(commands).toContain(NTD_FINAL);
  expect(commands.slice(commands.indexOf(NTD_FINAL)).filter((hex) => hex.startsWith('55 AA 07'))).toEqual([]);
});
