'use strict';
// Runs the real extension scripts (lib/common.js + background.js) inside a Node vm
// with a fake `browser` API, so menu building and click handling are tested as written.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const extDir = path.join(__dirname, '..', 'extension');
const read = (rel) => fs.readFileSync(path.join(extDir, rel), 'utf8');
const sleep = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms));
// Values built inside the vm context use that realm's Array/Object prototypes, which
// deepStrictEqual would reject. Round-tripping through JSON gives plain values.
const plain = (value) => JSON.parse(JSON.stringify(value));
// Only the Settings entry for the toolbar icon is always present; the browser menu is what varies.
const menuIds = (fb) => fb.menus.map((m) => m.id);

const ALL_IDS = ['chrome', 'edge', 'brave', 'vivaldi', 'opera', 'operagx', 'yandex', 'chromium'];

// Host replies as the native helper would send them. `installed` lists ids that exist on the PC.
function hostWith(installed) {
  return (message) => {
    if (message.action === 'list') {
      return { ok: true, browsers: ALL_IDS.map((id) => ({ id, name: id, installed: installed.includes(id) })) };
    }
    if (message.action === 'open') return { ok: true };
    return { ok: false, error: 'unexpected action' };
  };
}

function fakeBrowser({ reply, storage = {} }) {
  const sent = [];
  const menus = [];
  const notes = [];
  const handlers = {};
  const actions = [];
  const opened = [];
  const api = {
    runtime: {
      sendNativeMessage: async (host, message) => {
        sent.push({ host, message });
        if (reply instanceof Error) throw reply;
        return typeof reply === 'function' ? reply(message) : reply;
      },
      onMessage: { addListener: (fn) => { handlers.message = fn; } },
      getURL: (p) => `moz-extension://test/${p}`,
      openOptionsPage: async () => { opened.push('options'); },
    },
    menus: {
      removeAll: async () => { menus.length = 0; },
      create: (props) => { menus.push(props); return props.id; },
      onClicked: { addListener: (fn) => { handlers.clicked = fn; } },
    },
    storage: {
      local: {
        get: async (key) => ({ [key]: storage[key] }),
        set: async (obj) => { Object.assign(storage, obj); },
        remove: async (keys) => { for (const key of [].concat(keys)) delete storage[key]; },
      },
      onChanged: { addListener: (fn) => { handlers.changed = fn; } },
    },
    notifications: { create: async (opts) => { notes.push(opts); } },
    tabs: { query: async () => [{ id: 1, url: 'https://example.com/page' }] },
    commands: { onCommand: { addListener: (fn) => { handlers.command = fn; } } },
    action: {
      onClicked: { addListener: (fn) => { handlers.actionClicked = fn; } },
      setPopup: async (opts) => { actions.push({ call: 'setPopup', opts }); },
      setTitle: async (opts) => { actions.push({ call: 'setTitle', opts }); },
      setIcon: async (opts) => { actions.push({ call: 'setIcon', opts }); },
    },
  };
  return { api, sent, menus, notes, storage, handlers, actions, opened };
}

function loadExtension(api, fakeConsole = console) {
  const ctx = vm.createContext({ browser: api, console: fakeConsole, URL, setTimeout, clearTimeout });
  for (const file of ['lib/common.js', 'background.js']) {
    vm.runInContext(read(file), ctx, { filename: file });
  }
  return ctx;
}

const childIds = (menus) => menus.filter((m) => m.parentId === 'oic-parent').map((m) => m.id);

test('menu shows every installed browser by default', async () => {
  const fb = fakeBrowser({ reply: hostWith(['chrome', 'edge', 'brave']) });
  loadExtension(fb.api);
  await sleep();
  const parent = fb.menus.find((m) => m.id === 'oic-parent');
  assert.equal(parent.title, 'Open in other browser');
  assert.deepEqual(plain(parent.contexts), ['page', 'link']);
  assert.deepEqual(childIds(fb.menus), ['oic-open-chrome', 'oic-open-edge', 'oic-open-brave']);
  assert.equal(fb.menus.find((m) => m.id === 'oic-open-edge').title, 'Microsoft Edge');
});

test('saved context-menu choices are respected and unknown ids are dropped', async () => {
  const fb = fakeBrowser({
    reply: hostWith(['chrome', 'edge', 'brave']),
    storage: { settings: { pinned: ['edge'], contextMenu: ['brave', 'firefox', 'chrome'] } },
  });
  loadExtension(fb.api);
  await sleep();
  assert.deepEqual(childIds(fb.menus), ['oic-open-chrome', 'oic-open-brave']);
});

test('no installed browsers (or none chosen) means no menu at all', async () => {
  const none = fakeBrowser({ reply: hostWith([]) });
  loadExtension(none.api);
  await sleep();
  assert.deepEqual(menuIds(none), ['oic-settings']);

  const unchecked = fakeBrowser({
    reply: hostWith(['chrome']),
    storage: { settings: { pinned: ['chrome'], contextMenu: [] } },
  });
  loadExtension(unchecked.api);
  await sleep();
  assert.deepEqual(menuIds(unchecked), ['oic-settings']);
});

test('missing native helper: no menu, and a readable warning instead of a crash', async () => {
  const warnings = [];
  const fakeConsole = { log() {}, error() {}, warn: (...args) => warnings.push(args.join(' ')) };
  const fb = fakeBrowser({ reply: new Error('No such native application open_in_chromium_host') });
  loadExtension(fb.api, fakeConsole);
  await sleep();
  assert.deepEqual(menuIds(fb), ['oic-settings']);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /native helper is not installed/i);
  assert.match(warnings[0], /restart Firefox/);
});

test('clicking a menu item on a link opens the link URL in that browser', async () => {
  const fb = fakeBrowser({ reply: hostWith(['edge']) });
  loadExtension(fb.api);
  await sleep();
  fb.handlers.clicked({ menuItemId: 'oic-open-edge', linkUrl: 'https://example.com/link', pageUrl: 'https://example.com/' }, { url: 'https://example.com/' });
  await sleep();
  const open = fb.sent.filter((s) => s.message.action === 'open');
  assert.equal(open.length, 1);
  assert.deepEqual(plain(open[0].message), { action: 'open', browser: 'edge', url: 'https://example.com/link', customPaths: {} });
  assert.equal(open[0].host, 'open_in_chromium_host');
});

test('clicking on a page opens the page URL; tab URL is the last fallback', async () => {
  const fb = fakeBrowser({ reply: hostWith(['brave']) });
  loadExtension(fb.api);
  await sleep();
  fb.handlers.clicked({ menuItemId: 'oic-open-brave', pageUrl: 'https://example.org/p' }, null);
  fb.handlers.clicked({ menuItemId: 'oic-open-brave' }, { url: 'https://example.net/tab' });
  await sleep();
  const urls = fb.sent.filter((s) => s.message.action === 'open').map((s) => s.message.url);
  assert.deepEqual(urls, ['https://example.org/p', 'https://example.net/tab']);
});

test('non-web pages are not sent to the helper; the user gets a notice', async () => {
  const fb = fakeBrowser({ reply: hostWith(['chrome']) });
  loadExtension(fb.api);
  await sleep();
  fb.handlers.clicked({ menuItemId: 'oic-open-chrome', linkUrl: 'mailto:someone@example.com' }, null);
  await sleep();
  assert.equal(fb.sent.filter((s) => s.message.action === 'open').length, 0);
  assert.equal(fb.notes.length, 1);
  assert.match(fb.notes[0].message, /http and https/);
});

test('a failed launch shows the helper error in a notification', async () => {
  const fb = fakeBrowser({
    reply: (msg) => (msg.action === 'list'
      ? hostWith(['edge'])(msg)
      : { ok: false, error: 'Browser "edge" is not installed or not supported.' }),
  });
  loadExtension(fb.api);
  await sleep();
  fb.handlers.clicked({ menuItemId: 'oic-open-edge', pageUrl: 'https://example.com/' }, null);
  await sleep();
  assert.equal(fb.notes.length, 1);
  assert.equal(fb.notes[0].message, 'Could not open in Microsoft Edge: Browser "edge" is not installed or not supported.');
});

test('changing settings in storage rebuilds the menu', async () => {
  const fb = fakeBrowser({ reply: hostWith(['chrome', 'edge']) });
  loadExtension(fb.api);
  await sleep();
  assert.deepEqual(childIds(fb.menus), ['oic-open-chrome', 'oic-open-edge']);

  fb.storage.settings = { pinned: ['chrome'], contextMenu: ['chrome'] };
  fb.handlers.changed({ settings: { newValue: fb.storage.settings } }, 'local');
  await sleep();
  assert.deepEqual(childIds(fb.menus), ['oic-open-chrome']);

  fb.handlers.changed({ settings: {} }, 'sync'); // other storage areas are ignored
  await sleep();
  assert.deepEqual(childIds(fb.menus), ['oic-open-chrome']);
});

test('rebuild-menus message is answered after the rebuild finishes', async () => {
  const fb = fakeBrowser({ reply: hostWith(['vivaldi']) });
  loadExtension(fb.api);
  const result = await fb.handlers.message({ type: 'rebuild-menus' });
  assert.deepEqual(plain(result), { ok: true });
  assert.deepEqual(childIds(fb.menus), ['oic-open-vivaldi']);
  assert.equal(fb.handlers.message({ type: 'something-else' }), undefined);
});

test('OIC.loadSettings: defaults, cleaning and persistence', async () => {
  const fb = fakeBrowser({ reply: hostWith([]) });
  const ctx = loadExtension(fb.api);
  const defaults = await ctx.OIC.loadSettings(['edge', 'brave']);
  assert.deepEqual(plain(defaults), { pinned: ['edge', 'brave'], contextMenu: ['edge', 'brave'] });

  fb.storage.settings = { pinned: ['opera', 'nope', 42], contextMenu: 'chrome' };
  const cleaned = await ctx.OIC.loadSettings(['edge']);
  assert.deepEqual(plain(cleaned), { pinned: ['opera'], contextMenu: [] });

  await ctx.OIC.saveSettings({ pinned: ['yandex'], contextMenu: ['yandex', 'chromium'], extra: 1 });
  assert.deepEqual(plain(fb.storage.settings), { pinned: ['yandex'], contextMenu: ['yandex', 'chromium'] });
});

test('OIC.listBrowsers keeps the display order and marks installed ones', async () => {
  const fb = fakeBrowser({ reply: hostWith(['chromium', 'chrome']) });
  const ctx = loadExtension(fb.api);
  const result = await ctx.OIC.listBrowsers();
  assert.equal(result.ok, true);
  assert.deepEqual(plain(result.browsers.map((b) => b.id)), ALL_IDS);
  assert.deepEqual(plain(result.browsers.filter((b) => b.installed).map((b) => b.id)), ['chrome', 'chromium']);
});

test('OIC.isOpenableUrl allows only http and https', () => {
  const fb = fakeBrowser({ reply: hostWith([]) });
  const ctx = loadExtension(fb.api);
  assert.equal(ctx.OIC.isOpenableUrl('https://example.com'), true);
  assert.equal(ctx.OIC.isOpenableUrl('http://localhost:3000/a'), true);
  for (const bad of ['about:blank', 'file:///C:/a', 'moz-extension://x/y', 'chrome://settings', '', undefined]) {
    assert.equal(ctx.OIC.isOpenableUrl(bad), false, String(bad));
  }
});

test('OIC.getIcon asks the helper once, then reads the stored copy', async () => {
  const png = 'iVBORw0KGgo=';
  let asked = 0;
  const host = hostWith(['chrome']);
  const fb = fakeBrowser({
    reply: (message) => {
      if (message.action === 'icon') { asked += 1; return { ok: true, png }; }
      return host(message);
    },
  });
  const ctx = loadExtension(fb.api);
  const first = await ctx.OIC.getIcon('chrome');
  const second = await ctx.OIC.getIcon('chrome');
  assert.equal(first, `data:image/png;base64,${png}`);
  assert.equal(second, first);
  assert.equal(asked, 1);
  assert.equal(fb.storage['icon:chrome'], first);
});

test('OIC.getIcon returns null and stores nothing when the helper has no icon', async () => {
  const fb = fakeBrowser({ reply: () => ({ ok: false, error: 'Browser is not installed.' }) });
  const ctx = loadExtension(fb.api);
  assert.equal(await ctx.OIC.getIcon('edge'), null);
  assert.equal(fb.storage['icon:edge'], undefined);
});

test('OIC.getIcon returns null when the native helper is missing', async () => {
  const fb = fakeBrowser({ reply: new Error('No such native application.') });
  const ctx = loadExtension(fb.api);
  assert.equal(await ctx.OIC.getIcon('brave'), null);
});

test('Ctrl+Shift+2 opens the page in the second browser shown in the popup', async () => {
  const fb = fakeBrowser({
    reply: hostWith(['chrome', 'edge', 'brave']),
    storage: { settings: { pinned: ['brave', 'edge', 'chrome'], contextMenu: [] } },
  });
  const ctx = loadExtension(fb.api);
  await fb.handlers.command('quick-open-2');
  const opens = plain(fb.sent.filter((s) => s.message.action === 'open').map((s) => s.message));
  // The popup order is Chrome, Edge, Brave (display order), so slot 2 is Edge.
  assert.deepEqual(opens, [{ action: 'open', browser: 'edge', url: 'https://example.com/page', customPaths: {} }]);
  assert.equal(ctx.OIC.KNOWN[0].id, 'chrome');
});

test('a shortcut for an empty slot explains how to fill it and opens nothing', async () => {
  const fb = fakeBrowser({
    reply: hostWith(['chrome']),
    storage: { settings: { pinned: ['chrome'], contextMenu: [] } },
  });
  loadExtension(fb.api);
  await fb.handlers.command('quick-open-3');
  assert.equal(fb.sent.filter((s) => s.message.action === 'open').length, 0);
  assert.equal(fb.notes.length, 1);
  assert.match(fb.notes[0].message, /No browser is shown in slot 3/);
});

test('a shortcut on a page that is not http or https does not send anything', async () => {
  const fb = fakeBrowser({
    reply: hostWith(['chrome']),
    storage: { settings: { pinned: ['chrome'], contextMenu: [] } },
  });
  fb.api.tabs.query = async () => [{ id: 2, url: 'about:newtab' }];
  loadExtension(fb.api);
  await fb.handlers.command('quick-open-1');
  assert.equal(fb.sent.filter((s) => s.message.action === 'open').length, 0);
  assert.match(fb.notes[0].message, /Only http and https/);
});

test('OIC.shownBrowsers keeps only installed, pinned browsers in display order', () => {
  const fb = fakeBrowser({ reply: hostWith([]) });
  const ctx = loadExtension(fb.api);
  const browsers = ALL_IDS.map((id) => ({ id, name: id, installed: ['chrome', 'brave', 'yandex'].includes(id) }));
  const shown = ctx.OIC.shownBrowsers(browsers, { pinned: ['yandex', 'brave', 'edge', 'chrome'], contextMenu: [] });
  assert.deepEqual(plain(shown.map((b) => b.id)), ['chrome', 'brave', 'yandex']);
});

test('the popup asks the background page to open a browser, and the request is sent to the helper', async () => {
  const fb = fakeBrowser({ reply: hostWith(['edge']), storage: { settings: { pinned: ['edge'], contextMenu: [] } } });
  loadExtension(fb.api);
  // This is what the popup sends when a tile is clicked; the popup closes right after.
  const reply = fb.handlers.message({ type: 'open-in', browserId: 'edge', url: 'https://example.com/x' });
  assert.equal(reply, undefined, 'the reply is immediate, so the popup can close');
  await sleep(20);
  const opens = plain(fb.sent.filter((s) => s.message.action === 'open').map((s) => s.message));
  assert.deepEqual(opens, [{ action: 'open', browser: 'edge', url: 'https://example.com/x', customPaths: {} }]);
});

test('OIC.listBrowsers sends the program paths the person set, and reports why one was refused', async () => {
  const fb = fakeBrowser({
    reply: (message) => {
      if (message.action === 'list') {
        return {
          ok: true,
          browsers: ALL_IDS.map((id) => ({
            id, name: id, installed: id === 'chrome',
            pathError: id === 'brave' ? 'That program is not Brave.' : null,
          })),
        };
      }
      return { ok: false, error: 'unexpected' };
    },
    storage: { customPaths: { brave: 'C:\\Apps\\brave.exe' } },
  });
  const ctx = loadExtension(fb.api);
  const result = await ctx.OIC.listBrowsers();
  assert.deepEqual(plain(fb.sent[0].message), { action: 'list', customPaths: { brave: 'C:\\Apps\\brave.exe' } });
  const brave = plain(result.browsers.find((b) => b.id === 'brave'));
  assert.equal(brave.installed, false);
  assert.equal(brave.pathError, 'That program is not Brave.');
  assert.equal(brave.customPath, 'C:\\Apps\\brave.exe');
});

test('OIC.saveCustomPath stores the path, forgets the cached icon and list, and removes an empty path', async () => {
  const fb = fakeBrowser({ reply: hostWith([]), storage: { 'icon:brave': 'data:old', 'cache:browsers': [{ id: 'brave' }] } });
  const ctx = loadExtension(fb.api);
  await sleep();
  await ctx.OIC.saveCustomPath('brave', '  C:\\Apps\\brave.exe  ');
  await sleep();
  assert.equal(fb.storage.customPaths.brave, 'C:\\Apps\\brave.exe');
  assert.equal(fb.storage['icon:brave'], undefined);
  assert.equal(fb.storage['cache:browsers'], undefined);
  await ctx.OIC.saveCustomPath('brave', '   ');
  assert.equal('brave' in fb.storage.customPaths, false);
});

test('changing a program path rebuilds the right-click menu', async () => {
  const fb = fakeBrowser({ reply: hostWith(['chrome']), storage: { settings: { pinned: ['chrome'], contextMenu: ['chrome'] } } });
  loadExtension(fb.api);
  await sleep();
  const before = fb.sent.filter((s) => s.message.action === 'list').length;
  fb.handlers.changed({ customPaths: { newValue: { brave: 'C:\\Apps\\brave.exe' } } }, 'local');
  await sleep();
  assert.equal(fb.sent.filter((s) => s.message.action === 'list').length, before + 1);
});

test('with no favourite browser, the toolbar icon opens the popup', async () => {
  const fb = fakeBrowser({ reply: hostWith(['chrome']) });
  loadExtension(fb.api);
  await sleep();
  assert.deepEqual(plain(fb.actions.find((a) => a.call === 'setPopup')), { call: 'setPopup', opts: { popup: 'popup/popup.html' } });
});

test('a favourite browser switches the popup off, and a click on the icon opens the page there', async () => {
  const fb = fakeBrowser({ reply: hostWith(['edge']), storage: { toolbarBrowser: 'edge' } });
  loadExtension(fb.api);
  await sleep();
  assert.deepEqual(plain(fb.actions.find((a) => a.call === 'setPopup')), { call: 'setPopup', opts: { popup: '' } });
  assert.equal(fb.actions.find((a) => a.call === 'setTitle').opts.title, 'Open in Microsoft Edge');
  await fb.handlers.actionClicked({ id: 1, url: 'https://example.com/toolbar' });
  await sleep();
  const opens = plain(fb.sent.filter((s) => s.message.action === 'open').map((s) => s.message));
  assert.deepEqual(opens, [{ action: 'open', browser: 'edge', url: 'https://example.com/toolbar', customPaths: {} }]);
});

test('changing the favourite applies it at once, and an unknown id is not saved', async () => {
  const fb = fakeBrowser({ reply: hostWith(['brave']) });
  const ctx = loadExtension(fb.api);
  await sleep();
  fb.actions.length = 0;
  await ctx.OIC.saveToolbarBrowser('brave');
  fb.handlers.changed({ toolbarBrowser: { newValue: 'brave' } }, 'local');
  await sleep();
  assert.equal(fb.actions.find((a) => a.call === 'setPopup').opts.popup, '');
  await ctx.OIC.saveToolbarBrowser('C:\\evil.exe');
  assert.equal(fb.storage.toolbarBrowser, '');
});

test('the Settings entry on the toolbar icon opens the settings page', async () => {
  const fb = fakeBrowser({ reply: hostWith(['chrome']) });
  loadExtension(fb.api);
  await sleep();
  const entry = fb.menus.find((m) => m.id === 'oic-settings');
  assert.deepEqual(plain(entry.contexts), ['action']);
  fb.handlers.clicked({ menuItemId: 'oic-settings' }, { url: 'https://example.com/' });
  await sleep();
  assert.deepEqual(fb.opened, ['options']);
  assert.equal(fb.sent.filter((s) => s.message.action === 'open').length, 0, 'the Settings entry opens nothing');
});
