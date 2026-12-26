// 앱의 모든 화면을 찍어 shots/에 둔다. 커밋을 주면 그때의 화면도 찍어, 달라진 화면만 나란히 모은다.
//   pnpm shots               지금 화면
//   pnpm shots origin/main   main과 비교
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const OUT = resolve('shots');
const PER_SHEET = 8;
const [commit] = process.argv.slice(2);

/** pnpm은 윈도우에서 셸을 거쳐야 실행된다. 여기에 넘기는 말은 모두 이 파일에 적힌 것이다. */
const pnpm = (command, cwd, env = {}) =>
  execFileSync(`pnpm ${command}`, { cwd, shell: true, stdio: 'inherit', env: { ...process.env, ...env } });

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();

/** folder에 있는 앱의 화면을 out에 찍는다. */
function shoot(folder, out) {
  mkdirSync(out, { recursive: true });
  pnpm('exec playwright test screens.spec.ts', folder, { SHOTS_DIR: out });
}

/** 이름이 가리키는 커밋. 찍을 수 없는 커밋이면 아무것도 지우거나 찍기 전에 그만둔다. */
function findCommit(name) {
  const id = git('rev-parse', '--verify', '--end-of-options', `${name}^{commit}`);
  if (!git('ls-tree', '--name-only', id, 'tests/screens.ts')) {
    console.error(`${name}에는 화면 목록(tests/screens.ts)이 없어서 찍을 수 없어요`);
    process.exit(1);
  }
  return id;
}

/** 커밋을 임시 폴더에 꺼내, 그 커밋의 화면 목록으로 찍는다. 옛 화면은 지금의 목록으로 열 수 없다. */
function shootCommit(id, out) {
  const folder = mkdtempSync(join(tmpdir(), 'unicorn-shots-'));
  try {
    git('clone', '--quiet', '--shared', '--no-checkout', '.', folder);
    git('-C', folder, 'checkout', '--quiet', id);
    pnpm('install --frozen-lockfile --prefer-offline', folder);
    shoot(folder, out);
  } finally {
    rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
  }
}

/** 사진을 여덟 장씩 이름과 함께 한 장에 모은다. 전과 후가 늘 같은 줄에 오게 한 줄에 네 장을 둔다. */
async function makeSheets(name, shots) {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1200, height: 100 } });
  for (let at = 0; at < shots.length; at += PER_SHEET) {
    const cells = shots.slice(at, at + PER_SHEET).map(([label, path]) =>
      `<figure><figcaption>${label}</figcaption><img src="data:image/png;base64,${readFileSync(path, 'base64')}"></figure>`);
    await page.setContent(`<style>
      body { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin: 12px; font: 14px sans-serif; }
      figure { margin: 0; } img { width: 100%; }
    </style>${cells.join('')}`);
    const path = join(OUT, `${name}-${at / PER_SHEET + 1}.png`);
    await page.screenshot({ path, fullPage: true });
    console.log(pathToFileURL(path).href);
  }
  await browser.close();
}

const commitId = commit && findCommit(commit);
rmSync(OUT, { recursive: true, force: true });
const [before, after] = [join(OUT, 'before'), join(OUT, 'after')];
shoot(process.cwd(), after);
// 같은 화면의 보통 글자, 큰 글자 사진이 이어지게 한다.
const nameOf = (file) => file.replace('.png', '');
const files = readdirSync(after).sort((a, b) => (nameOf(a) < nameOf(b) ? -1 : 1));

if (!commitId) {
  await makeSheets('sheet', files.map((file) => [file, join(after, file)]));
} else {
  shootCommit(commitId, before);
  const old = new Set(readdirSync(before));
  const added = files.filter((file) => !old.has(file));
  const removed = [...old].filter((file) => !files.includes(file));
  const changed = files.filter((file) => old.has(file) && !readFileSync(join(before, file)).equals(readFileSync(join(after, file))));
  console.log(`달라짐 ${changed.length}장, 새로 생김 ${added.length}장, 없어짐 ${removed.length}장`);
  await makeSheets('changed', [
    ...changed.flatMap((file) => [[`전: ${file}`, join(before, file)], [`후: ${file}`, join(after, file)]]),
    ...added.map((file) => [`새로 생김: ${file}`, join(after, file)]),
    ...removed.map((file) => [`없어짐: ${file}`, join(before, file)]),
  ]);
}
