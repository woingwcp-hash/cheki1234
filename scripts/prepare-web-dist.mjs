import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

const WEB_FILES = [
  'index.html',
  'privacy.html',
  'manifest.json',
  'sw.js',
  'photocard.js',
  'oshi-showcase.js',
];

const WEB_DIRS = [
  'js',
  'assets',
];

function copyRecursive(src, dest) {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      if (entry === '.DS_Store' || entry === 'tailwind-input.css') continue;
      copyRecursive(path.join(src, entry), path.join(dest, entry));
    }
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

fs.rmSync(DIST_DIR, { recursive: true, force: true });
fs.mkdirSync(DIST_DIR, { recursive: true });

let copiedFiles = 0;
for (const file of WEB_FILES) {
  const src = path.join(ROOT_DIR, file);
  if (!fs.existsSync(src)) {
    throw new Error(`Missing required web file: ${file}`);
  }
  fs.copyFileSync(src, path.join(DIST_DIR, file));
  copiedFiles += 1;
}

for (const dir of WEB_DIRS) {
  const src = path.join(ROOT_DIR, dir);
  if (!fs.existsSync(src)) {
    throw new Error(`Missing required web directory: ${dir}`);
  }
  copyRecursive(src, path.join(DIST_DIR, dir));
  copiedFiles += 1;
}

console.log(`Prepared web bundle in ${DIST_DIR} (${copiedFiles} top-level entries).`);
