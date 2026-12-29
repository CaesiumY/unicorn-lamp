import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** 빌드한 파일 목록을 src/sw.js에 채워 /sw.js로 내보낸다. */
function serviceWorker(): Plugin {
  return {
    name: 'service-worker',
    apply: 'build',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const source = readFileSync('src/sw.js', 'utf8');
        const hash = createHash('sha256').update(source);
        const files: string[] = [];
        for (const file of Object.values(bundle)) {
          if (/\.woff2?$/.test(file.fileName)) continue;
          files.push(file.fileName === 'index.html' ? '/' : `/${file.fileName}`);
          hash.update(file.type === 'chunk' ? file.code : file.source);
        }
        // 설치 창에서만 쓰는 public/screenshots는 휴대폰에 저장하지 않는다.
        for (const { name } of readdirSync('public', { withFileTypes: true }).filter((entry) => entry.isFile())) {
          files.push(`/${name}`);
          hash.update(readFileSync(`public/${name}`));
        }
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: source
            .replace('__VERSION__', hash.digest('hex').slice(0, 12))
            .replace('__FILES__', JSON.stringify(files)),
        });
      },
    },
  };
}

export default defineConfig({ plugins: [react(), serviceWorker()] });
