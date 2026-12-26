export type Command = readonly number[];

const HELLO = 0x01;
const LIGHT = 0x02;
const FRAME = 0x08;
const EDIT = [0x09, 0x0a];

const GAP_MS = 20;
// LED를 따로 바꾸는 상태를 여는 명령 뒤에는 실물에서 확인한 만큼 쉰다.
const EDIT_GAP_MS = 50;

// LED 하나를 바꾸는 07 명령은 LED마다 다른 종류로 친다. 합치면 앞의 LED가 빠진다.
const kindOf = (command: Command) => (command[2] === 0x07 ? `7-${command[4]}` : String(command[2]));

/** next를 보낼 것이면 기다리던 명령이 쓸모없는지. 전체를 바꾸는 명령은 앞에서 바꾸려던 것을 모두 덮는다. */
function isCovered(waiting: Command, next: Command) {
  if (next[2] === LIGHT) return waiting[2] !== HELLO;
  if (next[2] === FRAME) return ![HELLO, ...EDIT].includes(waiting[2]);
  return kindOf(waiting) === kindOf(next);
}

/** 연결 하나의 명령 줄. 뒤의 명령이 덮을 것은 버리고, 20ms 이상 띄워 보낸다. */
export class CommandQueue {
  #waiting: Command[] = [];
  #running: Promise<void> | null = null;
  #write: (command: Command) => Promise<void>;

  constructor(write: (command: Command) => Promise<void>) {
    this.#write = write;
  }

  push(command: Command) {
    // 앞자리에 바꿔 끼우면 그 사이에 줄 선 다른 명령보다 먼저 나가므로, 빼고 맨 뒤에 세운다.
    this.#waiting = this.#waiting.filter((waiting) => !isCovered(waiting, command));
    this.#waiting.push(command);
    this.#running ??= this.#run();
  }

  /** 줄 선 명령을 모두 보낼 때까지의 약속. 보낼 것이 없으면 null */
  get sending() {
    return this.#running;
  }

  clear() {
    this.#waiting = [];
  }

  async #run() {
    for (let command = this.#waiting.shift(); command; command = this.#waiting.shift()) {
      try {
        await this.#write(command);
      } catch (error) {
        console.warn('명령을 보내지 못함', error);
      }
      await new Promise((resolve) => { setTimeout(resolve, EDIT.includes(command[2]) ? EDIT_GAP_MS : GAP_MS); });
    }
    this.#running = null;
  }
}
