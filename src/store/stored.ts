/** 휴대폰에 저장된 값을 읽는다. 없거나 깨졌으면 null */
export function readStored(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}
