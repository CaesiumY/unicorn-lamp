import { Button } from '@base-ui/react/button';
import { useEffect, useState } from 'react';

const SHOWN_MS = 2000;

/** 누르면 text를 복사하고, 됐는지를 버튼 글자로 잠깐 알린다. */
export function CopyButton({ label, text }: { label: string; text: string }) {
  const [result, setResult] = useState<'done' | 'failed' | null>(null);

  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => setResult(null), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [result]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setResult('done');
    } catch (error) {
      console.warn(error);
      setResult('failed');
    }
  }

  return (
    <Button className="fill-button" onClick={copy}>
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        {result === 'done' ? <path d="M4 12.5l5.5 5.5L20 7" /> : (
          <>
            <rect x="9" y="9" width="12" height="12" rx="3" />
            <path d="M5 15H4.5A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5V5" />
          </>
        )}
      </svg>
      <span aria-live="polite">{result === 'done' ? '복사했어요' : result === 'failed' ? '복사하지 못했어요' : label}</span>
    </Button>
  );
}
