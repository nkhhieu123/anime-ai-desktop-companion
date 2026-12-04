import assert from 'node:assert/strict';
import { join } from 'node:path';
import { extractFile, listPackage } from '@electron/asar';

const archive = join(import.meta.dirname, '../release/win-unpacked/resources/app.asar');
const paths = listPackage(archive).map(path => path.replaceAll('\\', '/'));
for (const file of ['/out/main/index.js', '/out/preload/index.cjs', '/out/renderer/avatar.html', '/out/renderer/chat.html']) {
  assert.ok(paths.includes(file), `Missing ${file}`);
}
const main = extractFile(archive, join('out', 'main', 'index.js')).toString('utf8');
for (const marker of ['mock-model:latest', 'smoke: probing renderers', 'use-fake-device-for-media-stream']) {
  assert.ok(!main.includes(marker), `Smoke fixture found in packaged main: ${marker}`);
}
assert.ok(!paths.some(path => /^\/(tests|src|out\/stage\d)(\/|$)/.test(path)));
