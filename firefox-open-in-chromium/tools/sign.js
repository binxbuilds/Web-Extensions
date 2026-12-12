#!/usr/bin/env node
'use strict';
// Sends each built package to Mozilla to be signed as an unlisted add-on. Release Firefox only
// installs signed add-ons, so this is what makes the .xpi files installable.
//
// Your API keys come from your own addons.mozilla.org account and are read from the environment.
// Never put them in this project:
//   WEB_EXT_API_KEY      the key's issuer (JWT issuer)
//   WEB_EXT_API_SECRET   the key's secret (JWT secret)
//
// Run `npm run build` first. Signed files are written to dist\signed\.
// Mozilla signs each add-on id + version only once, so raise "version" in extension\manifest.json
// after a change, then build and sign again.

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..');
const srcDir = path.join(root, 'dist', 'src');
const signedDir = path.join(root, 'dist', 'signed');
const webExt = path.join(root, 'node_modules', 'web-ext', 'bin', 'web-ext.js');

function main() {
  if (!process.env.WEB_EXT_API_KEY || !process.env.WEB_EXT_API_SECRET) {
    console.error('Set WEB_EXT_API_KEY and WEB_EXT_API_SECRET in this PowerShell window first (see README: Making the packages permanent).');
    return 1;
  }
  if (!fs.existsSync(srcDir)) {
    console.error('Nothing to sign yet. Run npm run build first.');
    return 1;
  }
  if (!fs.existsSync(webExt)) {
    console.error('web-ext is not installed. Run npm install in the project folder first.');
    return 1;
  }

  fs.mkdirSync(signedDir, { recursive: true });
  let failed = 0;
  for (const name of fs.readdirSync(srcDir).sort()) {
    console.log(`Signing ${name} ...`);
    const result = spawnSync(process.execPath, [
      webExt, 'sign',
      '--source-dir', path.join(srcDir, name),
      '--artifacts-dir', signedDir,
      '--channel', 'unlisted',
    ], { stdio: 'inherit', env: process.env });
    if (result.status !== 0) {
      failed += 1;
      console.error(`Could not sign ${name}.`);
    }
  }
  if (failed === 0) console.log(`Signed packages are in ${path.relative(root, signedDir)}`);
  return failed ? 1 : 0;
}

process.exitCode = main();
