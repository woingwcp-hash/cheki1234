import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { repoDir, getChekiScriptPaths } from './_cheki_bundle.mjs';

const testsDir = path.join(repoDir, 'tests');
const syntaxTargets = [
  'photocard.js',
  'oshi-showcase.js',
  'sw.js',
  ...getChekiScriptPaths().map(p => p.replace(/^\.\//, '')),
];

console.log(`Checking syntax for ${syntaxTargets.length} JS files...`);
let syntaxFail = 0;
for (const rel of syntaxTargets) {
  try {
    execFileSync(process.execPath, ['--check', rel], { cwd: repoDir, encoding: 'utf8', stdio: 'pipe' });
  } catch (err) {
    console.error(`SYNTAX_FAIL ${rel}:\n${err.stderr || err.message}`);
    syntaxFail += 1;
  }
}
if (syntaxFail > 0) {
  console.error(`Syntax check failed (${syntaxFail} file(s)).`);
  process.exit(1);
}
console.log(`SYNTAX_OK (${syntaxTargets.length} files)`);

const suites = fs.readdirSync(testsDir)
  .filter(f => /^verify_.*\.mjs$/.test(f))
  .sort();

let pass = 0;
let fail = 0;
for (const name of suites) {
  const full = path.join(testsDir, name);
  try {
    const out = execFileSync(process.execPath, [full], {
      cwd: repoDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const lastLine = out.trim().split('\n').filter(Boolean).pop() || 'OK';
    console.log(`PASS ${name}: ${lastLine}`);
    pass += 1;
  } catch (err) {
    const combined = `${err.stdout || ''}\n${err.stderr || ''}`.trim();
    const tail = combined.split('\n').slice(-20).join('\n');
    console.error(`FAIL ${name}:\n${tail}`);
    fail += 1;
  }
}

console.log(`SUMMARY: PASS=${pass} FAIL=${fail}`);
process.exit(fail === 0 ? 0 : 1);
