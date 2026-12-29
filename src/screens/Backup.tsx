import { Button } from '@base-ui/react/button';
import { useEffect, useRef, useState } from 'react';
import { remote } from '../remote.ts';

function download(name: string, content: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
  link.download = name;
  link.click();
  // 안드로이드 Chrome은 누른 뒤에야 내용을 읽으므로, 바로 치우면 내려받기가 실패할 수 있다.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

/** 내 조명을 파일로 내보내는 함수와, 방금 내보냈는지. "저장했어요"는 잠깐만 보인다. 다시 내보내면 처음부터 센다. */
export function useExport() {
  const [exported, setExported] = useState(0);

  useEffect(() => {
    if (!exported) return;
    const timer = setTimeout(() => setExported(0), 1600);
    return () => clearTimeout(timer);
  }, [exported]);

  function exportLights() {
    download('내 조명.json', remote.backup());
    setExported((count) => count + 1);
  }

  return { exported: exported > 0, exportLights };
}

export function Backup() {
  const picker = useRef<HTMLInputElement>(null);
  const { exported, exportLights } = useExport();
  const [restored, setRestored] = useState('');

  async function restore(input: HTMLInputElement) {
    const file = input.files?.[0];
    // 비워 두어야 같은 파일을 다시 골라도 읽는다.
    input.value = '';
    if (file) setRestored(remote.restore(await file.text()));
  }

  return (
    <>
      <h2 className="group-name" id="backup-name">내 조명 백업</h2>
      <section className="group backup" aria-labelledby="backup-name">
        <Button onClick={exportLights}>
          파일로 내보내기
        </Button>
        <span role="status" className="saved-note">{exported ? '저장했어요' : ''}</span>
        <Button onClick={() => { setRestored(''); picker.current!.click(); }}>파일에서 불러오기</Button>
        <p role="status" className="restored-note">{restored}</p>
        <input ref={picker} type="file" accept=".json,application/json" hidden onChange={(event) => restore(event.target)} />
      </section>
    </>
  );
}
