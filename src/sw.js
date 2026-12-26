// 앱을 통째로 저장해 인터넷 없이도 열리게 한다. vite.config.ts가 아래 두 값을 채워 /sw.js로 내보낸다.
const VERSION = '__VERSION__';
const FILES = __FILES__;

const APP = `app-${VERSION}`;
// 글꼴은 조각이 100개가 넘어서 미리 받지 않고, 쓰인 조각만 저장한다.
const FONTS = 'fonts';

// 배포 주소가 로그인 뒤에 있으면 로그인 화면이 대신 올 수 있다. 하나라도 그러면 저장을 통째로 그만둔다.
async function download(file) {
  const response = await fetch(file, { cache: 'reload', redirect: 'error' });
  if (!response.ok) throw new Error(`${file}: ${response.status}`);
  return [file, response];
}

async function install() {
  const downloads = await Promise.all(FILES.map(download));
  const cache = await caches.open(APP);
  await Promise.all(downloads.map(([file, response]) => cache.put(file, response)));
  await self.skipWaiting();
}

async function activate() {
  const names = await caches.keys();
  await Promise.all(names.filter((name) => name !== APP && name !== FONTS).map((name) => caches.delete(name)));
  await self.clients.claim();
}

async function answer(request, { pathname }) {
  const saved = await caches.match(request, { ignoreVary: true });
  if (saved) return saved;
  const response = await fetch(request);
  if (pathname.endsWith('.woff2') && response.ok && !response.redirected) {
    const copy = response.clone();
    await (await caches.open(FONTS)).put(request, copy);
  }
  return response;
}

self.addEventListener('install', (event) => event.waitUntil(install()));
self.addEventListener('activate', (event) => event.waitUntil(activate()));
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method === 'GET' && url.origin === location.origin) event.respondWith(answer(event.request, url));
});
