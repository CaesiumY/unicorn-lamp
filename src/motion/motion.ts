/** 시작하고 at밀리초가 지나면 할 일. */
export type Step = { at: number; run: () => void };

/**
 * 시간에 따라 명령을 보내는 움직임. 한 번에 하나만 돈다.
 * 걸음은 at이 작은 것부터 준다. 끝없이 도는 움직임이면 제너레이터로 준다.
 */
export class Motion {
  #timer: ReturnType<typeof setTimeout> | null = null;
  #onStop: () => void;

  /** onStop은 움직임이 도중에 멈출 때마다 불린다. 밀려 있는 명령을 여기서 버린다. */
  constructor(onStop: () => void) {
    this.#onStop = onStop;
  }

  /** 돌던 움직임을 멈추고 새로 시작한다. at이 0인 걸음은 바로 한다. */
  play(steps: Iterable<Step>) {
    this.stop();
    const startedAt = performance.now();
    const rest = steps[Symbol.iterator]();
    const advance = (step: IteratorResult<Step>) => {
      this.#timer = null;
      while (!step.done) {
        // 타이머가 늦게 깨어도 늘어지지 않게, 걸음마다 처음부터 지난 시간으로 잰다.
        const wait = startedAt + step.value.at - performance.now();
        if (wait > 0) {
          this.#timer = setTimeout(advance, wait, step);
          return;
        }
        step.value.run();
        step = rest.next();
      }
    };
    advance(rest.next());
  }

  /** 돌던 움직임이 있어서 멈췄으면 true. */
  stop() {
    if (this.#timer === null) return false;
    this.finish();
    this.#onStop();
    return true;
  }

  /** 다음 걸음만 하지 않는다. 밀려 있는 명령은 그대로 나간다. */
  finish() {
    if (this.#timer !== null) clearTimeout(this.#timer);
    this.#timer = null;
  }
}
