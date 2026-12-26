import { Button } from '@base-ui/react/button';
import { goBack } from './navigation.ts';

export function BackButton() {
  return (
    <Button className="icon" aria-label="뒤로" onClick={goBack}>
      <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M15 5l-7 7 7 7" />
      </svg>
    </Button>
  );
}
