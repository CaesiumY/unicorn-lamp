import type { Page } from '@playwright/test';
import { expect, openBothConnected, openConnected, test } from './app.ts';

const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
const shows = (page: Page, name: string) => expect(page.getByRole('heading', { level: 1 })).toHaveText(name);

const ONE_COLOR = [
  '블루 브리딩', '화이트 솔리드', '레드 플로우', '그린 브리딩', '시안 스택', '바이올렛 코멧',
  '레드', '그린', '블루', '옐로', '레드 브리딩', '웜 화이트 솔리드', '핑크 커튼', '오렌지 마퀴', '민트 체이스', '블루 스트로브',
];
const WHITE = Array(17).fill('#FFFFFF');
const RED = Array(17).fill('#FF2338');

/** 시계를 멈추고 첫 화면을 연다. */
async function open(page: Page, connect = openConnected) {
  await page.clock.install({ time: 0 });
  await connect(page);
  await page.clock.pauseAt(60_000);
}

async function openList(page: Page, name: string) {
  await page.getByRole('tab', { name }).click();
  // 멈춘 시계를 조금 돌려야 앞 목록이 사라진다.
  await page.clock.runFor(100);
}

/** 제목이 바뀔 때까지 시계를 돌리고, 걸린 시간(ms)과 새 제목을 준다. */
async function nextLight(page: Page) {
  const title = page.getByRole('heading', { level: 1 });
  const before = await title.textContent();
  for (let took = 200; took <= 20_000; took += 200) {
    await page.clock.runFor(200);
    const name = await title.textContent();
    if (name !== before) return { name, took };
  }
  throw new Error(`${before} 다음 조명으로 넘어가지 않음`);
}

test('켜진 조명이 없으면 맨 위부터 차례로 켜고, 끝까지 가면 처음으로 돌아온다', async ({ page, body, stand }) => {
  await open(page, openBothConnected);
  await press(page, '이어서 재생');
  await shows(page, ONE_COLOR[0]);
  const names = [];
  for (let i = 0; i < ONE_COLOR.length; i += 1) names.push((await nextLight(page)).name);
  expect(names).toEqual([...ONE_COLOR.slice(1), ONE_COLOR[0]]);

  await nextLight(page);
  await page.clock.runFor(100);
  for (const gadget of [body, stand]) expect(await gadget.leds()).toEqual(WHITE);
});

test('켜진 조명이 보고 있는 목록에 있으면 거기서부터, 없으면 맨 위부터 시작한다', async ({ page }) => {
  await open(page);
  await press(page, '블루 스트로브');
  await press(page, '이어서 재생');
  await shows(page, '블루 스트로브');
  expect((await nextLight(page)).name).toBe('블루 브리딩');
  await press(page, '멈추기');

  await openList(page, '여러 색');
  await press(page, '이어서 재생');
  await shows(page, '레인보우 페이드');
});

// 한 번 움직이는 데 걸리는 시간은 시안의 짐작이다.
for (const [name, cycle] of [['블루 브리딩', 4000], ['바이올렛 코멧', 2400], ['핑크 커튼', 3000], ['오렌지 마퀴', 8000], ['레인보우 페이드', 8000]] as const) {
  test(`${name}의 움직임이 끝난 뒤에 다음 조명으로 넘어간다`, async ({ page }) => {
    await open(page);
    if (name === '레인보우 페이드') await openList(page, '여러 색');
    await press(page, name);
    await press(page, '이어서 재생');
    const { took } = await nextLight(page);
    expect(took).toBeGreaterThanOrEqual(cycle);
    expect(took).toBeLessThan(cycle * 3);
  });
}

test('멈추면 켜진 조명이 그대로 남고 아무것도 다시 보내지 않는다', async ({ page, body }) => {
  await open(page);
  await press(page, '이어서 재생');
  await nextLight(page);
  await page.clock.runFor(500);
  await body.forget();
  await press(page, '멈추기');
  await page.clock.runFor(30_000);
  await shows(page, '화이트 솔리드');
  await expect(page.getByRole('button', { name: '이어서 재생' })).toBeVisible();
  expect(await body.commands()).toEqual([]);
  expect(await body.leds()).toEqual(WHITE);
});

test('조명을 보내기 전에 멈춰도 화면에 보이는 조명이 켜진다', async ({ page, body }) => {
  await open(page);
  await press(page, '레드 플로우');
  // 앞 명령을 보내고 쉬는 20ms 안이라 새 명령은 줄에서 기다린다.
  await press(page, '화이트 솔리드');
  await press(page, '이어서 재생');
  await press(page, '멈추기');
  await page.clock.runFor(500);
  await shows(page, '화이트 솔리드');
  expect(await body.leds()).toEqual(WHITE);
});

test('조명을 직접 누르면 이어서 재생이 멈춘다', async ({ page, body }) => {
  await open(page);
  await press(page, '이어서 재생');
  await page.clock.runFor(1000);
  await press(page, '레드 플로우');
  await expect(page.getByRole('button', { name: '이어서 재생' })).toBeVisible();
  await page.clock.runFor(30_000);
  await shows(page, '레드 플로우');
  expect(await body.leds()).toEqual(RED);
});

test('끄면 이어서 재생이 멈추고, 꺼진 채로 재생을 누르면 켜진다', async ({ page, body }) => {
  await open(page);
  await press(page, '화이트 솔리드');
  await press(page, '이어서 재생');
  await page.clock.runFor(1000);
  await press(page, '끄기');
  await expect(page.getByRole('button', { name: '이어서 재생' })).toBeVisible();
  await page.clock.runFor(30_000);
  await expect(page.getByText('꺼져 있어요')).toBeVisible();
  expect(await body.leds()).toEqual(Array(17).fill('#000000'));

  await press(page, '이어서 재생');
  await page.clock.runFor(500);
  await expect(page.getByText('밝기 80%')).toBeVisible();
  await shows(page, '화이트 솔리드');
  expect(await body.leds()).toEqual(WHITE);
});

test('다른 목록을 보거나 설정에 다녀와도 재생하던 목록이 이어진다', async ({ page }) => {
  await open(page);
  await press(page, '이어서 재생');
  await openList(page, '여러 색');
  await expect(page.getByRole('button', { name: '멈추기' })).toBeVisible();
  expect((await nextLight(page)).name).toBe('화이트 솔리드');
  await press(page, '설정');
  await page.clock.runFor(4500);
  await press(page, '뒤로');
  await shows(page, '레드 플로우');
  await expect(page.getByRole('button', { name: '멈추기' })).toBeVisible();
});

test('재생 중에 밝기를 바꾸면 재생은 이어지고 다음 조명도 그 밝기로 켜진다', async ({ page, body }) => {
  await open(page);
  await press(page, '이어서 재생');
  await page.clock.runFor(500);
  await body.forget();
  await page.getByRole('slider', { name: '밝기' }).press('ArrowLeft');
  await page.clock.runFor(100);
  expect(await body.commands()).toEqual(['55 AA 03 01 4F 00 00']);
  await expect(page.getByRole('button', { name: '멈추기' })).toBeVisible();
  expect((await nextLight(page)).name).toBe('화이트 솔리드');
  await page.clock.runFor(100);
  expect(await body.state()).toMatchObject({ leds: WHITE, bright: 79 });
});

test('휴대폰이 잠들어 타이머가 늦게 깨면 한 조명만 넘어가고, 그 조명을 제 시간만큼 켜 둔다', async ({ page }) => {
  await open(page);
  await press(page, '이어서 재생');
  await page.clock.fastForward(60_000);
  await shows(page, '화이트 솔리드');
  await page.clock.runFor(3000);
  await shows(page, '화이트 솔리드');
});

test('재생 중에 끊겨도 재생은 이어지고, 다시 연결한 기기는 그때의 조명으로 켜진다', async ({ page, body, stand }) => {
  const errors: Error[] = [];
  page.on('pageerror', (error) => errors.push(error));
  await open(page, openBothConnected);
  await press(page, '이어서 재생');
  await page.clock.runFor(500);
  // 1초와 3초 뒤의 시도는 실패하고, 7초 뒤에 저절로 다시 연결된다.
  await body.set({ refusals: 2 });
  await body.drop();
  await page.clock.runFor(4000);
  expect(await stand.leds()).toEqual(WHITE);
  await shows(page, '다시 연결하는 중');

  await page.clock.runFor(3100);
  await shows(page, '화이트 솔리드');
  await expect(page.getByRole('button', { name: '멈추기' })).toBeVisible();
  expect(await body.leds()).toEqual(WHITE);
  expect((await nextLight(page)).name).toBe('레드 플로우');
  expect(errors).toEqual([]);
});

const PACE = { speed: 88, direction: 0, bright: 60, target: '함께' };
const MINE = [
  { ...PACE, id: 'a', name: '자기 전', kind: '한 가지 색', color: '#FFFFFF', effect: '브리딩', speed: 1 },
  { ...PACE, id: 'b', name: '자기 전', kind: '한 가지 색', color: '#FF2338', effect: '솔리드', target: '본체만' },
  { ...PACE, id: 'c', name: '영화', kind: '한 가지 색', color: '#2B5BFF', effect: '솔리드' },
];

async function openMine(page: Page) {
  await page.addInitScript((lights) => localStorage.setItem('saved-lights', JSON.stringify(lights)), MINE);
  await open(page, openBothConnected);
  await openList(page, '내 조명');
}

test('내 조명도 저장한 밝기와 켤 곳대로 차례로 켜고, 이름이 같아도 누른 조명부터 시작한다', async ({ page, body, stand }) => {
  await openMine(page);
  await page.getByRole('button', { name: '영화' }).click();
  await page.clock.runFor(500);
  await page.getByRole('button', { name: '자기 전' }).nth(1).click();
  await press(page, '이어서 재생');
  await page.clock.runFor(500);
  expect(await body.state()).toMatchObject({ leds: RED, bright: 60 });
  expect(await stand.leds()).toEqual(Array(17).fill('#2B5BFF'));
  expect((await nextLight(page)).name).toBe('영화');
});

test('느리게 만든 조명은 그만큼 오래 켜 둔다', async ({ page, body }) => {
  await openMine(page);
  await press(page, '이어서 재생');
  await page.clock.runFor(10_000);
  expect(await body.leds()).toEqual(WHITE);
  await page.clock.runFor(10_000);
  expect(await body.leds()).toEqual(RED);
});

test('꺼지는 도중에 재생하면 첫 조명이 가지 않는 기기도 섞인 채로 남지 않는다', async ({ page, stand }) => {
  await openMine(page);
  await page.getByRole('button', { name: '자기 전' }).nth(1).click();
  await press(page, '끄기');
  await page.clock.runFor(1000);
  await press(page, '이어서 재생');
  await page.clock.runFor(500);
  expect(await stand.leds()).toEqual(Array(17).fill('#000000'));
});

test('재생 중에 빈 내 조명을 보아도 멈출 수 있다', async ({ page }) => {
  await open(page);
  await press(page, '이어서 재생');
  await openList(page, '내 조명');
  await press(page, '멈추기');
  await expect(page.getByRole('tabpanel').getByRole('button')).toHaveText(['조명 만들기']);
});

test('재생 중에 다시 적용을 눌러도 재생이 이어진다', async ({ page, body }) => {
  await open(page);
  await body.set({ replies: false });
  await press(page, '이어서 재생');
  await page.clock.runFor(3500);
  await body.set({ replies: true });
  await press(page, '다시 적용');
  await expect(page.getByRole('button', { name: '멈추기' })).toBeVisible();
  expect((await nextLight(page)).name).toBe('화이트 솔리드');
});

test('본체가 연결되어 있지 않을 때 재생을 누르면 연결하고 재생한다', async ({ page, body }) => {
  await open(page);
  await page.reload();
  await press(page, '이어서 재생');
  await shows(page, '블루 브리딩');
  await page.clock.runFor(100);
  expect(await body.leds()).toEqual(Array(17).fill('#2B5BFF'));
  expect((await nextLight(page)).name).toBe('화이트 솔리드');
});

test('연출도 차례로 켜고, 하나가 끝나 마지막 모습이 된 뒤에 다음으로 넘어간다', async ({ page, body, stand }) => {
  await open(page, openBothConnected);
  await openList(page, '연출');
  await press(page, '이어서 재생');
  await shows(page, 'NT-D');
  await page.clock.runFor(1000);
  expect(new Set(await body.leds()).size).toBeGreaterThan(1);
  await page.clock.runFor(2000);
  await shows(page, 'NT-D');
  expect(await body.leds()).toEqual(RED);
  expect((await nextLight(page)).name).toBe('각성');
  await page.clock.runFor(1500);
  expect(new Set(await body.leds()).size).toBeGreaterThan(1);
  expect(await stand.leds()).toEqual(Array(17).fill('#2BD964'));
  expect((await nextLight(page)).name).toBe('시스템 부트');
  expect((await nextLight(page)).name).toBe('NT-D');
});

test('연출 도중에 멈추면 그 연출만 마지막 모습까지 보여 주고 끝낸다', async ({ page, body }) => {
  await open(page);
  await openList(page, '연출');
  await press(page, '이어서 재생');
  await page.clock.runFor(1000);
  await press(page, '멈추기');
  await expect(page.getByRole('button', { name: '이어서 재생' })).toBeVisible();
  await page.clock.runFor(3000);
  expect(await body.leds()).toEqual(RED);
  await body.forget();
  await page.clock.runFor(30_000);
  await shows(page, 'NT-D');
  expect(await body.commands()).toEqual([]);
});

test('연출 도중에 밝기를 바꿔도 재생이 이어지고 새 밝기로 끝난다', async ({ page, body }) => {
  await open(page);
  await openList(page, '연출');
  await press(page, '이어서 재생');
  await page.clock.runFor(1000);
  await page.getByRole('slider', { name: '밝기' }).press('ArrowLeft');
  await page.clock.runFor(2000);
  expect(await body.state()).toMatchObject({ leds: RED, bright: 79 });
  expect((await nextLight(page)).name).toBe('각성');
});
