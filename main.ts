// APEX RUSH's hand-in program (Node 22, standard library only). It copies
// this repository's game/ and screenshots/ to /output and writes
// /output/dossier.json with the vendored make.fun library, which is the
// summary the judge reads. Run it locally with:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// In the grader's container MAKEFUN_OUTPUT_DIR is unset, so /output is used.

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  buildDossier,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's own caps, so a local run refuses what the grader would refuse.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(outDir, { recursive: true });
cpSync(join(here, 'game'), join(outDir, 'game'), { recursive: true });
mkdirSync(join(outDir, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
}

try {
  const dossier = buildDossier(outDir, caps);
  writeFileSync(join(outDir, 'dossier.json'), dossier);
  console.log(`dossier.json written (${dossier.length} bytes)`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  console.error(listRefusals(outDir, caps).map((line) => `  ${line}`).join('\n'));
  process.exitCode = 1;
}

/**
 * Every refusal buildDossier would make of the output tree, one line each.
 * buildDossier stops at the first it meets; this walks the whole tree so a
 * local run shows them all at once.
 */
function listRefusals(dir: string, caps: DossierCaps): string[] {
  const found: string[] = [];
  const n = (v: number): string => v.toLocaleString('en-US');
  const gameDir = join(dir, 'game');
  const shotsDir = join(dir, 'screenshots');
  const maxGameFiles = caps.game_max_files ?? Infinity;
  const maxGameBytes = caps.game_max_bytes ?? Infinity;
  const maxPathBytes = caps.game_path_max_bytes ?? 1000;

  if (!existsSync(gameDir) || !statSync(gameDir).isDirectory()) {
    found.push('dossier: game/ is missing or not a directory');
  } else {
    let entries = 0;
    let totalBytes = 0;
    let indexOk = false;
    const stack: string[] = [''];
    while (stack.length > 0) {
      const rel = stack.pop()!;
      const abs = rel === '' ? gameDir : join(gameDir, rel);
      let listing;
      try {
        listing = readdirSync(abs, { withFileTypes: true });
      } catch {
        found.push(`dossier: game/${rel === '' ? '' : `${rel}/`} cannot be read`);
        continue;
      }
      for (const entry of listing) {
        const relPath = rel === '' ? entry.name : `${rel}/${entry.name}`;
        if (Buffer.byteLength(relPath) > maxPathBytes) {
          found.push(`dossier cap: game/${relPath} is a path of ${n(Buffer.byteLength(relPath))} bytes (max ${n(maxPathBytes)})`);
        }
        entries += 1;
        const st = lstatSync(join(gameDir, relPath));
        if (st.isDirectory()) stack.push(relPath);
        else if (st.isFile()) {
          totalBytes += st.size;
          if (relPath === 'index.html') {
            indexOk = true;
            if (st.size > 1048576) found.push(`dossier cap: game/index.html is ${n(st.size)} bytes (max 1,048,576)`);
          }
        } else {
          found.push(`dossier: game/${relPath} is a symbolic link or special file (game/ holds plain files only)`);
        }
      }
    }
    if (entries > maxGameFiles) found.push(`dossier cap: game/ has ${n(entries)} files and directories (max ${n(maxGameFiles)})`);
    if (totalBytes > maxGameBytes) found.push(`dossier cap: game/'s files come to ${n(totalBytes)} bytes (max ${n(maxGameBytes)})`);
    if (!indexOk) found.push('dossier: game/index.html is missing');
  }

  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (!existsSync(shotsDir) || !statSync(shotsDir).isDirectory()) {
    found.push('dossier: screenshots/ is missing or not a directory');
  } else {
    const shots = readdirSync(shotsDir, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (shots.length === 0) found.push('dossier: screenshots/ holds no image (the first by name is the cover)');
    if (shots.length > maxShots) found.push(`dossier cap: screenshots/ has ${n(shots.length)} files (max ${n(maxShots)})`);
    for (const name of shots) {
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
        found.push(`dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
      }
      const bytes = statSync(join(shotsDir, name)).size;
      if (bytes > maxShotBytes) found.push(`dossier cap: screenshots/${name} is ${n(bytes)} bytes (max ${n(maxShotBytes)})`);
    }
  }
  return found;
}
