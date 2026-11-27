import fs from 'node:fs';
import path from 'node:path';

const ROOTS = ['apps', 'packages', 'tests'];
const IGNORE_DIRS = new Set(['node_modules', 'dist', '.next', '.turbo', '__pycache__', '.pytest_cache']);
const EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.mjs', '.py', '.sql']);
const FORBIDDEN = [
  /\/\/\s*TODO\b/i,
  /\/\/\s*FIXME\b/i,
  /#\s*TODO\b/i,
  /Not implemented/i,
  /implement later/i,
  /tương tự cho các trường khác/i,
  /^\s*pass\s*$/m,
];

const hits = [];

function walk(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
    } else if (EXTENSIONS.has(path.extname(entry.name))) {
      const content = fs.readFileSync(full, 'utf8');
      for (const regex of FORBIDDEN) {
        if (regex.test(content)) {
          hits.push({ file: path.relative(process.cwd(), full), pattern: regex.toString() });
        }
      }
    }
  }
}

for (const root of ROOTS) {
  walk(path.resolve(process.cwd(), root));
}

if (hits.length > 0) {
  console.error('ZERO_STUB_CHECK_FAILED:');
  for (const h of hits) {
    console.error(`  - ${h.file} matched ${h.pattern}`);
  }
  process.exit(1);
}

console.log('ZERO_STUB_CHECK_PASSED: 0 stub/TODO/FIXME/pass found.');
