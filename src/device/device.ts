import { CommandQueue, type Command } from './queue.ts';

const SERVICE = 0xa950;
const WRITE = 0xa951;
const NOTIFY = 0xa953;
const HELLO: Command = [0x55, 0xaa, 0x01, 0x01, 0, 0, 0];

export const BODY_NAME = '632-221bedd30f4f8';
export const STAND_NAME = '632-2214e0e594727';

export const canUseBluetooth = () => Boolean(navigator.bluetooth);

export type Link = 'off' | 'connecting' | 'on';

/** 본체나 베이스 한 대의 연결과 명령 줄. */
export class Device {
  link: Link = 'off';
  /** 설정에서 직접 끊었으면 true. 저절로 다시 연결하지 않는다. */
  closedByUser = false;
  #name: string;
  #onChange: () => void;
  #queue: CommandQueue | null = null;
  #gatt: BluetoothRemoteGATTServer | null = null;

  constructor(name: string, onChange: () => void) {
    this.#name = name;
    this.#onChange = onChange;
  }

  /** 고르는 창을 띄워 연결한다. 사용자가 창을 닫으면 false, 연결하지 못하면 예외를 던진다. */
  async choose() {
    this.#setLink('connecting');
    try {
      const device = await navigator.bluetooth.requestDevice({
        filters: [{ name: this.#name }],
        optionalServices: [SERVICE],
      });
      await this.#open(device);
      return true;
    } catch (error) {
      this.#setLink('off');
      if (error instanceof DOMException && error.name === 'NotFoundError') return false;
      throw error;
    }
  }

  /** 사용자가 직접 끊는다. */
  disconnect() {
    this.closedByUser = true;
    this.#gatt?.disconnect();
  }

  /** 연결되어 있지 않으면 버린다. */
  send(command: Command) {
    this.#queue?.push(command);
  }

  /** 아직 보내지 않은 명령을 버린다. */
  dropWaiting() {
    this.#queue?.clear();
  }

  async #open(device: BluetoothDevice) {
    const gatt = device.gatt!;
    device.addEventListener('gattserverdisconnected', this.#lose);
    try {
      const server = await gatt.connect();
      const service = await server.getPrimaryService(SERVICE);
      await (await service.getCharacteristic(NOTIFY)).startNotifications();
      const writer = await service.getCharacteristic(WRITE);
      this.#queue = new CommandQueue((command) => writer.writeValueWithoutResponse(new Uint8Array(command)));
      this.#queue.push(HELLO);
      this.#gatt = gatt;
      this.closedByUser = false;
      this.#setLink('on');
    } catch (error) {
      gatt.disconnect();
      // 서비스를 못 찾은 것도 NotFoundError라서, 고르는 창을 닫은 것과 구별되게 감싼다.
      throw new Error('연결하지 못함', { cause: error });
    }
  }

  #lose = () => {
    this.#queue?.clear();
    this.#queue = null;
    this.#setLink('off');
  };

  #setLink(link: Link) {
    this.link = link;
    this.#onChange();
  }
}
