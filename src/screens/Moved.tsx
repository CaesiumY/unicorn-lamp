import { Button } from '@base-ui/react/button';
import type { SavedLight } from '../light/light.ts';
import { useExport } from './Backup.tsx';

const OLD_HOST = 'unicorn-lamp.vercel.app';
const NEW_ADDRESS = 'https://unicorn-lamp.pages.dev';

export const isOldAddress = () => location.hostname === OLD_HOST;

/**
 * 옛 주소에서 앱을 열 때마다 먼저 보이는 화면.
 * 휴대폰에 저장한 것은 주소마다 따로라서, 저절로 넘기지 않고 내 조명을 옮길 틈을 준다.
 */
export function Moved({ saved, onStay }: { saved: SavedLight[]; onStay: () => void }) {
  const { exported, exportLights } = useExport();
  return (
    <main className="screen">
      <div className="intro">
        <h1>앱 주소가 바뀌었어요</h1>
        {saved.length > 0 ? (
          <ol>
            <li>내 조명을 파일로 내보내세요</li>
            <li>새 주소에서 기기를 연결하세요</li>
            <li>새 주소의 설정에서 파일을 불러오세요</li>
          </ol>
        ) : <p>새 주소에서 기기를 다시 연결해 주세요</p>}
        <p>홈 화면의 앱도 다시 설치해 주세요</p>
      </div>
      {saved.length > 0 && (
        <Button className="fill-button" onClick={exportLights}>
          <span aria-live="polite">{exported ? '저장했어요' : '내 조명 내보내기'}</span>
        </Button>
      )}
      <a className="primary" href={NEW_ADDRESS} target="_blank" rel="noreferrer">새 주소 열기</a>
      <Button className="fill-button" onClick={onStay}>여기서 계속 쓰기</Button>
    </main>
  );
}
