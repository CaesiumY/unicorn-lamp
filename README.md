# unicorn-lamp

유니콘 모형의 LED를 안드로이드 휴대폰에서 조작하는 한국어 웹앱이다. 휴대폰 홈 화면에 설치하면 앱처럼 열리고, 인터넷이 없어도 된다. 용어는 [GLOSSARY.md](GLOSSARY.md), 정한 이유는 [docs/planning/decisions.md](docs/planning/decisions.md)에 있다.

## 실행

Node 22 이상이 필요하다.

```
npm ci
npm run dev
```

`http://localhost:5173`을 Chrome에서 연다. 블루투스는 https나 localhost 주소에서만 된다.
설치와 오프라인은 빌드한 앱에서만 되므로 `npm run build` 뒤에 `npm run preview`로 연다.

## 시험

```
npx playwright install chromium   # 처음 한 번
npm test
npm run typecheck
```

`npm test`는 앱을 빌드해 브라우저에서 열고, 가짜 본체와 베이스를 끼워 화면을 눌러 본다. 포트가 겹치면 환경 변수 `PORT`로 바꾼다.

## 구조

| 위치 | 하는 일 |
|---|---|
| `src/remote.ts` | 화면이 하는 요청("이 조명을 켜라")을 받아 기기로 보내고, 지금 상태를 알려 준다 |
| `src/device` | 본체와 베이스 각각의 연결, 명령 줄 세우기 |
| `src/light` | 조명을 명령으로 바꾸는 규칙, 기본 조명 |
| `src/motion` | 순서대로 끄고 켜기, 연출, 이어서 재생처럼 시간에 따라 보내는 것. 한 번에 하나만 돈다 |
| `src/timer` | 정한 시각에 불을 끄는 타이머 |
| `src/store` | 내 조명, 마지막 조명, 써 온 기기를 휴대폰에 저장하고, 내 조명을 백업 파일로 바꾼다 |
| `src/screens` | 화면과 CSS. 명령의 바이트는 모른다 |
| `src/sw.js` | 오프라인용 저장. 빌드할 때 `vite.config.ts`가 파일 목록을 채운다 |
| `tests/fake` | 가짜 본체와 베이스 |
| `tests/app.ts` | 시험에서 앱을 열고 가짜 기기를 조작하는 도구 |
| `prototype` | 실물로 명령을 확인한 시험 페이지 |
| `docs/design` | 확정한 화면의 원본 |
