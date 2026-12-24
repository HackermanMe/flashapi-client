// What tsup and tsc leave to do in dist/.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

cpSync('src/ui/styles.css', 'dist/styles.css');

// A React Server Component must know that these are client components. The bundler drops the directive.
for (const file of ['dist/react.js', 'dist/react.cjs']) {
  writeFileSync(file, `"use client";\n${readFileSync(file, 'utf8')}`);
  const map = JSON.parse(readFileSync(`${file}.map`, 'utf8'));
  writeFileSync(`${file}.map`, JSON.stringify({ ...map, mappings: `;${map.mappings}` })); // one line lower
}

// The package is a module, so its .d.ts describe modules: `require` needs its own copy.
const declarations = readdirSync('dist', { recursive: true }).filter((file) => file.endsWith('.d.ts') && !file.startsWith('cjs'));
for (const file of declarations) {
  mkdirSync(dirname(join('dist/cjs', file)), { recursive: true });
  cpSync(join('dist', file), join('dist/cjs', file));
}
writeFileSync('dist/cjs/package.json', '{ "type": "commonjs" }\n');

// What package.json promises is there.
const missing = JSON.stringify(JSON.parse(readFileSync('package.json', 'utf8')).exports).match(/\.\/dist[^"]+/g)
  .filter((file) => !existsSync(file));
if (missing.length > 0) {
  console.error(`package.json exports files that were not built: ${missing.join(', ')}`);
  process.exit(1);
}
