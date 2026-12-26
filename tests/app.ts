import { test as base, expect, type Page } from '@playwright/test';
import { installFakeAudio } from './fake/audio.ts';
import {
  installFakeBluetooth, UNKNOWN_COLOR,
  type FakeOptions, type GadgetName, type GadgetSwitches,
} from './fake/bluetooth.ts';

export { expect, UNKNOWN_COLOR };

const DEFAULTS: FakeOptions = {
  supported: true, remembers: false, remembered: [], recallMs: 0, cancelsChooser: false, picks: '본체', excludes: true, gadgets: {},
  names: { 본체: '632-221bedd30f4f8', 베이스: '632-2214e0e594727' },
};

/** 시험에서 가짜 본체나 베이스를 들여다보고 조작하는 손잡이. */
class GadgetHandle {
  constructor(private page: Page, private name: GadgetName) {}

  /** 받은 명령과 받은 시각(ms). */
  received() {
    return this.page.evaluate((name) => window.fakeBluetooth.gadgets[name].received, this.name);
  }

  /** 받은 명령만. 예: '55 AA 01 01 00 00 00' */
  async commands() {
    return (await this.received()).map(({ hex }) => hex);
  }

  /** 여기까지 받은 명령을 지운다. */
  forget() {
    return this.page.evaluate((name) => { window.fakeBluetooth.gadgets[name].received.length = 0; }, this.name);
  }

  /** 켠 조명이 없는 채로 연결된 기기가 꺼질 때까지 기다린 뒤, 여기까지 받은 명령을 지운다. */
  async forgetCheck() {
    await expect.poll(async () => (await this.commands()).at(-1)).toMatch(/^55 AA 08 37( 00){51} /);
    await this.forget();
  }

  /** 연결을 시도받은 시각(ms). */
  attempts() {
    return this.page.evaluate((name) => window.fakeBluetooth.gadgets[name].attempts, this.name);
  }

  state() {
    return this.page.evaluate((name) => window.fakeBluetooth.gadgets[name].state, this.name);
  }

  async leds() {
    return (await this.state()).leds;
  }

  set(switches: Partial<Omit<GadgetSwitches, 'powered'>>) {
    return this.page.evaluate(({ name, switches }) => {
      Object.assign(window.fakeBluetooth.gadgets[name].switches, switches);
    }, { name: this.name, switches });
  }

  setPower(on: boolean) {
    return this.page.evaluate(({ name, on }) => window.fakeBluetooth.gadgets[name].setPower(on), { name: this.name, on });
  }

  drop() {
    return this.page.evaluate((name) => window.fakeBluetooth.gadgets[name].drop(), this.name);
  }
}

/** 블루 브리딩을 밝기 80으로 켜는 명령. */
export const BLUE_BREATHING = '55 AA 02 0B 01 02 5B 2B FF 00 00 00 50 58 00 00 00';

/** 이제부터 고르는 창에서 사용자가 고를 기기를 정한다. */
export const willPick = (page: Page, name: GadgetName) =>
  page.evaluate((name) => { window.fakeBluetooth.options.picks = name; }, name);

export const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();

type Fixtures = {
  /** test.use({ fake: { ... } })로 앱을 열기 전 가짜 기기의 처음 모습을 정한다. */
  fake: Partial<FakeOptions>;
  body: GadgetHandle;
  stand: GadgetHandle;
  /** 이름이 본체와 같은 다른 킷의 본체. 켜야 고르는 창에 나온다. */
  newBody: GadgetHandle;
};

export const test = base.extend<Fixtures>({
  fake: [{}, { option: true }],
  page: async ({ page, fake }, use) => {
    await page.addInitScript(installFakeBluetooth, { options: { ...DEFAULTS, ...fake }, unknownColor: UNKNOWN_COLOR });
    await page.addInitScript(installFakeAudio);
    await use(page);
  },
  body: async ({ page }, use) => use(new GadgetHandle(page, '본체')),
  stand: async ({ page }, use) => use(new GadgetHandle(page, '베이스')),
  newBody: async ({ page }, use) => use(new GadgetHandle(page, '새 본체')),
});

/** 버튼이 모두 화면 옆으로 넘치지 않고, 누르기 쉬운 크기인지. 시험은 화면 밖의 버튼도 누를 수 있어서 따로 잰다. */
export async function expectButtonsFit(page: Page) {
  const { width } = page.viewportSize()!;
  for (const button of await page.getByRole('button').all()) {
    const box = (await button.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  }
}

/** 글이 버튼에 가리거나, 버튼 글자가 버튼 밖으로 나가거나, 화면이 옆으로 밀리지 않는지. 큰 글자에서 확인한다. */
export async function expectNothingHidden(page: Page) {
  const hidden = await page.evaluate(() => {
    const found: string[] = [];
    const isShown = (el: Element) => getComputedStyle(el).visibility === 'visible';
    for (const screen of [document.documentElement, ...document.querySelectorAll('main')]) {
      if (isShown(screen) && screen.scrollWidth > screen.clientWidth) found.push('화면이 옆으로 넘침');
    }
    const buttons = [...document.querySelectorAll('button')].filter(isShown);
    for (const button of buttons) if (button.scrollWidth > button.clientWidth) found.push(`버튼 글자가 넘침: ${button.textContent}`);
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = texts.nextNode(); node; node = texts.nextNode()) {
      if (!isShown(node.parentElement!)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const text of range.getClientRects()) {
        for (const button of buttons) {
          const box = button.getBoundingClientRect();
          const meets = text.left < box.right && text.right > box.left && text.top < box.bottom && text.bottom > box.top;
          if (meets && !button.contains(node)) found.push(`"${node.textContent}" 글이 "${button.textContent}" 버튼과 겹침`);
        }
      }
    }
    return found;
  });
  expect(hidden).toEqual([]);
}

/** 큰 글자를 쓰는 휴대폰. 화면을 통째로 키우는 것(좁아짐)과 글자만 키우는 것이 있다. */
export const LARGE_TEXT = [
  ['화면을 1.3배로 키우면', { width: 277, height: 600 }, '100%'],
  ['글자만 1.5배로 키우면', { width: 360, height: 780 }, '150%'],
] as const;

export async function enlarge(page: Page, [, size, text]: (typeof LARGE_TEXT)[number]) {
  await page.setViewportSize(size);
  await page.addStyleTag({ content: `html { text-size-adjust: ${text}; }` });
}

/** 처음 연 앱에서 본체를 골라, 베이스를 묻는 화면까지 간다. */
export async function connectFirstBody(page: Page) {
  await press(page, '연결하기');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('베이스도 연결할까요?');
}

/** 앱을 열고 본체를 연결한 뒤, 베이스는 미루고 첫 화면까지 간다. */
export async function openConnected(page: Page) {
  await page.goto('/');
  await connectFirstBody(page);
  await page.getByRole('button', { name: '나중에' }).click();
  await expect(page.getByRole('status')).toHaveText('본체 연결됨');
}

/** 앱을 열고 본체와 베이스를 차례로 연결해 첫 화면까지 간다. */
export async function openBothConnected(page: Page) {
  await page.goto('/');
  await connectFirstBody(page);
  await page.getByRole('button', { name: '연결하기' }).click();
  await expect(page.getByRole('status')).toHaveText('본체, 베이스 연결됨');
}

/** 한 번 연결했던 앱을 자동 연결이 막힌 휴대폰에서 다시 연 뒤, 본체를 연결한다. */
export async function reopenConnected(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: '연결하기' }).click();
  await expect(page.getByRole('status')).toHaveText(/^본체 연결됨/);
}

/** 본체와 베이스를 모두 연결했던 앱을 자동 연결이 막힌 휴대폰에서 다시 연 뒤, 둘 다 연결한다. */
export async function reopenBothConnected(page: Page) {
  await reopenConnected(page);
  await page.getByRole('button', { name: '연결하기' }).click();
  await expect(page.getByRole('status')).toHaveText('본체, 베이스 연결됨');
}
