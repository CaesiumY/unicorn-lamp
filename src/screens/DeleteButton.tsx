import { AlertDialog } from '@base-ui/react/alert-dialog';

/** 실수로 한 번 눌러 지워지지 않게, 누르면 한 번 더 물어본다. */
export function DeleteButton({ onDelete }: { onDelete: () => void }) {
  return (
    <AlertDialog.Root>
      <AlertDialog.Trigger className="delete">삭제</AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="backdrop" />
        <AlertDialog.Popup className="ask">
          <AlertDialog.Title>이 조명을 지울까요?</AlertDialog.Title>
          <AlertDialog.Description>지우면 되돌릴 수 없어요</AlertDialog.Description>
          <div>
            <AlertDialog.Close>취소</AlertDialog.Close>
            <AlertDialog.Close className="sure" onClick={onDelete}>삭제</AlertDialog.Close>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
