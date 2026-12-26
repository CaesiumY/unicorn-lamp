export type Command = readonly number[];

const GAP_MS = 20;

// LED 하나를 바꾸는 07 명령은 LED마다 다른 종류로 친다. 합치면 앞의 LED가 빠진다.
const kindOf = (command: Command) => (command[2] === 0x07 ? `7-${command[4]}` : String(command[2]));

/** 연결 하나의 명령 줄. 같은 종류가 밀리면 마지막 것만 남기고, 20ms 이상 띄워 보낸다. */
export class CommandQueue {
  #waiting: Command[] = [];
  #running = false;
  #write: (command: Command) => Promise<void>;

  constructor(write: (command: Command) => Promise<void>) {
    this.#write = write;
  }

  push(command: Command) {
    // 앞자리에 바꿔 끼우면 그 사이에 줄 선 다른 명령보다 먼저 나가므로, 빼고 맨 뒤에 세운다.
    this.#waiting = this.#waiting.filter((waiting) => kindOf(waiting) !== kindOf(command));
    this.#waiting.push(command);
    if (!this.#running) void this.#run();
  }

  clear() {
    this.#waiting = [];
  }

  async #run() {
    this.#running = true;
    for (let command = this.#waiting.shift(); command; command = this.#waiting.shift()) {
      try {
        await this.#write(command);
      } catch (error) {
        console.warn('명령을 보내지 못함', error);
      }
      await new Promise((resolve) => { setTimeout(resolve, GAP_MS); });
    }
    this.#running = false;
  }
}
