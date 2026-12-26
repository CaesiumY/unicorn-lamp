import { Button } from '@base-ui/react/button';
import { useState } from 'react';
import { CopyButton } from './CopyButton.tsx';

const ADDRESS = 'chrome://flags/#enable-web-bluetooth-new-permissions-backend';

/**
 * 고르는 창 없이 연결하지 못하는 휴대폰에서, Chrome 설정을 바꾸는 방법.
 * 웹에서는 이 주소를 열 수 없어서 복사하게 한다. 다른 브라우저에는 이 설정이 없어서 먼저 묻는다.
 */
export function AutoConnect({ hasLights }: { hasLights: boolean }) {
  const [chrome, setChrome] = useState<boolean | null>(null);
  return (
    <>
      <h2 className="group-name" id="auto-name">자동 연결</h2>
      <section className="group auto" aria-labelledby="auto-name">
        <p id="auto-ask">지금 Chrome으로 열었나요?</p>
        <div className="yes-no" role="group" aria-labelledby="auto-ask">
          <Button className="chip" aria-pressed={chrome === true} onClick={() => setChrome(true)}>네</Button>
          <Button className="chip" aria-pressed={chrome === false} onClick={() => setChrome(false)}>아니요</Button>
        </div>
        {chrome === null && <p className="note">한 번 설정하면 저절로 연결돼요</p>}
        {chrome === true && (
          <ol>
            <li>
              이 주소를 복사하세요
              <code>{ADDRESS}</code>
              <CopyButton label="주소 복사" text={ADDRESS} />
            </li>
            <li>Chrome 주소창에 붙여넣어 여세요</li>
            <li>Enabled, Relaunch 순서로 누르세요</li>
            <li>앱을 열고 기기를 다시 연결하세요</li>
          </ol>
        )}
        {chrome === false && (
          <div className="other-browser">
            <p className="note">자동 연결은 Chrome에서만 돼요<br />앱 주소를 복사해 Chrome에서 여세요</p>
            {hasLights && <p className="note">내 조명은 저절로 옮겨지지 않아요<br />아래에서 파일로 내보내 옮기세요</p>}
            <CopyButton label="앱 주소 복사" text={location.origin} />
          </div>
        )}
      </section>
    </>
  );
}
