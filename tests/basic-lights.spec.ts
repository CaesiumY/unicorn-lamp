import { expect, openConnected, test } from './app.ts';

// 종류와 번호, 이어서 초록, 빨강, 파랑. 오렌지, 옐로, 웜 화이트는 화면 색보다 초록이 적다.
const LIGHTS = {
  '한 가지 색': [
    ['레드 브리딩', '01 02 23 FF 38'],
    ['블루 브리딩', '01 02 5B 2B FF'],
    ['화이트 솔리드', '01 01 FF FF FF'],
    ['레드 플로우', '01 05 23 FF 38'],
    ['그린 브리딩', '01 02 D9 2B 64'],
    ['시안 스택', '01 06 C4 25 F5'],
    ['바이올렛 코멧', '01 04 4B A4 FF'],
    ['레드', '01 C9 23 FF 38'],
    ['그린', '01 CA D9 2B 64'],
    ['블루', '01 CC 5B 2B FF'],
    ['옐로', '01 CD A7 FF 2B'],
    ['웜 화이트 솔리드', '01 01 CD FF A8'],
    ['핑크 커튼', '01 09 6F FF A8'],
    ['오렌지 마퀴', '01 07 62 FF 1A'],
    ['민트 체이스', '01 08 E6 2E A6'],
    ['블루 스트로브', '01 03 5B 2B FF'],
  ],
  '여러 색': [
    ['레인보우 페이드', '03 01 00 00 00'],
    ['레인보우 시머', '03 02 00 00 00'],
    ['레인보우 스트로브', '03 03 00 00 00'],
    ['레인보우 점프', '03 04 00 00 00'],
    ['레인보우 스파클', '03 05 00 00 00'],
    ['트라이컬러 체이스', '03 07 00 00 00'],
    ['트라이컬러 퍼플', '03 08 00 00 00'],
    ['트라이컬러 옐로', '03 09 00 00 00'],
    ['트라이컬러 페이드', '03 0A 00 00 00'],
    ['트라이컬러 크로스', '03 0B 00 00 00'],
    ['트라이컬러 스트로브', '03 0C 00 00 00'],
    ['트라이컬러 플래시', '03 0D 00 00 00'],
    ['트라이컬러 레드', '03 0E 00 00 00'],
    ['트라이컬러 시안', '03 0F 00 00 00'],
    ['투톤', '01 CB 23 FF 38'],
    ['일렉트로', '01 CE 23 FF 38'],
  ],
};

for (const [list, lights] of Object.entries(LIGHTS)) {
  test(`"${list}" 기본 조명 16개를 누르면 본체가 맞는 명령을 받는다`, async ({ page, body }) => {
    await openConnected(page);
    await body.forgetCheck();
    await page.getByRole('tab', { name: list }).click();
    const panel = page.getByRole('tabpanel', { name: list });
    await expect(panel.locator('.light')).toHaveText(lights.map(([name]) => name));
    await expect(panel.getByText('16개')).toBeVisible();
    for (const [name, look] of lights) {
      await body.forget();
      await panel.getByRole('button', { name, exact: true }).click();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
      await expect(page.getByRole('button', { pressed: true })).toHaveText([name]);
      await expect.poll(() => body.commands()).toEqual([`55 AA 02 0B ${look} 00 00 00 50 58 00 00 00`]);
    }
  });
}

test('노랑과 주황은 보낼 때만 초록을 줄이고 화면의 색은 그대로다', async ({ page, body }) => {
  await openConnected(page);
  await body.forgetCheck();
  for (const [name, shown, sent] of [
    ['옐로', 'rgb(255, 208, 43)', '#FFA72B'],
    ['오렌지 마퀴', 'rgb(255, 122, 26)', '#FF621A'],
  ]) {
    const button = page.getByRole('button', { name, exact: true });
    await button.click();
    await expect.poll(() => body.leds()).toEqual(Array(17).fill(sent));
    const dot = await button.locator('.dot').evaluate((el) => getComputedStyle(el).background);
    expect(dot).toContain(shown);
    const glow = await page.locator('.window').evaluate((el) =>
      [...el.querySelectorAll('*')].map((part) => getComputedStyle(part).background).join());
    expect(glow).toContain(shown);
  }
});
