import type { Page } from '@playwright/test';
import { expect, openAtOldAddress, openAtOldAddressWithLight, openBothConnected, openConnected, press, reopenConnected, willPick, type GadgetHandle } from './app.ts';
import type { FakeOptions } from './fake/bluetooth.ts';

type Tools = { page: Page; body: GadgetHandle; stand: GadgetHandle };

export type Screen = {
  /** 사진의 파일 이름 */
  file: string;
  title: string;
  /** 앱을 열기 전 가짜 기기의 처음 모습 */
  fake?: Partial<FakeOptions>;
  /** 앱을 열어 그 화면과 상태까지 간다. 시계는 START에서 시작해 흐른다. */
  open: (tools: Tools) => Promise<unknown>;
};

/** 사진에 찍히는 시각이 늘 같게, 시계를 맞추고 시작하는 때. */
export const START = new Date('2026-01-01T15:00:00+09:00');

/** 끊긴 뒤 저절로 다시 연결하기를 그만둘 때까지 걸리는 시간보다 길다. */
const GIVES_UP_MS = 70_000;

const title = (page: Page) => page.getByRole('heading', { level: 1 });
const list = (page: Page, name: string) => page.getByRole('tab', { name }).click();

async function lit({ page }: Tools, open = openConnected) {
  await open(page);
  await press(page, '레드 브리딩');
}

async function settings({ page }: Tools, open = openBothConnected) {
  await open(page);
  await press(page, '설정');
}

/** 내 조명 두 개를 만들고, 마지막 것을 켜 둔다. */
async function saved({ page }: Tools) {
  await openConnected(page);
  await list(page, '내 조명');
  for (const name of ['자기 전에 켜는 조명', '영화 볼 때']) {
    await press(page, '조명 만들기');
    await page.getByRole('textbox', { name: '조명 이름' }).fill(name);
    await press(page, '저장');
    await expect(title(page)).toHaveText(name);
  }
}

/** 15분 타이머를 시작하고 시계를 멈춘다. */
async function timer(tools: Tools, open = openConnected) {
  const { page } = tools;
  await lit(tools, open);
  await press(page, '타이머');
  await press(page, '15분');
  await page.clock.pauseAt(new Date(START.getTime() + 5 * 60_000));
  await press(page, '시작');
  await page.clock.runFor(1000);
}

/** 화면에 보이는 것이 다른 화면과 상태. 새로 만들면 여기에 더한다. */
export const SCREENS: Screen[] = [
  { file: 'unsupported', title: '쓸 수 없는 브라우저', fake: { supported: false }, open: ({ page }) => page.goto('/') },
  { file: 'moved', title: '옛 주소', open: ({ page }) => openAtOldAddress(page) },
  { file: 'moved-saved', title: '내 조명이 있는 옛 주소', open: ({ page }) => openAtOldAddressWithLight(page) },
  {
    file: 'moved-exported',
    title: '옛 주소에서 내 조명을 내보냄',
    async open({ page }) {
      await openAtOldAddressWithLight(page);
      await page.clock.pauseAt(new Date(START.getTime() + 60_000));
      await press(page, '내 조명 내보내기');
      await expect(page.getByRole('button', { name: '저장했어요' })).toBeVisible();
    },
  },
  { file: 'first', title: '처음 연결', open: ({ page }) => page.goto('/') },
  {
    file: 'first-failed',
    title: '처음 연결하지 못함',
    async open({ page, body }) {
      await page.goto('/');
      await body.set({ refusals: 1 });
      await press(page, '연결하기');
      await expect(page.getByRole('alert')).toBeVisible();
    },
  },
  { file: 'home-new', title: '조명을 고르기 전', open: ({ page }) => openConnected(page) },
  { file: 'home', title: '첫 화면', open: (tools) => lit(tools) },
  { file: 'home-two', title: '기기 두 개', open: (tools) => lit(tools, openBothConnected) },
  {
    file: 'home-off',
    title: '끈 뒤',
    async open(tools) {
      await lit(tools);
      await press(tools.page, '끄기');
      await tools.page.clock.runFor(3000);
      await expect(tools.page.getByText('꺼져 있어요')).toBeVisible();
    },
  },
  {
    file: 'home-playing',
    title: '이어서 재생 중',
    async open(tools) {
      await lit(tools);
      await press(tools.page, '이어서 재생');
      await expect(tools.page.getByRole('button', { name: '멈추기' })).toBeVisible();
    },
  },
  {
    file: 'home-timer',
    title: '타이머가 가는 동안의 첫 화면',
    async open(tools) {
      await timer(tools);
      await press(tools.page, '조명 바꾸기');
      await expect(title(tools.page)).toHaveText('레드 브리딩');
    },
  },
  {
    file: 'home-shows',
    title: '연출 목록',
    async open(tools) {
      await lit(tools);
      await list(tools.page, '연출');
    },
  },
  {
    file: 'home-none-saved',
    title: '빈 내 조명',
    async open(tools) {
      await lit(tools);
      await list(tools.page, '내 조명');
    },
  },
  { file: 'home-saved', title: '내 조명', open: saved },
  {
    file: 'home-unlinked',
    title: '다시 열어 연결하기 전',
    async open(tools) {
      await lit(tools);
      await tools.page.reload();
      await expect(title(tools.page)).toHaveText('기기를 연결해 주세요');
    },
  },
  {
    file: 'home-pick-failed',
    title: '연결된 기기 없이 고른 기기에 실패함',
    async open({ page, stand }) {
      await openConnected(page);
      await page.reload();
      await stand.set({ refusals: 1 });
      await willPick(page, '베이스');
      await press(page, '연결하기');
      await expect(page.getByText('연결하지 못했어요')).toBeVisible();
    },
  },
  {
    file: 'home-retrying',
    title: '다시 연결하는 중',
    async open(tools) {
      await lit(tools);
      await tools.body.set({ hangs: true });
      await tools.body.drop();
      await expect(title(tools.page)).toHaveText('다시 연결하는 중');
    },
  },
  {
    file: 'home-lost',
    title: '연결이 끊김',
    async open(tools) {
      await lit(tools);
      await tools.body.set({ refusals: 99 });
      await tools.body.drop();
      await tools.page.clock.runFor(GIVES_UP_MS);
      await expect(title(tools.page)).toHaveText('연결이 끊겼어요');
    },
  },
  {
    file: 'home-one-lost',
    title: '둘 가운데 하나가 끊김',
    async open(tools) {
      await lit(tools, openBothConnected);
      await tools.stand.set({ refusals: 99 });
      await tools.stand.drop();
      await tools.page.clock.runFor(GIVES_UP_MS);
      await expect(tools.page.getByRole('alert')).toContainText('끊겼어요');
    },
  },
  {
    file: 'home-one-retrying',
    title: '둘 가운데 하나를 다시 연결하는 중',
    async open(tools) {
      await lit(tools, openBothConnected);
      await tools.stand.set({ hangs: true });
      await tools.stand.drop();
      await expect(tools.page.getByRole('status')).toContainText('연결하는 중');
    },
  },
  {
    file: 'home-one-left',
    title: '다시 열어 하나만 연결함',
    async open(tools) {
      await lit(tools, openBothConnected);
      await reopenConnected(tools.page);
      await expect(tools.page.getByRole('alert')).toContainText('다른 기기도');
    },
  },
  {
    file: 'home-already',
    title: '이미 연결한 기기를 또 고름',
    async open(tools) {
      await lit(tools, openBothConnected);
      await reopenConnected(tools.page);
      await willPick(tools.page, '본체');
      await press(tools.page, '연결하기');
      await expect(tools.page.getByRole('alert')).toContainText('이미');
    },
  },
  {
    file: 'home-unapplied',
    title: '조명을 바꾸지 못함',
    async open(tools) {
      await openConnected(tools.page);
      await tools.body.set({ rejects: true });
      await press(tools.page, '레드 브리딩');
      await expect(tools.page.getByRole('alert')).toContainText('바꾸지 못했어요');
    },
  },
  { file: 'settings', title: '설정', open: (tools) => settings(tools) },
  {
    file: 'settings-disconnected',
    title: '기기 하나를 끊은 설정',
    async open(tools) {
      await settings(tools);
      await press(tools.page, '기기 2 연결 끊기');
      await expect(tools.page.getByRole('button', { name: '기기 2 지우기' })).toBeVisible();
    },
  },
  {
    file: 'settings-retrying',
    title: '설정에서 다시 연결하는 중',
    async open(tools) {
      await settings(tools);
      await tools.stand.set({ hangs: true });
      await tools.stand.drop();
      await expect(tools.page.getByText('다시 연결하는 중')).toBeVisible();
    },
  },
  {
    file: 'settings-failed',
    title: '설정에서 연결하지 못함',
    async open(tools) {
      await settings(tools);
      await press(tools.page, '기기 2 연결 끊기');
      await tools.stand.set({ refusals: 1 });
      await press(tools.page, '기기 2 연결');
      await expect(tools.page.getByText('연결하지 못했어요')).toBeVisible();
    },
  },
  {
    file: 'settings-add-failed',
    title: '기기를 추가하지 못함',
    async open(tools) {
      await settings(tools, openConnected);
      await tools.stand.set({ refusals: 1 });
      await press(tools.page, '기기 추가');
      await expect(tools.page.getByText('연결하지 못했어요')).toBeVisible();
    },
  },
  {
    file: 'settings-chrome',
    title: '자동 연결, Chrome일 때',
    async open(tools) {
      await settings(tools, openConnected);
      await press(tools.page, '네');
    },
  },
  {
    file: 'settings-other-browser',
    title: '자동 연결, 다른 브라우저일 때',
    async open(tools) {
      await settings(tools, openConnected);
      await press(tools.page, '아니요');
    },
  },
  {
    file: 'make',
    title: '조명 만들기',
    async open({ page }) {
      await openConnected(page);
      await list(page, '내 조명');
      await press(page, '조명 만들기');
      await expect(title(page)).toHaveText('조명 만들기');
    },
  },
  {
    file: 'make-mix',
    title: '여러 색 조명 만들기',
    async open({ page }) {
      await openConnected(page);
      await list(page, '내 조명');
      await press(page, '조명 만들기');
      await press(page, '여러 색');
    },
  },
  {
    file: 'edit',
    title: '내 조명 고치기',
    async open(tools) {
      await saved(tools);
      await press(tools.page, '영화 볼 때 고치기');
      await press(tools.page, '목록에서 위로');
      await expect(tools.page.getByText('목록에서 1번째')).toBeVisible();
    },
  },
  {
    file: 'edit-delete',
    title: '내 조명을 지울지 묻기',
    async open(tools) {
      await saved(tools);
      await press(tools.page, '영화 볼 때 고치기');
      await press(tools.page, '삭제');
      await expect(tools.page.getByRole('alertdialog')).toBeVisible();
    },
  },
  {
    file: 'timer',
    title: '타이머 고르기',
    async open(tools) {
      await lit(tools);
      await press(tools.page, '타이머');
      await press(tools.page, '2시간');
    },
  },
  { file: 'timer-running', title: '타이머가 가는 동안', open: (tools) => timer(tools) },
  {
    file: 'timer-silent',
    title: '타이머가 멈출 수 있을 때',
    async open(tools) {
      await timer(tools);
      await tools.page.evaluate(() => { window.fakeAudio.blocked = true; return window.fakeAudio.sounds[0].suspend(); });
      await tools.page.clock.runFor(1000);
      await expect(tools.page.getByRole('alert')).toBeVisible();
    },
  },
  {
    file: 'timer-done',
    title: '타이머가 끝남',
    async open(tools) {
      await timer(tools);
      await tools.page.clock.runFor(15 * 60_000);
      await expect(tools.page.getByText('불을 껐어요')).toBeVisible();
    },
  },
  {
    file: 'timer-partly',
    title: '타이머가 연결된 기기만 끔',
    async open(tools) {
      const { page } = tools;
      await timer(tools, openBothConnected);
      await press(page, '조명 바꾸기');
      await press(page, '설정');
      await press(page, '기기 2 연결 끊기');
      await page.clock.runFor(15 * 60_000);
      await expect(page.getByText('연결된 기기만 껐어요')).toBeVisible();
    },
  },
  {
    file: 'timer-failed',
    title: '타이머가 끄지 못함',
    async open(tools) {
      await timer(tools);
      await tools.body.set({ replies: false });
      await tools.page.clock.runFor(15 * 60_000 + 15_000);
      await expect(tools.page.getByText('불을 끄지 못했어요')).toBeVisible();
    },
  },
];
