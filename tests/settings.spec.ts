import type { Page } from '@playwright/test';
import { enlarge, expect, expectButtonsFit, expectNothingHidden, LARGE_TEXT, openBothConnected, openConnected, press, test, willPick } from './app.ts';

const RED = Array(17).fill('#FF2338');
const BLACK = Array(17).fill('#000000');

const row = (page: Page, name: string) => page.locator('.gadget').filter({ hasText: name }).getByRole('status');

/** 세 낱말이 넘는 안내인데 마지막 줄에 낱말이 하나만 남은 것. */
const strayWords = (page: Page) => page.locator('.auto').evaluate((group) => {
  const found: string[] = [];
  const texts = document.createTreeWalker(group, NodeFilter.SHOW_TEXT);
  for (let node = texts.nextNode(); node; node = texts.nextNode()) {
    const text = node.textContent!.trim();
    const last = text.lastIndexOf(' ');
    if (node.parentElement!.closest('code, button') || text.split(' ').length <= 3) continue;
    const topOf = (from: number, to: number) => {
      const range = document.createRange();
      range.setStart(node!, from);
      range.setEnd(node!, to);
      return range.getBoundingClientRect().top;
    };
    if (topOf(last - 1, last) < topOf(last + 1, text.length)) found.push(text);
  }
  return found;
});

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
  await expect(row(page, '본체')).toHaveText('쓰던 기기예요');
  expect(await body.state()).toMatchObject({ connected: true });
});

test('맞바꾸면 다시 고르지 않고 본체와 베이스가 서로 바뀐다', async ({ page, body, stand }) => {
  await openSettings(page);
  await press(page, '본체와 베이스 맞바꾸기');
  await expect(page.getByText('맞바꿨어요')).toBeVisible();
  await press(page, '본체와 베이스 맞바꾸기');
  await expect(page.getByText('원래대로 되돌렸어요')).toBeVisible();
  await press(page, '본체와 베이스 맞바꾸기');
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

test('바꾸지 못한 뒤 연결을 끊거나 다시 연결하면 지금 상태가 보인다', async ({ page, newBody }) => {
  await openSettings(page);
  await newBody.setPower(true);
  await newBody.set({ refusals: 1 });
  await willPick(page, '새 본체');
  await press(page, '본체 바꾸기');
  await expect(row(page, '본체')).toHaveText('바꾸지 못했어요');
  await press(page, '본체 연결 끊기');
  await expect(row(page, '본체')).toHaveText('연결 안 됨');
  await press(page, '본체 연결');
  await expect(row(page, '본체')).toHaveText('연결됨');
});

test('바꾸지 못한 뒤 쓰던 기기가 저절로 끊기면 끊긴 상태가 보인다', async ({ page, body, newBody }) => {
  await openSettings(page);
  await newBody.setPower(true);
  await newBody.set({ refusals: 1 });
  await willPick(page, '새 본체');
  await press(page, '본체 바꾸기');
  await expect(row(page, '본체')).toHaveText('바꾸지 못했어요');
  await body.set({ refusals: 9 });
  await body.drop();
  await expect(row(page, '본체')).toHaveText('다시 연결하는 중');
});

test('맞바꾼 뒤 기기를 바꾸면, 다시 맞바꿔도 되돌렸다고 하지 않는다', async ({ page, newBody }) => {
  await openSettings(page);
  await press(page, '본체와 베이스 맞바꾸기');
  await newBody.setPower(true);
  await willPick(page, '새 본체');
  await press(page, '베이스 바꾸기');
  await expect.poll(async () => (await newBody.state()).connected).toBe(true);
  await press(page, '본체와 베이스 맞바꾸기');
  await expect(page.getByText('맞바꿨어요')).toBeVisible();
});

test('베이스를 미뤘어도 본체를 바꿀 때 아는 이름의 베이스는 고를 수 없다', async ({ page, body, stand }) => {
  await openConnected(page);
  await press(page, '설정');
  // 고르는 창에 본체만 나오므로 쓰던 본체를 고르게 된다.
  await willPick(page, '베이스');
  await press(page, '본체 바꾸기');
  await expect(row(page, '본체')).toHaveText('쓰던 기기예요');
  expect((await body.state()).connected).toBe(true);
  expect(await stand.attempts()).toEqual([]);
});

test.describe('시계를 멈추고', () => {
  /** 켜 둔 조명과 새 본체가 있는 설정 화면을 연다. */
  async function openStopped(page: Page, newBody: { setPower(on: boolean): Promise<void> }) {
    await page.clock.install({ time: 0 });
    await openBothConnected(page);
    await newBody.setPower(true);
    await willPick(page, '새 본체');
    await page.clock.pauseAt(60_000);
  }

  test('바꾸는 중에 타이머가 끝나면, 새 본체까지 꺼진 것을 확인한 뒤에 껐다고 한다', async ({ page, newBody }) => {
    await openStopped(page, newBody);
    await press(page, '레드 브리딩');
    await press(page, '타이머');
    await press(page, '15분');
    await press(page, '시작');
    await press(page, '조명 바꾸기');
    await press(page, '설정');
    await newBody.set({ hangs: true, rejects: true });
    await page.clock.runFor(15 * 60_000 - 4000);
    await press(page, '본체 바꾸기');
    await page.clock.runFor(5000);
    const ended = page.locator('.timer-run');
    await expect(ended).toContainText('불을 껐어요');

    await newBody.set({ hangs: false });
    await page.clock.runFor(15_000);
    await expect(ended).not.toContainText(/^불을 껐어요/);
    await newBody.set({ rejects: false });
    await press(page, '다시 끄기');
    await page.clock.runFor(1000);
    await expect(ended).toContainText(/^불을 껐어요/);
    expect(await newBody.leds()).toEqual(BLACK);
  });

  test('본체를 기다리던 연출은 바꾼 본체에서 처음부터 보인다', async ({ page, body, newBody }) => {
    await openStopped(page, newBody);
    await body.set({ refusals: 99 });
    await body.drop();
    await page.clock.runFor(61_000);
    await page.getByRole('tab', { name: '연출' }).click();
    await press(page, 'NT-D');
    await page.clock.runFor(12_000);
    await press(page, '설정');
    await press(page, '본체 바꾸기');
    await expect(row(page, '본체')).toHaveText('연결됨');
    await page.clock.runFor(1000);
    expect(new Set(await newBody.leds()).size).toBeGreaterThan(1);
    await page.clock.runFor(3000);
    expect(await newBody.leds()).toEqual(RED);
  });

  test('이어서 재생 중에 바꾸면 재생을 멈추고 둘을 같은 조명으로 맞춘다', async ({ page, stand, newBody }) => {
    await openStopped(page, newBody);
    await press(page, '이어서 재생');
    await page.clock.runFor(1000);
    await press(page, '설정');
    await press(page, '본체 바꾸기');
    await expect(row(page, '본체')).toHaveText('연결됨');
    await page.clock.runFor(30_000);
    for (const gadget of [stand, newBody]) expect(await gadget.leds()).toEqual(RED);
    await press(page, '뒤로');
    await expect(page.getByRole('button', { name: '이어서 재생' })).toBeVisible();
  });

  test('포기한 연결이 늦게 붙어도, 다시 고른 연결을 끊지 않는다', async ({ page, newBody }) => {
    await openStopped(page, newBody);
    await press(page, '설정');
    await newBody.set({ hangs: true });
    await press(page, '본체 바꾸기');
    await page.clock.runFor(10_020);
    await expect(row(page, '본체')).toHaveText('바꾸지 못했어요');
    await press(page, '본체 바꾸기');
    // 가짜 기기는 시도마다 50ms 간격으로 붙을 수 있는지 본다. 나중 시도가 먼저 붙게 시각을 맞춘다.
    await page.clock.runFor(40);
    await newBody.set({ hangs: false });
    await page.clock.runFor(20);
    await expect(row(page, '본체')).toHaveText('연결됨');
    await page.clock.runFor(500);
    await expect(row(page, '본체')).toHaveText('연결됨');
    expect(await newBody.state()).toMatchObject({ connected: true });
    expect(await newBody.attempts()).toHaveLength(2);
  });

  test('두 번 다 포기한 연결이 늦게 붙으면 남기지 않고 끊는다', async ({ page, newBody }) => {
    await openStopped(page, newBody);
    await press(page, '설정');
    await newBody.set({ hangs: true });
    await press(page, '본체 바꾸기');
    await page.clock.runFor(10_020);
    await press(page, '본체 바꾸기');
    await page.clock.runFor(10_030);
    await expect(row(page, '본체')).toHaveText('바꾸지 못했어요');
    // 나중 시도가 먼저 붙고, 처음 시도가 그 뒤에 붙는다.
    await newBody.set({ hangs: false });
    await page.clock.runFor(500);
    expect((await newBody.state()).connected).toBe(false);
  });

  test('다시 고른 연결이 거부된 뒤에 포기한 연결이 붙어도 남기지 않고 끊는다', async ({ page, newBody }) => {
    await openStopped(page, newBody);
    await press(page, '설정');
    await newBody.set({ hangs: true });
    await press(page, '본체 바꾸기');
    await page.clock.runFor(10_020);
    await press(page, '본체 바꾸기');
    await page.clock.runFor(40);
    await newBody.set({ hangs: false, refusals: 1 });
    await page.clock.runFor(500);
    await expect(row(page, '본체')).toHaveText('바꾸지 못했어요');
    expect((await newBody.state()).connected).toBe(false);
  });

  for (const succeeds of [true, false]) {
    test(`끊긴 본체를 바꾸는 중에 누른 조명은, 바꾸기가 ${succeeds ? '되면 새 본체에' : '안 되면 쓰던 본체에'} 켜진다`, async ({ page, body, stand, newBody }) => {
      await openStopped(page, newBody);
      await press(page, '설정');
      await press(page, '본체 연결 끊기');
      await page.clock.runFor(1000);
      await newBody.set({ hangs: true });
      await press(page, '본체 바꾸기');
      await press(page, '뒤로');
      await press(page, '레드 브리딩');
      await page.clock.runFor(500);
      // 새 본체가 붙을 때까지는 쓰던 본체가 켜져 있다.
      expect(await body.state()).toMatchObject({ connected: true, leds: RED });
      if (succeeds) await newBody.set({ hangs: false });
      await page.clock.runFor(11_000);
      const [used, unused] = succeeds ? [newBody, body] : [body, newBody];
      for (const gadget of [used, stand]) expect(await gadget.state()).toMatchObject({ connected: true, leds: RED });
      expect((await unused.state()).connected).toBe(false);
      await expect(page.getByRole('status')).toHaveText('본체, 베이스 연결됨');
    });
  }

  test('바꾸려고 고른 기기를 첫 화면에서 또 골라도, 먼저 붙은 연결이 끊기지 않는다', async ({ page, body }) => {
    await page.clock.install({ time: 0 });
    await openConnected(page);
    await page.reload();
    await page.clock.pauseAt(60_000);
    await press(page, '설정');
    await body.set({ hangs: true });
    await press(page, '본체 바꾸기');
    await page.clock.runFor(20);
    await press(page, '뒤로');
    await press(page, '연결하기');
    // 가짜 기기는 시도마다 50ms 간격으로 붙을 수 있는지 본다. 바꾸기 쪽이 먼저 붙게 시각을 맞춘다.
    await page.clock.runFor(20);
    await body.set({ hangs: false });
    await page.clock.runFor(1000);
    await expect(page.getByRole('status')).toHaveText('본체 연결됨');
    expect((await body.state()).connected).toBe(true);
    expect(await body.attempts()).toHaveLength(2);
  });

  test('한쪽에만 켠 조명은 맞바꾸면 새 자리를 따라간다', async ({ page, body, stand, newBody }) => {
    await openStopped(page, newBody);
    await press(page, '블루 브리딩');
    await page.clock.runFor(200);
    await press(page, '블루 브리딩 고치기');
    await press(page, '레드');
    await press(page, '본체만');
    await press(page, '저장');
    await page.clock.runFor(500);
    const BLUE = Array(17).fill('#2B5BFF');
    expect([await body.leds(), await stand.leds()]).toEqual([RED, BLUE]);
    await press(page, '설정');
    await press(page, '본체와 베이스 맞바꾸기');
    await page.clock.runFor(500);
    expect([await body.leds(), await stand.leds()]).toEqual([BLUE, RED]);
  });
});

for (const large of LARGE_TEXT) {
  test(`${large[0]} 설정의 글이 버튼에 가리지 않는다`, async ({ page, body, stand, newBody }) => {
    await page.clock.install();
    await openBothConnected(page);
    await enlarge(page, large);
    await press(page, '설정');
    await expectNothingHidden(page);
    await newBody.setPower(true);
    await newBody.set({ refusals: 1 });
    await willPick(page, '새 본체');
    await press(page, '본체 바꾸기');
    await expect(row(page, '본체')).toHaveText('바꾸지 못했어요');
    await expectNothingHidden(page);
    for (const gadget of [body, stand]) {
      await gadget.set({ hangs: true });
      await gadget.drop();
    }
    for (const name of ['본체', '베이스']) await expect(row(page, name)).toHaveText('다시 연결하는 중');
    await expectNothingHidden(page);
    for (const answer of ['네', '아니요']) {
      await press(page, answer);
      await expectNothingHidden(page);
      expect(await strayWords(page)).toEqual([]);
    }
    // 저장했다는 말은 잠깐만 보여서, 시계를 멈추고 잰다.
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
    await press(page, '파일로 내보내기');
    // 저장했다는 말은 버튼 안의 오른쪽에 겹쳐 보인다. 버튼의 글자와 만나지만 않으면 된다.
    const edges = await page.locator('.backup').evaluate((group) => {
      const range = document.createRange();
      const boxOf = (el: Element) => { range.selectNodeContents(el); return range.getBoundingClientRect(); };
      const [label, note] = [boxOf(group.querySelector('button')!), boxOf(group.querySelector('.saved-note')!)];
      const middle = (box: DOMRect) => (box.top + box.bottom) / 2;
      return { label: label.right, note: note.left, lower: middle(note) - middle(label) };
    });
    expect(edges.note).toBeGreaterThan(edges.label);
    expect(Math.abs(edges.lower)).toBeLessThan(3);
  });
}

test('연결하지 못한 뒤 저절로 다시 연결하거나 끊으면 지금 상태가 보인다', async ({ page, body }) => {
  await page.clock.install();
  await openConnected(page);
  await body.set({ refusals: 99 });
  await body.drop();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('다시 연결하는 중');
  await page.clock.runFor(70_000);
  await press(page, '설정');
  await press(page, '본체 연결');
  await expect(row(page, '본체')).toHaveText('연결하지 못했어요');
  await body.set({ hangs: true });
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(row(page, '본체')).toHaveText('다시 연결하는 중');
  await press(page, '본체 연결 끊기');
  await expect(row(page, '본체')).toHaveText('연결 안 됨');
});

test('끊긴 본체를 바꾸기로 다시 고르면 그 본체에 다시 연결한다', async ({ page, body }) => {
  await openSettings(page);
  await body.set({ refusals: 1 });
  await body.drop();
  await expect(row(page, '본체')).toHaveText('다시 연결하는 중');
  await press(page, '본체 바꾸기');
  await expect(row(page, '본체')).toHaveText('연결됨');
  await expect.poll(() => body.leds()).toEqual(RED);

  await press(page, '본체 연결 끊기');
  await expect(row(page, '본체')).toHaveText('연결 안 됨');
  await press(page, '본체 바꾸기');
  await expect(row(page, '본체')).toHaveText('연결됨');
  expect((await body.state()).connected).toBe(true);
});

test('보통 글자에서는 어떤 상태든 버튼이 이름과 같은 줄에 있다', async ({ page, body, newBody }) => {
  await openSettings(page);
  const inLine = async (text: string) => {
    await expect(row(page, '본체')).toHaveText(text);
    const gadget = page.locator('.gadget').first();
    const [name, button] = [await gadget.locator('> span').boundingBox(), await gadget.getByRole('button').first().boundingBox()];
    expect(button!.y).toBeLessThan(name!.y + name!.height);
  };
  await inLine('연결됨');
  await press(page, '본체 바꾸기');
  await inLine('쓰던 기기예요');
  await newBody.setPower(true);
  await newBody.set({ refusals: 1 });
  await willPick(page, '새 본체');
  await press(page, '본체 바꾸기');
  await inLine('바꾸지 못했어요');
  await body.set({ hangs: true });
  await body.drop();
  await inLine('다시 연결하는 중');
  await press(page, '본체 연결 끊기');
  await inLine('연결 안 됨');
  await body.set({ hangs: false, refusals: 1 });
  await press(page, '본체 연결');
  await inLine('연결하지 못했어요');
});

test('바꾸는 동안에는 같은 기기의 연결을 누를 수 없다', async ({ page, stand }) => {
  await openBothConnected(page);
  await page.reload();
  await press(page, '설정');
  await stand.set({ hangs: true });
  await willPick(page, '베이스');
  await press(page, '베이스 바꾸기');
  await expect(row(page, '베이스')).toHaveText('바꾸는 중');
  await expect(page.getByRole('button', { name: '베이스 연결', exact: true })).toBeDisabled();
  await stand.set({ hangs: false });
  await expect(row(page, '베이스')).toHaveText('연결됨');
});

test('바꾸려다 고르는 창을 닫으면 맞바꾼 것을 잊지 않는다', async ({ page }) => {
  await openSettings(page);
  await press(page, '본체와 베이스 맞바꾸기');
  await page.evaluate(() => { window.fakeBluetooth.options.cancelsChooser = true; });
  await press(page, '본체 바꾸기');
  await expect(row(page, '본체')).toHaveText('연결됨');
  await press(page, '본체와 베이스 맞바꾸기');
  await expect(page.getByText('원래대로 되돌렸어요')).toBeVisible();
});
