import { CommandQueue, type Command } from './queue.ts';
import { Replies, REPLY_MS } from './replies.ts';
import { within } from './within.ts';

const SERVICE = 0xa950;
const WRITE = 0xa951;
const NOTIFY = 0xa953;
const HELLO: Command = [0x55, 0xaa, 0x01, 0x01, 0, 0, 0];

// 꺼진 기기에 연결하면 30초 넘게 끝나지 않기도 한다.
const CONNECT_MS = 10_000;
// 직접 끊을 때 남은 명령을 마저 보내는 시간.
const LAST_WORDS_MS = 500;
const SIGNAL_MS = 10_000;
const RETRY_GAPS_MS = [1000, 2000, 4000, 8000, 15_000, 30_000];

/** 기기의 이름은 모두 이것으로 시작한다. */
const NAME_PREFIX = '632-';

export const canUseBluetooth = () => Boolean(navigator.bluetooth);

/** 다시 열었을 때 고르는 창 없이 연결할 수 있는 휴대폰인지. */
export const canRecall = () => Boolean(navigator.bluetooth?.getDevices);

/**
 * connecting은 고른 기기에 연결하는 중, retrying은 기억한 기기에 다시 연결하는 중(다음 시도를 기다리는 동안 포함),
 * lost는 연결하지 못했거나 끊긴 뒤 다시 시도하기를 그만둔 것.
 */
export type Link = 'off' | 'connecting' | 'retrying' | 'on' | 'lost';

/** 고르는 창을 띄운다. 사용자가 창을 닫으면 null. 누른 자리에서 바로 불러야 한다. */
export async function pickBluetooth() {
  try {
    return await navigator.bluetooth.requestDevice({ filters: [{ namePrefix: NAME_PREFIX }], optionalServices: [SERVICE] });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotFoundError') return null;
    throw error;
  }
}

/** 휴대폰이 허락해 둔 기기들 */
export const allowedBluetooth = async () => (canRecall() ? navigator.bluetooth.getDevices().catch(() => []) : []);

/** 실물 기기 하나의 연결, 다시 연결, 명령 줄. 한 기기에 두 개를 만들면 서로 연결을 끊으므로, deviceFor로만 얻는다. */
export class Device {
  link: Link = 'off';
  readonly bluetooth: BluetoothDevice;
  #onChange: (device: Device) => void;
  /** 지금 시도하거나 연결한 자리. 포기하거나 끊으면 null */
  #gatt: BluetoothRemoteGATTServer | null = null;
  #queue: CommandQueue | null = null;
  #replies: Replies | null = null;

  #stop = new AbortController();
  #trying: Promise<boolean> | null = null;
  #waitsForSignal = false;
  #gaps: number[] = [];
  #timer = 0;

  constructor(bluetooth: BluetoothDevice, onChange: (device: Device) => void) {
    this.bluetooth = bluetooth;
    this.#onChange = onChange;
    bluetooth.addEventListener('gattserverdisconnected', this.#lose);
  }

  /** 보낸 명령을 기기가 받지 못했으면 true */
  get failing() {
    return this.#replies?.failing ?? false;
  }

  /** 사용자가 방금 고른 기기에 연결하고, 됐는지 알려 준다. 안 되면 바로 그만둔다. */
  async open() {
    if (this.link === 'on' || this.link === 'retrying') return this.reconnect();
    if (this.link === 'connecting') return false;
    const { signal: stop } = this.#stop = new AbortController();
    this.#setLink('connecting');
    try {
      await this.#connect(stop);
      return true;
    } catch (error) {
      console.warn(error);
      if (!stop.aborted) this.#setLink('lost');
      return false;
    }
  }

  /**
   * 지금 연결해 보고, 됐는지 알려 준다. 바로 안 붙으면 신호를 기다렸다가 한 번 더 시도한다.
   * 이미 시도하는 중이면 그 시도를 함께 기다린다.
   */
  async reconnect() {
    if (this.link === 'on') return true;
    if (this.link === 'connecting') return false;
    this.#waitsForSignal = true;
    return this.#try();
  }

  /** 줄 선 명령을 잠깐만 마저 보낸 뒤 끊고, 하던 시도와 남은 시도도 그만둔다. */
  async disconnect() {
    const sending = this.#queue?.sending;
    if (sending) await within(LAST_WORDS_MS, sending).catch(() => {});
    clearTimeout(this.#timer);
    this.#gaps = [];
    this.#stop.abort();
    this.#release();
    this.#setLink('off');
  }

  /** 연결되어 있지 않으면 버린다. */
  send(command: Command) {
    this.#queue?.push(command);
  }

  /** 명령들을 보내고, 기기가 마지막 명령을 받았는지 알려 준다. */
  async ask(commands: Command[]) {
    if (!this.#replies) return false;
    const received = this.#replies.next(commands.at(-1)![2]);
    commands.forEach((command) => this.send(command));
    return received;
  }

  /** 아직 보내지 않은 명령을 버린다. */
  dropWaiting() {
    this.#queue?.clear();
  }

  #try() {
    clearTimeout(this.#timer);
    this.#trying ??= this.#attempt().finally(() => {
      this.#trying = null;
      this.#waitsForSignal = false;
    });
    return this.#trying;
  }

  async #attempt() {
    const { signal: stop } = this.#stop = new AbortController();
    this.#setLink('retrying');
    try {
      try {
        await this.#connect(stop);
      } catch (error) {
        if (stop.aborted || !this.#waitsForSignal) throw error;
        await waitForSignal(this.bluetooth, stop);
        await this.#connect(stop);
      }
      return true;
    } catch (error) {
      console.warn(error);
      if (!stop.aborted) this.#retryLater();
      return false;
    }
  }

  /** 남은 간격만큼 기다렸다가 다시 시도한다. 다 썼으면 그만둔다. */
  #retryLater() {
    const gap = this.#gaps.shift();
    this.#setLink(gap ? 'retrying' : 'lost');
    if (gap) this.#timer = window.setTimeout(() => void this.#try(), gap);
  }

  async #connect(stop: AbortSignal) {
    const gatt = this.bluetooth.gatt!;
    this.#gatt = gatt;
    try {
      const { writer, notifier } = await within(CONNECT_MS, this.#prepare(gatt), stop);
      const replies = new Replies(() => this.#onChange(this));
      notifier.addEventListener('characteristicvaluechanged', () => {
        if (this.#replies === replies && notifier.value) replies.read(notifier.value);
      });
      this.#replies = replies;
      this.#queue = new CommandQueue(async (command) => {
        replies.expect(command);
        try {
          // 끝나지 않는 보내기 하나가 뒤의 명령을 모두 막지 않게 한다.
          await within(REPLY_MS, writer.writeValueWithoutResponse(new Uint8Array(command)));
        } catch (error) {
          if (this.#replies === replies) replies.fail(command[2]);
          throw error;
        }
      });
      this.#queue.push(HELLO);
      this.#gaps = [];
      this.#setLink('on');
    } catch (error) {
      this.#release();
      throw error;
    }
  }

  async #prepare(gatt: BluetoothRemoteGATTServer) {
    const server = await gatt.connect();
    if (this.#gatt !== gatt) {
      // 포기한 뒤에 늦게 붙었다. 두면 앱도 다른 앱도 못 쓰는 연결로 남는다.
      gatt.disconnect();
      throw new Error('포기한 연결');
    }
    const service = await server.getPrimaryService(SERVICE);
    const notifier = await (await service.getCharacteristic(NOTIFY)).startNotifications();
    return { notifier, writer: await service.getCharacteristic(WRITE) };
  }

  #lose = () => {
    // 시도하는 도중에 끊긴 것은 그 시도가 실패로 다룬다.
    if (!this.#queue) return;
    this.#release();
    this.#gaps = [...RETRY_GAPS_MS];
    this.#retryLater();
  };

  #release() {
    this.#queue?.clear();
    this.#queue = null;
    this.#replies?.clear();
    this.#replies = null;
    const gatt = this.#gatt;
    this.#gatt = null;
    gatt?.disconnect();
  }

  #setLink(link: Link) {
    this.link = link;
    this.#onChange(this);
  }
}

const made = new Map<string, Device>();

/** 그 실물 기기의 Device. 처음이면 만들고, 다음부터는 같은 것을 준다. */
export function deviceFor(bluetooth: BluetoothDevice, onChange: (device: Device) => void) {
  const device = made.get(bluetooth.id) ?? new Device(bluetooth, onChange);
  made.set(bluetooth.id, device);
  return device;
}

async function waitForSignal(device: BluetoothDevice, stop: AbortSignal) {
  if (!device.watchAdvertisements) throw new Error('기기 신호를 볼 수 없는 휴대폰');
  const watch = new AbortController();
  const { signal } = watch;
  const seen = new Promise((resolve) => {
    device.addEventListener('advertisementreceived', resolve, { once: true, signal });
  });
  try {
    await within(SIGNAL_MS, Promise.all([device.watchAdvertisements({ signal }), seen]), stop);
  } finally {
    watch.abort();
  }
}
