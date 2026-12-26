import { Button } from '@base-ui/react/button';
import { useEffect, useState } from 'react';
import { remote } from '../remote.ts';
import { goBack } from './navigation.ts';
import { clockTime } from './time.ts';

const CHOICES = [[15, '15분'], [30, '30분'], [60, '1시간'], [120, '2시간']] as const;
const STEP = 5;
const MAX = 240;

/** 시간을 고르고 시작한다. */
export function TimerPick() {
  const [minutes, setMinutes] = useState(30);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const add = (more: number) => setMinutes((before) => Math.max(STEP, Math.min(MAX, before + more)));
  return (
    <main className="screen">
      <div className="bar">
        <Button className="icon" aria-label="뒤로" onClick={goBack}>
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </Button>
        <p>타이머</p>
      </div>
      <div className="timer-pick">
        <div className="minutes">
          <Button aria-label="5분 줄이기" onClick={() => add(-STEP)}><Sign path="M4 11h14" /></Button>
          <h1 aria-live="polite">{minutes}분</h1>
          <Button aria-label="5분 늘리기" onClick={() => add(STEP)}><Sign path="M11 4v14M4 11h14" /></Button>
        </div>
        <div className="minute-choices">
          {CHOICES.map(([choice, name]) => (
            <Button key={choice} aria-pressed={choice === minutes} onClick={() => setMinutes(choice)}>{name}</Button>
          ))}
        </div>
        <p>{clockTime(now + minutes * 60_000)}에 불이 꺼져요</p>
      </div>
      <Button className="primary" onClick={() => remote.startTimer(minutes)}>시작</Button>
    </main>
  );
}

function Sign({ path }: { path: string }) {
  return (
    <svg aria-hidden="true" width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
      <path d={path} />
    </svg>
  );
}
