// Builds the extension into extension/dist (load unpacked from there).
// `node extension/build.mjs --store` also writes extension/tldm-chrome-<version>.zip without the
// dev "key" (the Web Store assigns its own ID). `--zip` zips the dev build, key kept, for loading
// unpacked on another PC with the same extension ID.
import { build } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const here = dirname(fileURLToPath(import.meta.url));
const dist = join(here, 'dist');
const store = process.argv.includes('--store');
const zipDev = process.argv.includes('--zip');

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

await build({
  entryPoints: { background: join(here, 'src/background.ts'), reader: join(here, 'src/reader.ts'), options: join(here, 'src/options.ts') },
  outdir: dist,
  bundle: true,
  format: 'esm',
  target: 'chrome120',
  minify: store,
  sourcemap: store ? false : 'inline',
  legalComments: 'none',
  logLevel: 'warning',
});

const manifest = JSON.parse(readFileSync(join(here, 'manifest.json'), 'utf8'));
if (store) delete manifest.key;
writeFileSync(join(dist, 'manifest.json'), JSON.stringify(manifest, null, 2));
for (const f of ['options.html', 'options.css']) cpSync(join(here, 'src', f), join(dist, f));
for (const d of ['icons', 'fonts']) cpSync(join(here, d), join(dist, d), { recursive: true });

if (store || zipDev) {
  const zip = join(here, `tldm-chrome-${manifest.version}${store ? '' : '-dev'}.zip`);
  rmSync(zip, { force: true });
  execFileSync('zip', ['-qr', zip, ...readdirSync(dist)], { cwd: dist });
  console.log(`wrote ${zip}`);
} else {
  console.log(`built ${dist} (load unpacked)`);
}
