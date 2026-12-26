import type { Command } from './queue.ts';

export const REPLY_MS = 3000;

const LIGHT = 0x02;
const FRAME = 0x08;
// 인사(01)와 LED 바꾸기 준비(09, 0A)는 조명을 바꾸지 않으므로 답을 기다리지 않는다.
const CHANGES = new Set([LIGHT, 0x03, 0x04, 0x05, 0x07, FRAME]);

/** 연결 하나에서 보낸 명령과 기기의 답을 종류로 짝짓고, 바꾸지 못한 종류를 기억한다. */
export class Replies {
  #deadlines = new Map<number, number>();
  #failed = new Set<number>();
  #onChange: () => void;

  constructor(onChange: () => void) {
    this.#onChange = onChange;
  }

  get failing() {
    return this.#failed.size > 0;
  }

  /** 명령을 실제로 보낼 때 부른다. 같은 종류를 이미 기다리면 처음 기한을 그대로 둔다. */
  expect([, , kind]: Command) {
    if (!CHANGES.has(kind) || this.#deadlines.has(kind)) return;
    this.#deadlines.set(kind, window.setTimeout(() => this.fail(kind), REPLY_MS));
  }

  /** 기기의 답: 55 AA [종류] [길이] [1이면 받음] */
  read(reply: DataView) {
    if (reply.byteLength < 5 || reply.getUint16(0) !== 0x55aa) return;
    const kind = reply.getUint8(2);
    if (!CHANGES.has(kind)) return;
    if (reply.getUint8(4) !== 1) {
      this.fail(kind);
      return;
    }
    this.#settle(kind);
    // 밝기만 받았다고 못 켠 조명이 켜진 것은 아니다. 전체를 바꾸는 명령만 앞의 실패까지 덮는다.
    if (kind === LIGHT || kind === FRAME) this.#failed.clear();
    else this.#failed.delete(kind);
    this.#onChange();
  }

  fail(kind: number) {
    this.#settle(kind);
    if (!CHANGES.has(kind)) return;
    this.#failed.add(kind);
    this.#onChange();
  }

  clear() {
    this.#deadlines.forEach((timer) => clearTimeout(timer));
    this.#deadlines.clear();
    this.#failed.clear();
  }

  #settle(kind: number) {
    clearTimeout(this.#deadlines.get(kind));
    this.#deadlines.delete(kind);
  }
}
