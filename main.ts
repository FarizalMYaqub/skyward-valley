// Skyward Valley — hand-in program (Node 22, standard library only).
//
// The grader runs this file with the repository read-only at /bot and an
// empty writable /output. It copies game/ and screenshots/ across and
// writes dossier.json using make.fun's vendored library, which is the
// exact artefact the scorer rebuilds and compares.
//
// Locally, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Fail loudly rather than hand in an empty game if the layout ever breaks.
for (const required of ['game/index.html', 'game/src/main.js', 'vendor/makefun-game.ts']) {
  if (!existsSync(join(repoRoot, required))) {
    throw new Error(`Skyward Valley hand-in: missing ${required}`);
  }
}

mkdirSync(outputDir, { recursive: true });
cpSync(join(repoRoot, 'game'), join(outputDir, 'game'), { recursive: true });
mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
if (existsSync(join(repoRoot, 'screenshots'))) {
  cpSync(join(repoRoot, 'screenshots'), join(outputDir, 'screenshots'), { recursive: true });
}

// Caps mirror the scorer's: text_max_bytes shapes the dossier bytes; the
// rest refuse here what the scorer would refuse there (more than four
// screenshots or one over 256 KiB, more than 993 files under game/ or
// 48 MiB of game files in all, a game path over 1000 bytes).
const dossier = buildDossier(outputDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});
writeFileSync(join(outputDir, 'dossier.json'), dossier);
