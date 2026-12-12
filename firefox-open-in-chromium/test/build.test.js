'use strict';
// Packaging (tools/zip.js, tools/build.js) and the add-on manifest that the build ships.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const { crc32, zipFiles, readZip } = require(path.join(root, 'tools', 'zip.js'));
const { collectFiles, helperFileNames } = require(path.join(root, 'tools', 'build.js'));

const extensionDir = path.join(root, 'extension');
const manifest = JSON.parse(fs.readFileSync(path.join(extensionDir, 'manifest.json'), 'utf8'));

test('crc32 matches the standard check value', () => {
  assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926);
});

test('zipFiles output reads back with the same names and bytes', () => {
  const files = [
    { name: 'manifest.json', data: '{"a":1}' },
    { name: 'icons/icon-48.png', data: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 255, 7]) },
    { name: 'lib/ünï.js', data: 'console.log("hé")' },
    { name: 'empty.txt', data: '' },
  ];
  const back = readZip(zipFiles(files));
  assert.deepEqual([...back.keys()], files.map((f) => f.name));
  for (const f of files) {
    assert.deepEqual(back.get(f.name), Buffer.isBuffer(f.data) ? f.data : Buffer.from(f.data));
  }
});

test('readZip rejects data that is not a zip archive', () => {
  assert.throws(() => readZip(Buffer.from('plain text, not a zip archive, long enough to be scanned')), /Not a zip/);
});

test('collectFiles lists the add-on files and skips dot-files', () => {
  const names = collectFiles(extensionDir).map((f) => f.name);
  for (const expected of ['manifest.json', 'background.js', 'lib/common.js', 'lib/ui.css', 'popup/popup.js', 'options/options.js']) {
    assert.ok(names.includes(expected), `missing ${expected}`);
  }
  assert.ok(names.every((n) => !n.split('/').some((part) => part.startsWith('.'))));
});

test('every file the manifest names exists in the add-on folder', () => {
  const named = [
    ...Object.values(manifest.icons),
    ...Object.values(manifest.action.default_icon),
    manifest.action.default_popup,
    manifest.options_ui.page,
    ...manifest.background.scripts,
  ];
  for (const rel of named) {
    assert.ok(fs.existsSync(path.join(extensionDir, rel)), `manifest names a missing file: ${rel}`);
  }
});

test('the manifest declares the browsing data it sends, the minimum Firefox and four shortcuts', () => {
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
  assert.deepEqual(manifest.browser_specific_settings.gecko.data_collection_permissions, { required: ['browsingActivity'] });
  assert.equal(manifest.browser_specific_settings.gecko.strict_min_version, '142.0');
  // A random ID in braces: unique, and needs no domain or email address.
  assert.match(manifest.browser_specific_settings.gecko.id, /^\{[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\}$/);
  for (let n = 1; n <= 4; n += 1) {
    const command = manifest.commands[`quick-open-${n}`];
    assert.ok(command, `missing quick-open-${n}`);
    assert.equal(command.suggested_key.default, `Ctrl+Shift+${n}`);
    assert.ok(command.description.length > 10);
  }
  assert.ok(manifest.description.length <= 132, 'Firefox limits the manifest description to 132 characters');
});

test('the helper bundle contains its C# source, the installer and the readme', () => {
  const names = helperFileNames();
  for (const name of names) {
    assert.ok(fs.existsSync(path.join(root, 'native-host', name)), `missing native-host/${name}`);
  }
  assert.ok(names.includes('install.ps1'));
  assert.ok(names.includes('HELPER-README.md'));
  assert.ok(names.includes('src/Host.cs') && names.includes('src/Launcher.cs'));
  assert.ok(names.every((n) => !n.endsWith('.js') && !n.endsWith('.exe')), 'the bundle has no Node.js files and no built program');
});
