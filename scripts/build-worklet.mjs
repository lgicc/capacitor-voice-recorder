import { writeFile } from 'node:fs/promises';

import { build } from 'esbuild';

// A worklet is loaded by an address of its own, which no bundler finds within a package. As text it travels along.
const {
  outputFiles: [{ text }],
} = await build({
  entryPoints: ['src/live/worklet/processor.ts'],
  bundle: true,
  minify: true,
  format: 'iife',
  target: 'es2017',
  write: false,
});

await writeFile('src/live/worklet/code.generated.ts', `export const WORKLET_CODE = ${JSON.stringify(text)};\n`);
