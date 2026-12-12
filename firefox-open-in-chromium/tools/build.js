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
const { spawnSync } = require('child_process');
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
  return [...sources, 'setup/Setup.cs', 'install.ps1', 'HELPER-README.md'];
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
    if (entry.endsWith('.xpi') || entry.endsWith('.zip') || entry.endsWith('.exe')) {
      fs.rmSync(path.join(distDir, entry), { force: true });
    }
  }
}

// Compiles the helper program, then the one-file setup program with the helper embedded in it.
// Uses the C# compiler that ships with Windows; on a PC without it the build says so and goes on.
function compileWithCsc(csc, args) {
  const result = spawnSync(csc, ['/nologo', ...args], { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`Building failed:\n${result.stdout}${result.stderr}`);
}

function buildSetup(version) {
  const csc = path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
  if (!fs.existsSync(csc)) {
    console.log('Skipped the setup program: the C# compiler (csc.exe) was not found.');
    return;
  }
  const buildDir = path.join(distDir, 'build');
  fs.mkdirSync(buildDir, { recursive: true });
  const helperExe = path.join(buildDir, 'oic-host.exe');
  const helperSources = fs.readdirSync(path.join(hostDir, 'src'))
    .filter((f) => f.endsWith('.cs'))
    .map((f) => path.join(hostDir, 'src', f));
  compileWithCsc(csc, [
    '/target:winexe', '/optimize+', '/platform:anycpu', `/out:${helperExe}`,
    '/r:System.Management.dll', '/r:System.Drawing.dll', '/r:System.Web.Extensions.dll', ...helperSources,
  ]);

  const setupExe = path.join(distDir, `open-in-chromium-helper-setup-${version}.exe`);
  compileWithCsc(csc, [
    '/target:winexe', '/optimize+', '/platform:anycpu', `/out:${setupExe}`,
    '/r:System.Windows.Forms.dll', `/resource:${helperExe},oic-host.exe`,
    path.join(hostDir, 'setup', 'Setup.cs'),
  ]);
  fs.rmSync(buildDir, { recursive: true, force: true });
  console.log(`Wrote ${path.relative(root, setupExe)}`);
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

  // 3) The one-file setup for the helper (double-click to install).
  buildSetup(version);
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
