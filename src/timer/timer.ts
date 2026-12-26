import { QuietSound } from './quiet-sound.ts';

const FADE_MS = 10_000;
const FADE_STEP_MS = 200;

/** 모두 껐음, 연결된 쪽만 껐음, 끄지 못했음 */
export type OffResult = 'done' | 'bodyOnly' | 'standOnly' | 'failed';

export type TimerState = {
  /** 가는 중, 끄는 중, 끝난 뒤의 결과 */
  phase: 'running' | 'ending' | OffResult;
  /** 끝나는 시각(ms) */
  end: number;
  /** 남은 시간(초) */
  left: number;
  /** 소리를 내지 못하고 있으면 false. 그동안은 휴대폰 화면이 꺼지면 멈출 수 있다. */
  sounding: boolean;
};

type Hooks = {
  onChange: (state: TimerState | null) => void;
  /** 밝기를 원래의 몇 배로 보일지. 1이면 원래 밝기 */
  dim: (level: number) => void;
  /** 불을 끄고, 어디까지 껐는지 알려 준다. */
  turnOff: () => Promise<OffResult>;
};

/** 남은 시간을 늘 끝나는 시각에서 계산하는 타이머. */
export class Timer {
  #hooks: Hooks;
  #state: TimerState | null = null;
  #sound: QuietSound | null = null;
  #wake = 0;

  constructor(hooks: Hooks) {
    this.#hooks = hooks;
  }

  /** 소리를 내야 하므로, 사용자가 누른 자리에서 바로 불러야 한다. */
  start(minutes: number) {
    this.clear();
    this.#sound = new QuietSound();
    this.#set({ phase: 'running', end: Date.now() + minutes * 60_000, left: minutes * 60, sounding: true });
    this.#wake = window.setTimeout(this.#tick, 1000);
  }

  /** 가고 있으면 취소하고, 끝났으면 끝난 화면을 치운다. */
  clear() {
    this.#rest();
    this.#set(null);
    this.#hooks.dim(1);
  }

  /** 지금 불을 끄고 결과를 남긴다. 도중에 다시 부르거나 치우면 앞의 결과는 버린다. */
  async turnOff() {
    if (!this.#state) return;
    clearTimeout(this.#wake);
    const ending: TimerState = { ...this.#state, phase: 'ending', left: 0 };
    this.#set(ending);
    const phase = await this.#hooks.turnOff();
    if (this.#state !== ending) return;
    // 다시 연결하는 동안에도 화면이 꺼져 있을 수 있어서, 결과가 나온 뒤에야 소리를 멈춘다.
    this.#rest();
    this.#set({ ...ending, phase });
  }

  #tick = () => {
    const state = this.#state!;
    const rest = state.end - Date.now();
    if (rest <= 0) {
      void this.turnOff();
      return;
    }
    const left = Math.ceil(rest / 1000);
    const sounding = this.#sound!.keep();
    if (left !== state.left || sounding !== state.sounding) this.#set({ ...state, left, sounding });
    this.#hooks.dim(Math.min(1, rest / FADE_MS));
    this.#wake = window.setTimeout(this.#tick, rest <= FADE_MS ? Math.min(FADE_STEP_MS, rest) : rest % 1000 || 1000);
  };

  #rest() {
    clearTimeout(this.#wake);
    this.#sound?.stop();
    this.#sound = null;
  }

  #set(state: TimerState | null) {
    this.#state = state;
    this.#hooks.onChange(state);
  }
}
