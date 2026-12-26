const two = (n: number) => String(n).padStart(2, '0');

/** 남은 시간. 예: 29:59, 1:59:59 */
export function timeLeft(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  return `${hours ? `${hours}:` : ''}${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}`;
}

/** 예: 오후 3시 5분 */
export function clockTime(at: number) {
  const date = new Date(at);
  const hours = date.getHours();
  return `${hours < 12 ? '오전' : '오후'} ${hours % 12 || 12}시 ${date.getMinutes()}분`;
}
