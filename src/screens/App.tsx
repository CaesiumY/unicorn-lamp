import { useState, useSyncExternalStore } from 'react';
import { canUseBluetooth } from '../device/device.ts';
import { remote } from '../remote.ts';
import { isUnsorted } from '../store/gadgets.ts';
import { Check, First } from './First.tsx';
import { Home, MINE } from './Home.tsx';
import { Make } from './Make.tsx';
import { useScreen } from './navigation.ts';
import { Notice } from './Notice.tsx';
import { Settings } from './Settings.tsx';
import { TimerPick } from './TimerPick.tsx';
import { TimerRun } from './TimerRun.tsx';

export function App() {
  const state = useSyncExternalStore(remote.subscribe, remote.getState);
  const { body, stand, notices, checkLight, unapplied, gadgets, light, on, sweeping, showing, playing, timer, saved, draft } = state;
  const screen = useScreen();
  // 꺼 둔 채로도 만드는 동안에는 켜진다. 타이머가 끄면 만들던 것도 꺼진다.
  const making = on || draft !== null;
  // 다른 화면에 다녀와도 보던 목록이 그대로 있게 여기에 둔다.
  const [list, setList] = useState<string | null>(null);
  if (!canUseBluetooth()) {
    return <Notice title="이 브라우저에서는 쓸 수 없어요" help="안드로이드 휴대폰의 Chrome에서 열어 주세요" />;
  }
  // 끝난 화면은 어느 화면에 있었든 보인다. 밑의 화면은 만들던 조명 같은 것이 남도록 숨기기만 한다.
  const dark = timer && (screen === 'timer' || timer.phase !== 'running');
  return (
    <>
      <div style={{ visibility: dark ? 'hidden' : undefined }}>{beneath()}</div>
      {dark && <TimerRun {...timer} />}
    </>
  );

  function beneath() {
    if (screen === 'settings') return <Settings links={{ body, stand }} known={{ body: gadgets.body.known, stand: gadgets.stand.known }} notices={notices} hasLights={saved.length > 0} />;
    if (screen === 'make') return <Make on={making} onSaved={() => setList(MINE)} />;
    // 휴대폰의 앞으로 가기로 다시 열릴 수 있어서, 고칠 수 있는 조명이 켜져 있는지 한 번 더 본다.
    if (screen === 'edit' && light && light.kind !== '연출' && on) return <Make editing={light} on={making} onSaved={() => setList(MINE)} />;
    if (screen === 'timer') return <TimerPick />;
    if (!gadgets.body.known) {
      const checking = isUnsorted(gadgets) && body === 'on';
      if (checking && checkLight !== 'lighting') return <Check light={checkLight} />;
      // 불이 켜졌는지 알 때까지는 아직 연결하는 중으로 보인다.
      return (
        <First
          gadget="body"
          link={checking ? 'connecting' : body}
          failed={notices.body === 'connectFailed'}
          stand={gadgets.stand.known ? stand : null}
        />
      );
    }
    if (body === 'on' && !gadgets.stand.known && !gadgets.standPostponed) return <First gadget="stand" link={stand} failed={notices.stand === 'connectFailed'} />;
    return (
      <Home
        light={light}
        on={on}
        sweeping={sweeping}
        showing={showing}
        playing={playing}
        timer={timer}
        saved={saved}
        body={body}
        stand={stand}
        notPicked={{ body: notices.body === 'notPicked', stand: notices.stand === 'notPicked' }}
        standWanted={gadgets.stand.known && !gadgets.stand.closed}
        unapplied={unapplied.body || unapplied.stand}
        list={list}
        onList={setList}
      />
    );
  }
}
