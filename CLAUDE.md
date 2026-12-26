# unicorn-lamp

본체나 베이스로 보내는 명령을 더하거나 바꾸기 전에 `docs/device-protocol.md`를 읽는다. 실물에서만 드러나는 규칙이 있다.

기능이나 연결 방식을 정하는 질문을 내기 전에 `docs/planning/existing-apps.md`에서 먼저 나온 앱의 방식을 찾아, "그 방식대로"와 "만들지 않기"를 선택지에 넣는다.

## PR의 화면 사진

사용자는 앱을 직접 열지 않고 PR만 보고 화면을 검토한다. 화면에 보이는 것(배치, 색, 글, 움직임)이 바뀌는 PR은 본문의 Evidence에 사진을 넣는다.

- 바뀐 화면과 상태마다 전과 후를 같은 조건으로 찍어 표에 나란히 둔다. 새 화면은 후만 넣는다. 움직임이 바뀌면 영상을 넣는다.
- `pnpm shots origin/main`으로 찍는다. 달라진 화면만 전후로 `shots/changed-*.png`에 모인다. 한 장씩 직접 보고 어색한 줄바꿈과 배치를 고친 뒤, 원본(`shots/before`, `shots/after`)을 올린다.
- 새로 만든 화면이나 상태는 `tests/screens.ts`에 더한다. 사진과 글 잘림 검사가 이 목록을 함께 쓴다.
- 파일은 커밋하지 않고 `gh pr create`나 `gh pr edit`의 `--attach`로 올린다. 올린 뒤 PR 본문에서 사진이 모두 보이는지 확인한다.
- 리뷰를 반영하다 화면이 또 바뀌면 사진도 새로 찍어 바꾼다.

## Agent skills

### Issue tracker

이슈와 스펙은 GitHub Issues(`CaesiumY/unicorn-lamp`)에 두고 `gh` CLI 로 다룬다. See `docs/agents/issue-tracker.md`.

### Triage labels

기본 라벨 다섯 개를 이름 그대로 쓴다: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

single-context: 루트의 `GLOSSARY.md` 하나와 `docs/adr/` 를 쓴다. See `docs/agents/domain.md`.
