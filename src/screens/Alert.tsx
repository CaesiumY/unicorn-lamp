import { Button } from '@base-ui/react/button';

/** 화면 위쪽에 문제와 할 일을 한 줄로 알린다. */
export function Alert({ text, action, onAct }: { text: string; action: string; onAct: () => void }) {
  return (
    <div className="alert" role="alert">
      <span>{text}</span>
      <Button onClick={onAct}>{action}</Button>
    </div>
  );
}
