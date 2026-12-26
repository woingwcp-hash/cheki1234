import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const repoDir = path.resolve(__dirname, '..');
export const indexHtml = fs.readFileSync(path.join(repoDir, 'index.html'), 'utf8');
export const photocardJs = fs.readFileSync(path.join(repoDir, 'photocard.js'), 'utf8');
export const oshiShowcaseJs = fs.readFileSync(path.join(repoDir, 'oshi-showcase.js'), 'utf8');

export function getChekiScriptPaths() {
  const matches = [...indexHtml.matchAll(/<script\s+src="(\.\/js\/cheki-[^"]+\.js)"\s*><\/script>/gi)];
  return matches.map(m => m[1]);
}

export function loadChekiModuleScripts() {
  return getChekiScriptPaths().map(rel => {
    const cleanRel = rel.replace(/^\.\//, '');
    return {
      rel,
      abs: path.join(repoDir, cleanRel),
      code: fs.readFileSync(path.join(repoDir, cleanRel), 'utf8'),
    };
  });
}

export const combinedChekiSource = loadChekiModuleScripts()
  .map(m => `// === MODULE: ${m.rel} ===\n${m.code}`)
  .join('\n\n');
