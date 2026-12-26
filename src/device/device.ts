import { CommandQueue, type Command } from './queue.ts';
import { Replies, REPLY_MS } from './replies.ts';
import { within } from './within.ts';

// 이름의 앞부분과 광고는 본체와 베이스가 같다. 이름의 뒷부분은 기기마다 다르다.
const NAME_PREFIX = '632-';
const ADVERTISED = 0xaf30;
const SERVICE = 0xa950;
const WRITE = 0xa951;
const NOTIFY = 0xa953;
const HELLO: Command = [0x55, 0xaa, 0x01, 0x01, 0, 0, 0];

// 꺼진 기기에 연결하면 30초 넘게 끝나지 않기도 한다.
const CONNECT_MS = 10_000;
// 직접 끊을 때 남은 명령을 마저 보내는 시간.
const LAST_WORDS_MS = 500;
const SIGNAL_MS = 10_000;
// 새로 고른 기기가 인사에 답하기를 기다리는 시간.
const KIND_MS = 1000;
const RETRY_GAPS_MS = [1000, 2000, 4000, 8000, 15_000, 30_000];

export type Gadget = 'body' | 'stand';

/** 인사의 답에 들어 있는 기기 종류. 여기 없는 값이면 어느 쪽인지 모르는 것으로 친다. */
const KINDS = new Map<number, Gadget>([[0x00, 'body'], [0x02, 'stand']]);

/** 본체를 고를 자리에서 베이스를, 또는 그 반대로 골랐을 때 던진다. */
export class WrongGadget extends Error {}

export const canUseBluetooth = () => Boolean(navigator.bluetooth);

/**
 * connecting은 고른 기기에 연결하는 중, retrying은 기억한 기기에 다시 연결하는 중(다음 시도를 기다리는 동안 포함),
 * lost는 연결하지 못했거나 끊긴 뒤 다시 시도하기를 그만둔 것.
 */
export type Link = 'off' | 'connecting' | 'retrying' | 'on' | 'lost';

/** 본체나 베이스 한 대의 연결, 다시 연결, 명령 줄. */
export class Device {
  link: Link = 'off';
  /** 연결한 기기의 블루투스 이름. 기억한 기기를 이것으로 찾는다. */
  name: string;
  #gadget: Gadget;
  #onChange: () => void;
  /** 고르는 창 없이 연결할 수 있는 기기 */
  #device: BluetoothDevice | null = null;
  /** 다른 쪽 기기로 보여서 연결을 끊은 기기 */
  #refused: BluetoothDevice | null = null;
  /** 지금 시도하거나 연결한 자리. 포기하거나 끊으면 null */
  #gatt: BluetoothRemoteGATTServer | null = null;
  #queue: CommandQueue | null = null;
  #replies: Replies | null = null;

  #stop = new AbortController();
  #trying: Promise<boolean> | null = null;
  #waitsForSignal = false;
  #gaps: number[] = [];
  #timer = 0;

  constructor(gadget: Gadget, name: string, onChange: () => void) {
    this.#gadget = gadget;
    this.name = name;
    this.#onChange = onChange;
  }

  /** 고르는 창 없이 reconnect할 수 있으면 true */
  get remembered() {
    return this.#device !== null;
  }

  /** 보낸 명령을 기기가 받지 못했으면 true */
  get failing() {
    return this.#replies?.failing ?? false;
  }

  /** 휴대폰이 허락해 둔 기기를 찾는다. expected면 찾는 동안에도 다시 연결하는 중으로 보인다. */
  async recall(expected: boolean) {
    if (!navigator.bluetooth?.getDevices) return false;
    if (expected) this.#setLink('retrying');
    const devices = await navigator.bluetooth.getDevices().catch(() => []);
    // 찾는 사이에 사용자가 직접 고르기 시작했으면 그쪽에 맡긴다.
    if (this.#device || this.link === 'connecting') return false;
    this.#device = devices.find(({ name }) => name === this.name) ?? null;
    if (!this.#device && expected) this.#setLink('off');
    return this.remembered;
  }

  /**
   * 고르는 창을 띄워 연결한다. 사용자가 창을 닫으면 false, 연결하지 못하면 예외를 던진다.
   * only가 있으면 그 이름만 보여 준다. 없으면 except를 뺀 모두를 보여 주고, 다른 쪽을 고르면 WrongGadget을 던진다.
   */
  async choose({ only, except }: { only?: string; except?: string }) {
    this.#setLink('connecting');
    let device: BluetoothDevice;
    try {
      device = await navigator.bluetooth.requestDevice({
        filters: only ? [{ name: only }] : [{ namePrefix: NAME_PREFIX }, { services: [ADVERTISED] }],
        ...(!only && except && { exclusionFilters: [{ name: except }] }),
        optionalServices: [SERVICE],
      });
    } catch (error) {
      this.#setLink('off');
      if (error instanceof DOMException && error.name === 'NotFoundError') return false;
      throw error;
    }
    await this.#openChosen(device, !only);
    return true;
  }

  /** WrongGadget으로 끊은 기기에, 종류를 확인하지 않고 연결한다. 연결하지 못하면 예외를 던진다. */
  async acceptRefused() {
    if (!this.#refused) return;
    this.#setLink('connecting');
    await this.#openChosen(this.#refused, false);
  }

  /** 연결되어 있지 않은 기기를 잊는다. */
  forget() {
    this.#device = null;
    this.name = '';
    this.#setLink('off');
  }

  async #openChosen(device: BluetoothDevice, checksKind: boolean) {
    this.#stop = new AbortController();
    this.#refused = null;
    try {
      await this.#open(device, this.#stop.signal, checksKind);
    } catch (error) {
      const wrong = error instanceof WrongGadget;
      if (wrong) this.#refused = device;
      this.#setLink(wrong ? 'off' : 'lost');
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

  async #open(device: BluetoothDevice, stop: AbortSignal, checksKind = false) {
    const gatt = device.gatt!;
    this.#gatt = gatt;
    device.addEventListener('gattserverdisconnected', this.#lose);
    try {
      const { writer, notifier } = await within(CONNECT_MS, this.#prepare(gatt), stop);
      if (checksKind) {
        const kind = await askKind(writer, notifier, stop);
        if (kind && kind !== this.#gadget) throw new WrongGadget();
        if (!gatt.connected) throw new Error('확인하는 사이에 끊김');
      }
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
      // 종류를 확인했으면 인사는 이미 했다.
      if (!checksKind) this.#queue.push(HELLO);
      this.#device = device;
      this.name = device.name ?? '';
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

  #lose = ({ target }: Event) => {
    // 시도하는 도중에 끊긴 것은 그 시도가 실패로 다룬다.
    if (!this.#queue) return;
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
    gatt?.disconnect();
  }

  #setLink(link: Link) {
    this.link = link;
    this.#onChange();
  }
}

/** 인사하고 그 답에서 본체인지 베이스인지 읽는다. 답이 없거나 모르는 답이면 null */
async function askKind(writer: BluetoothRemoteGATTCharacteristic, notifier: BluetoothRemoteGATTCharacteristic, stop: AbortSignal) {
  const heard = new AbortController();
  const kind = new Promise<Gadget | null>((resolve) => {
    notifier.addEventListener('characteristicvaluechanged', () => {
      const reply = notifier.value;
      // 55 FF 01 [길이] [배터리로 추정] [종류] ...
      if (!reply || reply.byteLength < 6 || reply.getUint16(0) !== 0x55ff || reply.getUint8(2) !== HELLO[2]) return;
      resolve(KINDS.get(reply.getUint8(5)) ?? null);
    }, { signal: heard.signal });
  });
  writer.writeValueWithoutResponse(new Uint8Array(HELLO)).catch((error) => console.warn('인사를 보내지 못함', error));
  try {
    return await within(KIND_MS, kind, stop);
  } catch (error) {
    if (stop.aborted) throw error;
    return null;
  } finally {
    heard.abort();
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
