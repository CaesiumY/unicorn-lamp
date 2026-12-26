# unicorn-lamp

MGEX 유니콘 건담 모형에 넣은 블루투스 LED 킷을 안드로이드 휴대폰에서 조작하는 한국어 웹앱입니다. 위챗 미니 앱을 거치지 않고, 열자마자 한 번 눌러 조명을 바꾸려고 만들었습니다.

<p>
  <img src="docs/images/home.png" width="240" alt="첫 화면. 블루 브리딩이 밝기 80%로 켜져 있고 아래에 조명 목록이 있다">
  <img src="docs/images/make.png" width="240" alt="조명 만들기 화면. 색과 효과, 속도를 고른다">
  <img src="docs/images/timer.png" width="240" alt="타이머 화면. 30분을 골랐고 불이 꺼질 시각이 보인다">
</p>

> [!IMPORTANT]
> 지금은 **만든 사람의 유니콘에만 연결됩니다.** 연결할 기기의 블루투스 이름이 코드에 적혀 있기 때문입니다. 같은 킷을 가지고 있다면 [내 유니콘에 연결하기](#내-유니콘에-연결하기)를 따라 이름을 바꿔 쓰세요.

## 할 수 있는 것

- **조명 고르기**: 기본 조명 32개를 한 번 눌러 켜고, 밝기를 조절합니다.
- **연출**: NT-D, 각성, 시스템 부트. LED가 정해진 순서로 바뀌며 켜집니다.
- **조명 만들기**: 색, 효과, 속도, 켤 곳(본체, 베이스)을 골라 내 조명에 저장합니다. 파일로 백업하고 불러올 수 있습니다.
- **이어서 재생**: 보고 있는 목록의 조명을 차례로 바꿔 가며 켭니다.
- **타이머**: 정한 시간이 지나면 불을 끕니다. 휴대폰 화면이 꺼져 있어도 됩니다.
- **앱처럼 쓰기**: 홈 화면에 설치할 수 있고, 설치한 뒤에는 인터넷이 없어도 열립니다.

## 필요한 것

- 안드로이드 휴대폰과 Chrome. 갤럭시 S24 울트라에서 확인했습니다. 아이폰은 아직 지원하지 않습니다([1번 이슈](https://github.com/CaesiumY/unicorn-lamp/issues/1)).
- 블루투스 LED 킷이 들어 있는 유니콘. 모형 몸의 LED를 켜는 **본체**만 있어도 되고, 본체를 세워 두는 **베이스**는 없어도 됩니다.

베이스가 조명, 밝기, 끄기를 본체와 함께 따르는지는 아직 실물로 확인하는 중입니다([15번 이슈](https://github.com/CaesiumY/unicorn-lamp/issues/15)).

## 쓰는 법

1. 유니콘의 전원을 켜고, 휴대폰 Chrome에서 앱을 엽니다. 만든 사람이 쓰는 주소는 https://unicorn-lamp.vercel.app 이고, 이름을 바꿔 직접 배포했다면 그 주소를 엽니다.
2. "연결하기"를 눌러 본체를 고릅니다. 베이스는 이어서 연결하거나 "나중에"로 미룹니다.
3. Chrome 메뉴에서 홈 화면에 추가하면 앱처럼 열립니다.

연결되지 않으면 위챗이나 다른 앱이 유니콘에 연결되어 있지 않은지 먼저 확인하세요.

앱을 열 때 저절로 연결되게 하려면 Chrome 주소창에 `chrome://flags/#enable-web-bluetooth-new-permissions-backend`를 넣고 이 설정을 켭니다. 켜지 않아도 "연결하기"를 눌러 쓸 수 있습니다.

## 내 유니콘에 연결하기

같은 방식으로 통신하는 킷이어야 합니다. 다른 사람의 킷에서는 시험해 보지 않았습니다.

1. 이 저장소를 포크합니다.
2. 본체만 켠 뒤 Chrome에서 `chrome://bluetooth-internals/#devices`를 열고 주변 기기를 검색해 이름을 확인합니다. 확인된 두 기기의 이름은 모두 `632-`로 시작했습니다. 베이스가 있으면 베이스만 켜고 한 번 더 합니다.
3. [src/device/device.ts](src/device/device.ts)의 `BODY_NAME`을 본체 이름으로, `STAND_NAME`을 베이스 이름으로 바꿉니다. 자동 시험도 돌리려면 [tests/fake/bluetooth.ts](tests/fake/bluetooth.ts)에 적힌 같은 이름도 바꿉니다.
4. https 주소로 배포합니다. Vercel이라면 포크한 저장소를 가져오기만 하면 됩니다. 필요한 설정은 [vercel.json](vercel.json)에 있습니다.

## 개발

Node 22 이상과 pnpm 10이 필요합니다.

```
pnpm install
pnpm dev
```

`http://localhost:5173`을 Chrome에서 엽니다. 블루투스는 https나 localhost 주소에서만 됩니다.
설치와 오프라인은 빌드한 앱에서만 되므로 `pnpm build` 뒤에 `pnpm preview`로 엽니다.

`pnpm install`은 git 훅도 켭니다. 다른 작업 폴더(git worktree)에 열려 있는 브랜치로 올리려 하면 막습니다.

### 시험

```
pnpm exec playwright install chromium   # 처음 한 번
pnpm test
pnpm typecheck
```

`pnpm test`는 앱을 빌드해 브라우저에서 열고, 가짜 본체와 베이스를 끼워 화면을 눌러 봅니다. 그래서 유니콘이 없어도 돌릴 수 있습니다. 포트가 겹치면 환경 변수 `PORT`로 바꿉니다.

### 구조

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

### 문서

- [GLOSSARY.md](GLOSSARY.md): 본체, 베이스, 조명, 연출 같은 용어
- [docs/planning/decisions.md](docs/planning/decisions.md): 이렇게 만든 이유와 실물 시험 결과
- [docs/planning/existing-apps.md](docs/planning/existing-apps.md): 먼저 나온 두 앱의 기능과 블루투스 명령
- [docs/device-protocol.md](docs/device-protocol.md): 본체와 베이스로 명령을 보낼 때 지킬 규칙
- [CODING_STANDARDS.md](CODING_STANDARDS.md): 변경을 리뷰할 때 확인하는 것

## 도움받은 것

블루투스 명령을 알아내는 데 먼저 나온 두 웹앱을 참고했습니다: [hongsj87-spec/U-mgex](https://github.com/hongsj87-spec/U-mgex), [madeindra/shenshou-mgex-led](https://github.com/madeindra/shenshou-mgex-led).

## 라이선스

코드는 [MIT 라이선스](LICENSE)로 공개합니다.

모형이나 LED 킷의 제조사와 관계없는 비공식 개인 프로젝트입니다. 제품 이름과 상표의 권리는 각 소유자에게 있습니다.
