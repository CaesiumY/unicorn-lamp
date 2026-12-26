/** work가 ms 안에 끝나지 않거나 stop이 울리면 예외를 던진다. work 자체를 멈추지는 못한다. */
export async function within<T>(ms: number, work: Promise<T>, stop?: AbortSignal) {
  let timer = 0;
  const cut = new Promise<never>((_, reject) => {
    timer = window.setTimeout(() => reject(new Error('시간 초과')), ms);
    if (stop?.aborted) reject(stop.reason);
    stop?.addEventListener('abort', () => reject(stop.reason));
  });
  try {
    return await Promise.race([work, cut]);
  } finally {
    clearTimeout(timer);
  }
}
