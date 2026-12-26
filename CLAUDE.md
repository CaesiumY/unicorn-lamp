# unicorn-lamp

본체나 베이스로 보내는 명령을 더하거나 바꾸기 전에 `docs/device-protocol.md`를 읽는다. 실물에서만 드러나는 규칙이 있다.

## Agent skills

### Issue tracker

이슈와 스펙은 GitHub Issues(`CaesiumY/unicorn-lamp`)에 두고 `gh` CLI 로 다룬다. See `docs/agents/issue-tracker.md`.

### Triage labels

기본 라벨 다섯 개를 이름 그대로 쓴다: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

single-context: 루트의 `GLOSSARY.md` 하나와 `docs/adr/` 를 쓴다. See `docs/agents/domain.md`.
