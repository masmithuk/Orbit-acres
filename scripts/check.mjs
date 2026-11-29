// Runs typecheck, lint, unit, e2e in sequence. Prints only failing output, then CHECK PASS/FAIL.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';

const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';

function hasE2eSpecs() {
  if (!existsSync('e2e')) return false;
  const walk = (dir) =>
    readdirSync(dir, { withFileTypes: true }).some((e) =>
      e.isDirectory() ? walk(`${dir}/${e.name}`) : /\.spec\.[cm]?[jt]s$/.test(e.name),
    );
  return walk('e2e');
}

const SYSTEM_CHROME = '/usr/bin/google-chrome';

async function browserInstalled() {
  try {
    if (existsSync(SYSTEM_CHROME)) return true;
    const { chromium } = await import('@playwright/test');
    return existsSync(chromium.executablePath());
  } catch {
    return false;
  }
}

const steps = [
  { name: 'typecheck', args: ['tsc', '--noEmit'] },
  { name: 'lint', args: ['eslint', '.'] },
  { name: 'unit', args: ['vitest', 'run'] },
];

let failed = false;
const run = (name, args) => {
  const r = spawnSync(npx, args, { encoding: 'utf8' });
  if (r.status !== 0) {
    failed = true;
    console.log(`--- ${name} FAILED ---`);
    console.log(`${r.stdout ?? ''}${r.stderr ?? ''}`.trimEnd());
  }
};

for (const s of steps) run(s.name, s.args);

if (!hasE2eSpecs()) {
  console.log('SKIP e2e: no specs in e2e/');
} else if (!(await browserInstalled())) {
  console.log('SKIP e2e: neither bundled Playwright chromium nor /usr/bin/google-chrome found (run `npx playwright install chromium`)');
} else {
  run('e2e', ['playwright', 'test']);
}

console.log(failed ? 'CHECK FAIL' : 'CHECK PASS');
process.exit(failed ? 1 : 0);
