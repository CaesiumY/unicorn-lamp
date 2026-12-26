import { enlarge, expectButtonsFit, expectNoStrayWord, expectNothingHidden, LARGE_TEXT, test } from './app.ts';
import { SCREENS, START } from './screens.ts';

/** `pnpm shots`가 정해 주면, 재는 화면마다 사진을 여기에 남긴다. */
const { SHOTS_DIR } = process.env;

test.use({ timezoneId: 'Asia/Seoul', reducedMotion: 'reduce' });

for (const { file, title, fake = {}, open } of SCREENS) {
  test.describe(() => {
    test.use({ fake });
    test(`${title} 화면은 글자를 키워도 글과 버튼이 잘리거나 가리지 않는다`, async ({ page, body, stand }) => {
      await page.clock.install({ time: START });
      await open({ page, body, stand });
      for (const [size, large] of [['', null], ['-zoom', LARGE_TEXT[0]], ['-text', LARGE_TEXT[1]]] as const) {
        if (large) await enlarge(page, large);
        if (SHOTS_DIR) await page.screenshot({ path: `${SHOTS_DIR}/${file}${size}.png`, animations: 'disabled' });
        await test.step(large?.[0] ?? '보통 글자', async () => {
          await expectNothingHidden(page);
          await expectNoStrayWord(page);
          await expectButtonsFit(page);
        });
      }
    });
  });
}
