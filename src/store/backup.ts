import { readLight, type MadeLight, type SavedLight } from '../light/light.ts';

const VERSION = 1;

const NOT_BACKUP = '백업 파일이 아니에요';

/** 내 조명을 백업 파일의 내용으로 만든다. id는 휴대폰 안에서만 쓰므로 넣지 않는다. */
export const writeBackup = (lights: SavedLight[]) =>
  JSON.stringify({ version: VERSION, lights: lights.map(({ id: _, ...light }) => light) }, null, 2);

/** 두 조명이 똑같은지 견줄 값. */
const contentOf = (light: MadeLight) => JSON.stringify([
  light.name, light.kind,
  ...(light.kind === '한 가지 색' ? [light.color.toUpperCase(), light.effect] : [light.mix]),
  light.speed, light.direction, light.bright, light.target,
]);

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** 백업 파일의 조명 중 없는 것만 뒤에 더한 내 조명. 파일이 잘못됐으면 그 이유 */
export function readBackup(text: string, saved: SavedLight[]): SavedLight[] | string {
  const { version, lights } = Object(parse(text)) as Record<string, unknown>;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < VERSION) return NOT_BACKUP;
  if (version > VERSION) return '앱보다 새 버전의 파일이에요';
  if (!Array.isArray(lights)) return NOT_BACKUP;
  const known = new Set(saved.map(contentOf));
  const merged = [...saved];
  for (const value of lights) {
    const light = readLight(value);
    if (!light || light.kind === '연출') return '읽을 수 없는 조명이 있어요';
    const content = contentOf(light);
    if (known.has(content)) continue;
    known.add(content);
    // 파일의 id는 있던 것과 겹칠 수 있어 새로 붙인다.
    merged.push({ ...light, id: crypto.randomUUID() });
  }
  return merged;
}
