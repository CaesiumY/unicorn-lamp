/** 시작하고 at밀리초가 지나면 할 일. */
export type Step = { at: number; run: () => void };

/**
 * 시간에 따라 명령을 보내는 움직임. 한 번에 하나만 돈다.
 * 걸음은 at이 작은 것부터 준다. 끝없이 도는 움직임이면 제너레이터로 준다.
 */
export class Motion {
  /** 도는 움직임. 없으면 null */
  #running: AbortController | null = null;
  /** release를 기다리는 움직임의 시작 */
  #held: (() => void) | null = null;
  #onStop: () => void;

  /** onStop은 움직임이 도중에 멈출 때마다 불린다. 밀려 있는 명령을 여기서 버린다. */
  constructor(onStop: () => void) {
    this.#onStop = onStop;
  }

  /** 돌던 움직임을 멈추고 새로 시작한다. at이 0인 걸음은 바로 한다. held면 release를 부를 때 시작한다. */
  play(steps: Iterable<Step>, held = false) {
    const running = this.#start();
    let startedAt = 0;
    const rest = steps[Symbol.iterator]();
    const advance = (step: IteratorResult<Step>) => {
      if (running.signal.aborted) return;
      while (!step.done) {
        // 타이머가 늦게 깨어도 늘어지지 않게, 걸음마다 처음부터 지난 시간으로 잰다.
        const wait = startedAt + step.value.at - performance.now();
        if (wait > 0) {
          setTimeout(advance, wait, step);
          return;
        }
        step.value.run();
        step = rest.next();
      }
      this.#running = null;
    };
    const begin = () => {
      startedAt = performance.now();
      advance(rest.next());
    };
    if (held) this.#held = begin;
    else begin();
  }

  /** 아직 시작하지 않고 release를 기다리는 움직임이 있으면 true */
  get waiting() {
    return this.#held !== null;
  }

  /** 기다리던 움직임을 시작한다. 없었으면 false */
  release() {
    const begin = this.#held;
    this.#held = null;
    begin?.();
    return begin !== null;
  }

  /** 언제 끝날지 모르는 일을 움직임 하나로 친다. 도중에 멈추면 stopped가 울린다. */
  async during<T>(work: (stopped: AbortSignal) => Promise<T>) {
    const running = this.#start();
    const result = await work(running.signal);
    if (this.#running === running) this.#running = null;
    return result;
  }

  /** 돌던 움직임이 있어서 멈췄으면 true. */
  stop() {
    if (!this.#running) return false;
    this.finish();
    this.#onStop();
    return true;
  }

  /** 다음 걸음만 하지 않는다. 밀려 있는 명령은 그대로 나간다. */
  finish() {
    this.#running?.abort();
    this.#running = null;
    this.#held = null;
  }

  #start() {
    this.stop();
    return this.#running = new AbortController();
  }
}
