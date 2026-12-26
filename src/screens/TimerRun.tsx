import { Button } from '@base-ui/react/button';
import { useEffect } from 'react';
import { remote } from '../remote.ts';
import type { TimerState } from '../timer/timer.ts';
import { goBack, useScreen } from './navigation.ts';
import { clockTime, timeLeft } from './time.ts';

const FADING = 10;

const ENDED = {
  ending: { title: '불을 끄는 중', help: '' },
  done: { title: '불을 껐어요', help: '' },
  bodyOnly: { title: '본체 불을 껐어요', help: '베이스는 연결되어 있지 않아요' },
  standOnly: { title: '베이스 불을 껐어요', help: '본체는 연결되어 있지 않아요' },
  failed: { title: '불을 끄지 못했어요', help: '전원을 확인하고 다시 눌러 주세요' },
};

/** 타이머가 가는 동안과 끝난 뒤의 어두운 화면. 끝나면 어느 화면에 있었든 그 위를 덮고, 누를 때까지 그대로 있는다. */
export function TimerRun({ phase, left, end, sounding }: TimerState) {
  const screen = useScreen();
  const running = phase === 'running';

  useEffect(() => {
    if (running) return;
    window.addEventListener('popstate', remote.clearTimer);
    return () => window.removeEventListener('popstate', remote.clearTimer);
  }, [running]);

  function changeLight() {
    // 뒤로 가면 popstate가 끝난 화면을 치운다. 먼저 치우면 밑에 있는 고르는 화면이 잠깐 비친다.
    // 고치던 화면은 불이 꺼지면 닫히므로, 기록에서도 뺀다.
    if (screen === 'timer' || screen === 'edit') goBack();
    else remote.clearTimer();
  }

  return (
    <main className="timer-run">
      <div>
        {running ? (
          <>
            <p className="left" role="timer">{timeLeft(left)}</p>
            <p>{left <= FADING ? '서서히 꺼지는 중' : `${clockTime(end)}에 불이 꺼져요`}</p>
            {!sounding && <p role="alert"><span>화면을 켜 두세요</span> <span>화면이 꺼지면 타이머가 멈출 수 있어요</span></p>}
          </>
        ) : (
          <>
            <p className="ended" role="status">{ENDED[phase].title}</p>
            <p>{ENDED[phase].help}</p>
          </>
        )}
      </div>
      <div className="timer-actions">
        <Button onClick={changeLight}>조명 바꾸기</Button>
        {running && <Button onClick={remote.clearTimer}>타이머 취소</Button>}
        {phase === 'failed' && <Button onClick={remote.retryTimerOff}>다시 끄기</Button>}
      </div>
    </main>
  );
}
