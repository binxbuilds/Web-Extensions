#!/usr/bin/env node
'use strict';
// Builds the release files into dist/:
//   dist/open-in-chromium-<version>.xpi         the add-on (upload this to addons.mozilla.org)
//   dist/src/open-in-chromium/                  the same files unpacked (used by tools/sign.js)
//   dist/open-in-chromium-helper-<version>.zip  the native helper and its installer (a separate download)
//
// The add-on is not signed here. See PUBLISHING.md and tools/sign.js.
// Run from the project folder:  npm run build

const fs = require('fs');
const path = require('path');
const { zipFiles } = require('./zip');

const root = path.join(__dirname, '..');
const extensionDir = path.join(root, 'extension');
const hostDir = path.join(root, 'native-host');
const distDir = path.join(root, 'dist');
const ADDON_NAME = 'open-in-chromium';

// Files of the native helper that the zip contains: its C# source, the installer and its readme.
// Built files (oic-host.exe, the manifest) are left out; install.ps1 builds them on the PC.
function helperFileNames() {
  const sources = fs.readdirSync(path.join(hostDir, 'src'))
    .filter((f) => f.endsWith('.cs'))
    .sort()
    .map((f) => `src/${f}`);
  return [...sources, 'install.ps1', 'HELPER-README.md'];
}

// Every file under dir, as { name, data } with forward-slash names. Dot-files are skipped.
function collectFiles(dir, prefix = '') {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectFiles(full, `${prefix}${entry.name}/`));
    } else {
      out.push({ name: `${prefix}${entry.name}`, data: fs.readFileSync(full) });
    }
  }
  return out;
}

function writeFiles(dir, files) {
  for (const file of files) {
    const target = path.join(dir, file.name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, file.data);
  }
}

function clearOldOutput() {
  // Keep dist/signed (your signed copies) and anything else you put there.
  fs.rmSync(path.join(distDir, 'src'), { recursive: true, force: true });
  for (const entry of fs.existsSync(distDir) ? fs.readdirSync(distDir) : []) {
    if (entry.endsWith('.xpi') || entry.endsWith('.zip')) fs.rmSync(path.join(distDir, entry), { force: true });
  }
}

function main() {
  const manifest = JSON.parse(fs.readFileSync(path.join(extensionDir, 'manifest.json'), 'utf8'));
  const version = manifest.version;
  fs.mkdirSync(distDir, { recursive: true });
  clearOldOutput();

  // 1) The add-on. Built from the source as it is: nothing is minified or bundled.
  const addonFiles = collectFiles(extensionDir);
  writeFiles(path.join(distDir, 'src', ADDON_NAME), addonFiles);
  const xpi = path.join(distDir, `${ADDON_NAME}-${version}.xpi`);
  fs.writeFileSync(xpi, zipFiles(addonFiles));
  console.log(`Wrote ${path.relative(root, xpi)}`);

  // 2) The native helper, with its installer. Built from native-host\ as it is.
  const helperFiles = helperFileNames().map((name) => {
    const full = path.join(hostDir, name);
    if (!fs.existsSync(full)) throw new Error(`Missing ${name} in native-host\\`);
    return { name, data: fs.readFileSync(full) };
  });
  const helperZip = path.join(distDir, `${ADDON_NAME}-helper-${version}.zip`);
  fs.writeFileSync(helperZip, zipFiles(helperFiles));
  console.log(`Wrote ${path.relative(root, helperZip)}`);
}

if (require.main === module) {
  try {
    main();
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}

module.exports = { collectFiles, helperFileNames };
