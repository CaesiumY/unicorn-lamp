import { test as base, expect, type Page } from '@playwright/test';
import { installFakeAudio } from './fake/audio.ts';
import {
  installFakeBluetooth, UNKNOWN_COLOR,
  type FakeOptions, type GadgetName, type GadgetSwitches,
} from './fake/bluetooth.ts';

export { expect, UNKNOWN_COLOR };

const DEFAULTS: FakeOptions = {
  supported: true, remembers: false, remembered: [], recallMs: 0, cancelsChooser: false, gadgets: {},
};

/** 시험에서 가짜 본체나 베이스를 들여다보고 조작하는 손잡이. */
export class GadgetHandle {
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

/** 글이 버튼에 가리거나, 버튼 글자가 버튼 밖으로 나가거나, 화면이 옆으로 밀리지 않는지. */
export async function expectNothingHidden(page: Page) {
  const hidden = await page.evaluate(() => {
    const found: string[] = [];
    // 물어보는 창이 떠 있으면 그 밑의 화면은 누를 수 없으므로 창만 본다.
    const top = document.querySelector('[role="alertdialog"]') ?? document.body;
    const isShown = (el: Element) => getComputedStyle(el).visibility === 'visible';
    for (const screen of [document.documentElement, ...document.querySelectorAll('main')]) {
      if (isShown(screen) && screen.scrollWidth > screen.clientWidth) found.push('화면이 옆으로 넘침');
    }

    /** el의 자리에서, other와 함께 움직이지 않는 스크롤 칸에 가려진 만큼을 뺀 것. */
    function seen(rect: DOMRect, el: Element, other: Element) {
      let { left, right, top, bottom } = rect;
      for (let box = el.parentElement; box && !box.contains(other); box = box.parentElement) {
        if (getComputedStyle(box).overflowY === 'visible') continue;
        const edge = box.getBoundingClientRect();
        [left, right] = [Math.max(left, edge.left), Math.min(right, edge.right)];
        [top, bottom] = [Math.max(top, edge.top), Math.min(bottom, edge.bottom)];
      }
      return { left, right, top, bottom };
    }

    const buttons = [...top.querySelectorAll('button')].filter(isShown);
    for (const button of buttons) if (button.scrollWidth > button.clientWidth) found.push(`버튼 글자가 넘침: ${button.textContent}`);
    const texts = document.createTreeWalker(top, NodeFilter.SHOW_TEXT);
    for (let node = texts.nextNode(); node; node = texts.nextNode()) {
      const holder = node.parentElement!;
      if (!isShown(holder)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const rect of range.getClientRects()) {
        for (const button of buttons) {
          if (button.contains(node)) continue;
          const text = seen(rect, holder, button);
          const box = seen(button.getBoundingClientRect(), button, holder);
          const [left, right] = [Math.max(text.left, box.left), Math.min(text.right, box.right)];
          const [upper, lower] = [Math.max(text.top, box.top), Math.min(text.bottom, box.bottom)];
          if (left < right && upper < lower) found.push(`"${node.textContent}" 글이 "${button.textContent}" 버튼과 겹침`);
        }
      }
    }
    return found;
  });
  expect(hidden).toEqual([]);
}

/** 세 낱말이 넘는 문장이 여러 줄이 될 때, 마지막 줄에 낱말 하나만 남지 않는지. */
export async function expectNoStrayWord(page: Page) {
  const stray = await page.evaluate(() => {
    const found: string[] = [];
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = texts.nextNode(); node; node = texts.nextNode()) {
      const text = node.textContent!.trimEnd();
      const last = text.lastIndexOf(' ');
      const holder = node.parentElement!;
      if (getComputedStyle(holder).visibility !== 'visible' || holder.closest('code, button, script, style')) continue;
      if (text.trim().split(' ').length <= 3) continue;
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
  expect(stray).toEqual([]);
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

const OLD_ADDRESS = 'https://unicorn-lamp.vercel.app';
export const NEW_ADDRESS = 'https://unicorn-lamp.pages.dev/';

/** 시험하는 앱을 옛 주소에서 연다. 새 주소에는 빈 화면을 둔다. */
export async function openAtOldAddress(page: Page) {
  await serveAtOldAddress(page);
  await page.route(`${NEW_ADDRESS}**`, (route) => route.fulfill({ contentType: 'text/html', body: '' }));
  await page.goto(OLD_ADDRESS);
}

/** 내 조명이 하나 있는 휴대폰에서 앱을 옛 주소로 연다. */
export async function openAtOldAddressWithLight(page: Page) {
  await openConnected(page);
  await page.getByRole('tab', { name: '내 조명' }).click();
  await press(page, '조명 만들기');
  await press(page, '저장');
  await expect(page.getByRole('button', { name: '조명 만들기' })).toBeVisible();
  const lights = await page.evaluate(() => localStorage.getItem('saved-lights')!);
  await serveAtOldAddress(page);
  // 앱이 새 주소로 넘기기 전에 조명을 넣으려고, 앱이 아닌 파일을 먼저 연다.
  await page.goto(`${OLD_ADDRESS}/manifest.webmanifest`);
  await page.evaluate((lights) => localStorage.setItem('saved-lights', lights), lights);
  await page.goto(OLD_ADDRESS);
  await expect(page.getByRole('button', { name: '내 조명 내보내기' })).toBeVisible();
}

async function serveAtOldAddress(page: Page) {
  await page.route(`${OLD_ADDRESS}/**`, async (route) => {
    const { pathname } = new URL(route.request().url());
    const response = await fetch(new URL(pathname, test.info().project.use.baseURL));
    await route.fulfill({
      status: response.status,
      contentType: response.headers.get('content-type') ?? undefined,
      body: Buffer.from(await response.arrayBuffer()),
    });
  });
}

/** 앱을 열고 본체를 연결해 첫 화면까지 간다. */
export async function openConnected(page: Page) {
  await page.goto('/');
  await press(page, '연결하기');
  await expect(page.getByRole('status')).toHaveText('연결됨');
}

/** 앱을 열고 본체를 연결한 뒤, 설정에서 베이스를 더하고 첫 화면으로 돌아온다. */
export async function openBothConnected(page: Page) {
  await openConnected(page);
  await press(page, '설정');
  await press(page, '기기 추가');
  await expect(page.getByRole('button', { name: '기기 2 연결 끊기' })).toBeVisible();
  await press(page, '뒤로');
  await expect(page.getByRole('status')).toHaveText('기기 2개 연결됨');
}

/** 한 번 연결했던 앱을 자동 연결이 막힌 휴대폰에서 다시 연 뒤, 첫 기기를 연결한다. */
export async function reopenConnected(page: Page) {
  await page.goto('/');
  await press(page, '연결하기');
  await expect(page.getByRole('status')).toHaveText(/연결됨/);
}

/** 기기 두 개를 연결했던 앱을 자동 연결이 막힌 휴대폰에서 다시 연 뒤, 둘 다 연결한다. */
export async function reopenBothConnected(page: Page) {
  await reopenConnected(page);
  await press(page, '연결하기');
  await expect(page.getByRole('status')).toHaveText('기기 2개 연결됨');
}
