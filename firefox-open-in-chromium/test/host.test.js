'use strict';
// Tests the native helper (native-host\src, C#). The tests build it into a temporary folder with the
// C# compiler that comes with Windows, then run it the way Firefox does: one framed request on
// standard input, one framed reply on standard output. No browser is started by these tests, so the
// launch itself is not covered here.
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const srcDir = path.join(__dirname, '..', 'native-host', 'src');
const csc = path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oic-host-test-'));
const exe = path.join(outDir, 'oic-host.exe');
const BROWSER_IDS = ['chrome', 'edge', 'brave', 'vivaldi', 'opera', 'operagx', 'yandex', 'chromium'];

let buildError = null;

function build() {
  if (!fs.existsSync(csc)) {
    buildError = 'csc.exe was not found; the helper tests need the C# compiler that comes with Windows.';
    return;
  }
  const files = fs.readdirSync(srcDir).filter((f) => f.endsWith('.cs')).map((f) => path.join(srcDir, f));
  const result = spawnSync(csc, [
    '/nologo', '/target:winexe', '/optimize+', '/platform:anycpu', `/out:${exe}`,
    '/r:System.Management.dll', '/r:System.Drawing.dll', '/r:System.Web.Extensions.dll', ...files,
  ], { encoding: 'utf8' });
  if (result.status !== 0) buildError = `The helper did not build:\n${result.stdout}${result.stderr}`;
}

// Like talk, but sends the bytes exactly as given (used for framing errors).
function talkRaw(bytes) {
  return new Promise((resolve, reject) => {
    const child = spawn(exe, [], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    const chunks = [];
    child.stdout.on('data', (chunk) => chunks.push(chunk));
    child.on('error', reject);
    child.on('close', (code) => {
      const data = Buffer.concat(chunks);
      if (data.length < 4) return reject(new Error(`no reply, exit code ${code}`));
      const length = data.readUInt32LE(0);
      resolve({ code, reply: JSON.parse(data.subarray(4, 4 + length).toString('utf8')) });
    });
    child.stdin.end(bytes);
  });
}

function frame(body) {
  const bytes = Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body), 'utf8');
  const head = Buffer.alloc(4);
  head.writeUInt32LE(bytes.length, 0);
  return Buffer.concat([head, bytes]);
}

// Runs the helper with one request, the way Firefox does. Resolves { code, reply }.
function talk(request) {
  return new Promise((resolve, reject) => {
    const child = spawn(exe, [], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    const chunks = [];
    child.stdout.on('data', (chunk) => chunks.push(chunk));
    child.on('error', reject);
    child.on('close', (code) => {
      const data = Buffer.concat(chunks);
      if (data.length < 4) return reject(new Error(`no reply, exit code ${code}`));
      const length = data.readUInt32LE(0);
      resolve({ code, reply: JSON.parse(data.subarray(4, 4 + length).toString('utf8')) });
    });
    child.stdin.end(frame(request));
  });
}

describe('native helper (C#)', () => {
  before(build);
  after(() => fs.rmSync(outDir, { recursive: true, force: true }));

  test('builds with the C# compiler that comes with Windows', (t) => {
    if (buildError) t.skip(buildError);
    assert.equal(buildError, null);
    assert.ok(fs.existsSync(exe));
  });

  test('its built-in self-test passes', (t) => {
    if (buildError) t.skip(buildError);
    const result = spawnSync(exe, ['--selftest'], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stdout);
    assert.match(result.stdout, /0 failed/);
  });

  test('ping answers with the host name and version, then the process exits', async (t) => {
    if (buildError) t.skip(buildError);
    const { code, reply } = await talk({ action: 'ping' });
    assert.equal(code, 0);
    assert.deepEqual(reply, { ok: true, host: 'open_in_chromium_host', version: '2.0.0' });
  });

  test('list returns every known browser id, in the add-on display order', async (t) => {
    if (buildError) t.skip(buildError);
    const { reply } = await talk({ action: 'list' });
    assert.equal(reply.ok, true);
    assert.deepEqual(reply.browsers.map((b) => b.id), BROWSER_IDS);
    for (const b of reply.browsers) {
      assert.equal(typeof b.installed, 'boolean');
      assert.equal(JSON.stringify(b).includes('\\'), false, 'paths must not be sent');
    }
  });

  test('malformed JSON gets a clear error reply', async (t) => {
    if (buildError) t.skip(buildError);
    const body = Buffer.from('{nope');
    const head = Buffer.alloc(4);
    head.writeUInt32LE(body.length, 0);
    const { reply } = await talkRaw(Buffer.concat([head, body]));
    assert.deepEqual(reply, { ok: false, error: 'Request is not valid JSON' });
  });

  test('a request larger than 64 KB is refused', async (t) => {
    if (buildError) t.skip(buildError);
    const head = Buffer.alloc(4);
    head.writeUInt32LE(10 * 1024 * 1024, 0);
    const { reply } = await talkRaw(head);
    assert.deepEqual(reply, { ok: false, error: 'Request too large' });
  });

  test('open refuses non-web addresses without starting anything', async (t) => {
    if (buildError) t.skip(buildError);
    const { reply } = await talk({ action: 'open', browser: 'edge', url: 'file:///C:/Windows/win.ini' });
    assert.deepEqual(reply, { ok: false, error: 'Only http:// and https:// addresses can be opened.' });
  });

  test('open refuses an id that is not a known browser', async (t) => {
    if (buildError) t.skip(buildError);
    const { reply } = await talk({ action: 'open', browser: 'C:\\evil.exe', url: 'https://example.com' });
    assert.equal(reply.ok, false);
    assert.match(reply.error, /not installed or not supported/);
  });

  test('icon refuses an id that is not a known browser', async (t) => {
    if (buildError) t.skip(buildError);
    const { reply } = await talk({ action: 'icon', browser: 'firefox' });
    assert.equal(reply.ok, false);
  });

  test('an unknown action and a request that is not an object are refused', async (t) => {
    if (buildError) t.skip(buildError);
    assert.match((await talk({ action: 'shell', cmd: 'calc' })).reply.error, /Unknown action/);
    assert.equal((await talk('open')).reply.ok, false);
  });

  test('a program path set for a browser must be that browser, or it is refused', async (t) => {
    if (buildError) t.skip(buildError);
    const notepad = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'notepad.exe');
    const { reply } = await talk({ action: 'list', customPaths: { edge: notepad } });
    const edge = reply.browsers.find((b) => b.id === 'edge');
    assert.equal(edge.installed, false, 'Notepad must not count as Edge');
    assert.equal(edge.pathError, 'That program is not Microsoft Edge.');
    const chrome = reply.browsers.find((b) => b.id === 'chrome');
    assert.equal(chrome.pathError, null, 'a browser without a set path has no error');
  });

  test('a program on a network share is refused, even when it exists', async (t) => {
    if (buildError) t.skip(buildError);
    const share = '\\\\localhost\\C$\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe';
    const { reply } = await talk({ action: 'list', customPaths: { brave: share } });
    const brave = reply.browsers.find((b) => b.id === 'brave');
    assert.equal(brave.installed, false);
    assert.match(brave.pathError, /on this PC/);
  });

  test('open never starts a program that is not the browser it was set for', async (t) => {
    if (buildError) t.skip(buildError);
    const notepad = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'notepad.exe');
    const { reply } = await talk({ action: 'open', browser: 'edge', url: 'https://example.com', customPaths: { edge: notepad } });
    assert.deepEqual(reply, { ok: false, error: 'That program is not Microsoft Edge.' });
  });

  test('--check lists every browser for a person at a terminal', (t) => {
    if (buildError) t.skip(buildError);
    const result = spawnSync(exe, ['--check'], { encoding: 'utf8' });
    assert.equal(result.status, 0);
    for (const name of ['Google Chrome', 'Microsoft Edge', 'Brave', 'Vivaldi', 'Opera GX', 'Chromium']) {
      assert.ok(result.stdout.includes(name), `missing ${name}`);
    }
  });
});
