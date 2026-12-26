import { Button } from '@base-ui/react/button';
import { useState } from 'react';

const ADDRESS = 'chrome://flags/#enable-web-bluetooth-new-permissions-backend';

/** 고르는 창 없이 연결하지 못하는 휴대폰에서, Chrome 설정을 바꾸는 방법. 웹에서는 이 주소를 열 수 없어서 복사하게 한다. */
export function AutoConnect() {
  const [copied, setCopied] = useState('');

  async function copy() {
    try {
      await navigator.clipboard.writeText(ADDRESS);
      setCopied('복사했어요');
    } catch (error) {
      console.warn(error);
      setCopied('복사하지 못했어요');
    }
  }

  return (
    <>
      <h2 className="group-name" id="auto-name">자동 연결</h2>
      <section className="group auto" aria-labelledby="auto-name">
        <p>Chrome 설정을 한 번 바꾸면 앱을 열 때마다 저절로 연결돼요</p>
        <ol>
          <li>Chrome 주소창에 <code>{ADDRESS}</code> 붙여넣기</li>
          <li>Enabled로 바꾸고 Relaunch 누르기</li>
          <li>앱을 다시 열어 본체와 베이스를 한 번씩 더 연결하기</li>
        </ol>
        <div className="copy">
          <Button className="wide" onClick={copy}>주소 복사</Button>
          <span role="status">{copied}</span>
        </div>
      </section>
    </>
  );
}
