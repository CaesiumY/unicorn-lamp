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

/** 본체와 베이스의 이름은 모두 이것으로 시작한다. 뒤가 킷마다 다른지는 아직 모른다. */
const NAME_PREFIX = '632-';

export const canUseBluetooth = () => Boolean(navigator.bluetooth);

/** 다시 열었을 때 고르는 창 없이 연결할 수 있는 휴대폰인지. */
export const canRecall = () => Boolean(navigator.bluetooth?.getDevices);

/**
 * connecting은 고른 기기에 연결하는 중, retrying은 기억한 기기에 다시 연결하는 중(다음 시도를 기다리는 동안 포함),
 * lost는 연결하지 못했거나 끊긴 뒤 다시 시도하기를 그만둔 것.
 */
export type Link = 'off' | 'connecting' | 'retrying' | 'on' | 'lost';

/**
 * 같은 기기를 두 Device가 잇달아 쓸 수 있다. 앞의 Device가 정리하면서 뒤의 연결을 끊지 않게, 지금 쓰는 쪽을 기억한다.
 * 손을 놓으면 지운다. 쓰는 쪽이 없는데 늦게 붙은 연결은 누구든 끊어야 다른 앱이 연결할 수 있다.
 */
const owners = new WeakMap<BluetoothRemoteGATTServer, Device>();

/** 바꾸려고 고른 기기가 지금 쓰는 기기일 때 던진다. */
export class SameDevice extends Error {}

type Choice = {
  /** 이 이름만 보여 준다. 없으면 except를 뺀 모든 본체와 베이스를 보여 준다. */
  wanted?: string | null;
  except?: string | null;
  /** 지금 쓰는 기기의 id. 이것을 고르면 SameDevice를 던진다. */
  current?: string | null;
  /** 같은 기기의 앞 연결이 보내는 마지막 명령이 새 명령과 섞이지 않게, 이것을 기다린 뒤에 연결한다. */
  ready: Promise<unknown>;
};

/** 본체나 베이스 한 대의 연결, 다시 연결, 명령 줄. */
export class Device {
  link: Link = 'off';
  #onChange: () => void;
  /** 고르는 창 없이 연결할 수 있는 기기 */
  #device: BluetoothDevice | null = null;
  /** 지금 시도하거나 연결한 자리. 포기하거나 끊으면 null */
  #gatt: BluetoothRemoteGATTServer | null = null;
  #queue: CommandQueue | null = null;
  #replies: Replies | null = null;

  #stop = new AbortController();
  #trying: Promise<boolean> | null = null;
  #waitsForSignal = false;
  #gaps: number[] = [];
  #timer = 0;

  constructor(onChange: () => void) {
    this.#onChange = onChange;
  }

  /** 고르는 창 없이 reconnect할 수 있으면 true */
  get remembered() {
    return this.#device !== null;
  }

  /** 연결했거나 기억한 기기의 이름. 없으면 null */
  get name() {
    return this.#device?.name ?? null;
  }

  /** 기기마다 다른 값. 이름은 다른 킷과 같을 수 있다. 없으면 null */
  get id() {
    return this.#device?.id ?? null;
  }

  /** 보낸 명령을 기기가 받지 못했으면 true */
  get failing() {
    return this.#replies?.failing ?? false;
  }

  /** 휴대폰이 허락해 둔 기기를 id로, 없으면 이름으로 찾는다. expected면 찾는 동안에도 다시 연결하는 중으로 보인다. */
  async recall(name: string, id: string | null, expected: boolean) {
    if (!canRecall()) return false;
    if (expected) this.#setLink('retrying');
    const devices = await navigator.bluetooth.getDevices().catch(() => []);
    // 찾는 사이에 사용자가 직접 고르기 시작했으면 그쪽에 맡긴다.
    if (this.#device || this.link === 'connecting') return false;
    this.#device = devices.find((each) => each.id === id) ?? devices.find((each) => each.name === name) ?? null;
    if (!this.#device && expected) this.#setLink('off');
    return this.remembered;
  }

  /** 고르는 창을 띄워 연결한다. 사용자가 창을 닫으면 false, 연결하지 못하면 예외를 던진다. */
  async choose({ wanted, except, current, ready }: Choice) {
    this.#setLink('connecting');
    const { signal: stop } = this.#stop = new AbortController();
    let device: BluetoothDevice;
    try {
      // exclusionFilters는 아직 타입에 없어서, 변수에 담아 넘긴다.
      const options = {
        filters: [wanted ? { name: wanted } : { namePrefix: NAME_PREFIX }],
        ...(!wanted && except && { exclusionFilters: [{ name: except }] }),
        optionalServices: [SERVICE],
      };
      device = await navigator.bluetooth.requestDevice(options);
    } catch (error) {
      this.#setLink('off');
      if (error instanceof DOMException && error.name === 'NotFoundError') return false;
      throw error;
    }
    try {
      // 빼 달라는 것을 모르는 옛 브라우저에서는 이미 정한 기기를 또 고를 수 있다.
      if (except && device.name === except) throw new Error('이미 정한 기기');
      if (device.id === current) throw new SameDevice();
      // 이번에 연결하지 못해도, 앞서 골랐던 기기에 저절로 다시 연결하지 않게 한다.
      this.#device = null;
      await ready;
      stop.throwIfAborted();
      await this.#open(device, stop);
      return true;
    } catch (error) {
      this.#setLink('lost');
      throw error;
    }
  }

  /**
   * 기억한 기기에 지금 연결해 보고, 됐는지 알려 준다. 바로 안 붙으면 신호를 기다렸다가 한 번 더 시도한다.
   * 이미 시도하는 중이면 그 시도를 함께 기다린다.
   */
  async reconnect() {
    if (this.link === 'on') return true;
    if (!this.#device || this.link === 'connecting') return false;
    this.#waitsForSignal = true;
    return this.#try(this.#device);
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

  #try(device: BluetoothDevice) {
    clearTimeout(this.#timer);
    this.#trying ??= this.#attempt(device).finally(() => {
      this.#trying = null;
      this.#waitsForSignal = false;
    });
    return this.#trying;
  }

  async #attempt(device: BluetoothDevice) {
    const { signal: stop } = this.#stop = new AbortController();
    this.#setLink('retrying');
    try {
      try {
        await this.#open(device, stop);
      } catch (error) {
        if (stop.aborted || !this.#waitsForSignal) throw error;
        await waitForSignal(device, stop);
        await this.#open(device, stop);
      }
      return true;
    } catch (error) {
      console.warn(error);
      if (!stop.aborted) this.#retryLater(device);
      return false;
    }
  }

  /** 남은 간격만큼 기다렸다가 다시 시도한다. 다 썼으면 그만둔다. */
  #retryLater(device: BluetoothDevice) {
    const gap = this.#gaps.shift();
    this.#setLink(gap ? 'retrying' : 'lost');
    if (gap) this.#timer = window.setTimeout(() => void this.#try(device), gap);
  }

  async #open(device: BluetoothDevice, stop: AbortSignal) {
    const gatt = device.gatt!;
    this.#gatt = gatt;
    owners.set(gatt, this);
    device.addEventListener('gattserverdisconnected', this.#lose);
    try {
      const { writer, notifier } = await within(CONNECT_MS, this.#prepare(gatt), stop);
      // 뒤에 시도한 Device가 아직 붙지 않았으면, 먼저 붙은 이쪽이 쓴다.
      owners.set(gatt, this);
      const replies = new Replies(this.#onChange);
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
      this.#device = device;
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
      this.#hangUp(gatt);
      throw new Error('포기한 연결');
    }
    const service = await server.getPrimaryService(SERVICE);
    const notifier = await (await service.getCharacteristic(NOTIFY)).startNotifications();
    return { notifier, writer: await service.getCharacteristic(WRITE) };
  }

  #lose = ({ target }: Event) => {
    // 시도하는 도중에 끊긴 것은 그 시도가 실패로 다룬다. 앞서 골랐던 다른 기기의 소식도 넘긴다.
    if (!this.#queue || target !== this.#device) return;
    this.#release();
    this.#gaps = [...RETRY_GAPS_MS];
    this.#retryLater(target as BluetoothDevice);
  };

  #release() {
    this.#queue?.clear();
    this.#queue = null;
    this.#replies?.clear();
    this.#replies = null;
    const gatt = this.#gatt;
    this.#gatt = null;
    if (gatt) this.#hangUp(gatt);
  }

  /** 다른 Device가 이어서 쓰고 있지 않으면 끊는다. */
  #hangUp(gatt: BluetoothRemoteGATTServer) {
    const owner = owners.get(gatt);
    if (owner && owner !== this) return;
    owners.delete(gatt);
    gatt.disconnect();
  }

  #setLink(link: Link) {
    this.link = link;
    this.#onChange();
  }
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
