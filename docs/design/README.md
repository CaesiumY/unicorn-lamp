# 확정한 화면

2026-12-26에 확정한 화면 10개의 원본이다. 색, 크기, 문구, 움직임은 여기서 가져온다. 앱에 그대로 쓰는 코드가 아니라 눌러 볼 수 있는 시안이고, 화면끼리 이동하지 않는다. 조명의 움직임은 짐작으로 그렸으니 실물이 우선이다.

확정한 뒤에 바뀐 것은 [decisions.md](../planning/decisions.md)가 우선이다. 특히 앱은 이제 본체와 베이스를 구분하지 않으므로 NewFirst, NewBase, NewSettings의 연결 문구와 NewMake, NewEdit의 켤 곳은 쓰지 않는다. "한 가지 색"은 화면에 "단색"으로 보여 준다.

| 파일 | 화면 |
|---|---|
| NewHome | 첫 화면 |
| NewMake | 조명 만들기 |
| NewEdit | 조명 고치기 |
| NewTimer | 타이머 고르기 |
| NewTimerRun | 타이머가 가는 동안 |
| NewSettings | 설정 |
| NewFirst | 처음 연결할 때 |
| NewLost | 연결이 끊겼을 때 |
| NewBase | 베이스만 끊겼을 때 |
| NewFail | 조명을 못 바꿨을 때 |

보려면 저장소에서 아래를 실행하고 http://127.0.0.1:8634 를 연다. 하나만 보려면 주소 끝에 `?s=NewHome`을 붙인다.

```
python -m http.server 8634 --bind 127.0.0.1 --directory docs/design
```
