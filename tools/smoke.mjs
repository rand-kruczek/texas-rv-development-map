import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { Script } from 'node:vm';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const [index, theme] = await Promise.all(['index.html', 'theme.css'].map(name => readFile(resolve(root, name), 'utf8')));
const base = index;
for (const [name, html] of [['index.html', index]]) {
  const scripts = [...html.matchAll(/<script>\s*([\s\S]*?)<\/script>/g)];
  if (!scripts.length) throw new Error(`${name} has no inline application script`);
  for (const [, script] of scripts) new Script(script, { filename: name });
}
const checks = [
  ['single-file page (no runtime document.write)', !index.includes('document.write') && !index.includes("fetch('./base.html'")],
  ['all four layer controls', ['devTab', 'impactTab', 'soldTab', 'listedTab'].every(id => base.includes(`id="${id}"`))],
  ['comp filter controls', ['fcLocation', 'fcUnits', 'fcAcres', 'fcNoi', 'fcUnitLow', 'fcUnitHigh', 'fcAcreLow', 'fcAcreHigh', 'fcRating', 'fcSort', 'fcDir', 'fcPriced'].every(id => base.includes(`id="${id}"`))],
  ['comp summary, picks and paging', ['compSummary', 'exportPicked', 'data-show-all', 'ratingPill'].every(name => base.includes(name))],
  ['CSV export and share controls', ['exportCsv', 'shareSearch'].every(id => base.includes(`id="${id}"`))],
  ['independent data-layer loading', base.includes('Promise.allSettled')],
  ['distance in marker details', index.includes('miles from searched property')],
  ['responsive theme', theme.includes('@media (max-width: 520px)')],
];
for (const [name, passed] of checks) console.log(`${passed ? 'PASS' : 'FAIL'} ${name}`);
if (checks.some(([, passed]) => !passed)) process.exitCode = 1;
