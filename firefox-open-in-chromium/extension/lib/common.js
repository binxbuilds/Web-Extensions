/*
 * Shared by the background script, popup and options page.
 * Classic script (no modules); exposes one global object, OIC.
 */
(function (global) {
  'use strict';

  const NATIVE_HOST = 'open_in_chromium_host';
  const SETTINGS_KEY = 'settings';
  // Program paths the person typed for browsers that the helper does not find: { browserId: path }.
  const CUSTOM_PATHS_KEY = 'customPaths';
  // The browser that a click on the toolbar icon opens directly ('' means the popup opens instead).
  const TOOLBAR_KEY = 'toolbarBrowser';
  // Where the helper's setup program is published.
  const HELPER_URL = 'https://github.com/binXbuilds/Web-Extensions/releases';

  // Display order and look of each browser. Ids must match native-host/src/Browsers.cs.
  const KNOWN = [
    { id: 'chrome',   name: 'Google Chrome',  color: '#1a73e8', letter: 'C' },
    { id: 'edge',     name: 'Microsoft Edge', color: '#0078d7', letter: 'E' },
    { id: 'brave',    name: 'Brave',          color: '#fb542b', letter: 'B' },
    { id: 'vivaldi',  name: 'Vivaldi',        color: '#ef3939', letter: 'V' },
    { id: 'opera',    name: 'Opera',          color: '#ff1b2d', letter: 'O' },
    { id: 'operagx',  name: 'Opera GX',       color: '#2b2b2b', letter: 'G' },
    { id: 'yandex',   name: 'Yandex Browser', color: '#fc3f1d', letter: 'Y' },
    { id: 'chromium', name: 'Chromium',       color: '#4a90d9', letter: 'c' },
  ];
  const KNOWN_IDS = new Set(KNOWN.map((b) => b.id));

  function isOpenableUrl(value) {
    try {
      const url = new URL(value);
      return url.protocol === 'http:' || url.protocol === 'https:';
    } catch (_) {
      return false;
    }
  }

  function describeError(err) {
    const text = (err && err.message) || String(err);
    if (/no such native application/i.test(text)) {
      return 'The native helper is not installed. Run its setup once (see Settings), restart Firefox, then click "Check again".';
    }
    return text;
  }

  function sendNative(message) {
    return browser.runtime.sendNativeMessage(NATIVE_HOST, message);
  }

  // The program paths the person set in Settings, as { browserId: path }.
  async function loadCustomPaths() {
    try {
      const stored = (await browser.storage.local.get(CUSTOM_PATHS_KEY))[CUSTOM_PATHS_KEY];
      return stored && typeof stored === 'object' ? stored : {};
    } catch (_) {
      return {};
    }
  }

  // Saves the program path for a browser ('' removes it). The browser's cached icon and the cached
  // browser list are forgotten, so the new program is read.
  async function saveCustomPath(browserId, value) {
    const paths = await loadCustomPaths();
    const clean = String(value || '').trim();
    if (clean) paths[browserId] = clean;
    else delete paths[browserId];
    await browser.storage.local.set({ [CUSTOM_PATHS_KEY]: paths });
    await browser.storage.local.remove([`icon:${browserId}`, 'cache:browsers']);
    return paths;
  }

  // Returns { ok, browsers } where browsers is every known browser with an `installed` flag, the
  // reason a set program path was refused (pathError, or null), and the path that was set (customPath).
  async function listBrowsers() {
    try {
      const customPaths = await loadCustomPaths();
      const reply = await sendNative({ action: 'list', customPaths });
      if (!reply || !reply.ok) {
        return { ok: false, error: (reply && reply.error) || 'No reply from native helper.', browsers: [] };
      }
      const byId = new Map(reply.browsers.map((b) => [b.id, b]));
      return {
        ok: true,
        browsers: KNOWN.map((b) => {
          const row = byId.get(b.id) || {};
          return {
            ...b,
            installed: row.installed === true,
            pathError: row.pathError || null,
            customPath: customPaths[b.id] || '',
          };
        }),
      };
    } catch (err) {
      return { ok: false, error: describeError(err), browsers: [] };
    }
  }

  async function openInBrowser(browserId, url) {
    try {
      const customPaths = await loadCustomPaths();
      const reply = await sendNative({ action: 'open', browser: browserId, url, customPaths });
      if (reply && reply.ok) return { ok: true };
      return { ok: false, error: (reply && reply.error) || 'No reply from native helper.' };
    } catch (err) {
      return { ok: false, error: describeError(err) };
    }
  }

  // The helper reads the browser's own icon from its program file. Each icon is kept in storage after
  // the first read, so the popup and the settings page do not ask the helper every time.
  // Resolves to a data: URL, or null when no icon is available.
  async function getIcon(browserId) {
    const key = `icon:${browserId}`;
    const cached = (await browser.storage.local.get(key))[key];
    if (cached) return cached;
    try {
      const customPaths = await loadCustomPaths();
      const reply = await sendNative({ action: 'icon', browser: browserId, customPaths });
      if (!reply || !reply.ok || !reply.png) return null;
      const dataUrl = `data:image/png;base64,${reply.png}`;
      await browser.storage.local.set({ [key]: dataUrl });
      return dataUrl;
    } catch (_) {
      return null;
    }
  }

  // The favourite browser for the toolbar icon, or '' for the popup.
  async function loadToolbarBrowser() {
    try {
      const stored = (await browser.storage.local.get(TOOLBAR_KEY))[TOOLBAR_KEY];
      return KNOWN_IDS.has(stored) ? stored : '';
    } catch (_) {
      return '';
    }
  }

  function saveToolbarBrowser(browserId) {
    return browser.storage.local.set({ [TOOLBAR_KEY]: KNOWN_IDS.has(browserId) ? browserId : '' });
  }

  // Turns a data: URL icon into the ImageData objects that toolbar icons need, one per size.
  async function iconImageData(dataUrl, sizes) {
    const bitmap = await createImageBitmap(await (await fetch(dataUrl)).blob());
    const images = {};
    for (const size of sizes) {
      const canvas = new OffscreenCanvas(size, size);
      const context = canvas.getContext('2d');
      context.drawImage(bitmap, 0, 0, size, size);
      images[size] = context.getImageData(0, 0, size, size);
    }
    return images;
  }

  // Before the user changes anything, every installed browser is pinned and listed in the menu.
  function defaultSettings(installedIds) {
    return { pinned: [...installedIds], contextMenu: [...installedIds] };
  }

  async function loadSettings(installedIds) {
    const stored = (await browser.storage.local.get(SETTINGS_KEY))[SETTINGS_KEY];
    if (!stored) return defaultSettings(installedIds);
    const clean = (list) => (Array.isArray(list) ? list.filter((id) => KNOWN_IDS.has(id)) : []);
    return { pinned: clean(stored.pinned), contextMenu: clean(stored.contextMenu) };
  }

  function saveSettings(settings) {
    return browser.storage.local.set({
      [SETTINGS_KEY]: { pinned: settings.pinned, contextMenu: settings.contextMenu },
    });
  }

  // The browsers shown in the popup, in display order: installed and pinned. The keyboard
  // shortcuts Ctrl+Shift+1 to 4 use the same list, so slot 1 is the first tile in the popup.
  function shownBrowsers(browsers, settings) {
    return browsers.filter((b) => b.installed && settings.pinned.includes(b.id));
  }

  // The last browser list, kept so the popup can draw its tiles at once while the helper
  // is asked again in the background.
  const CACHE_KEY = 'cache:browsers';

  async function readCachedBrowsers() {
    try {
      const stored = (await browser.storage.local.get(CACHE_KEY))[CACHE_KEY];
      return Array.isArray(stored) ? stored : null;
    } catch (_) {
      return null;
    }
  }

  function writeCachedBrowsers(browsers) {
    return browser.storage.local.set({ [CACHE_KEY]: browsers.map((b) => ({ id: b.id, name: b.name, color: b.color, letter: b.letter, installed: b.installed })) });
  }

  global.OIC = {
    NATIVE_HOST,
    SETTINGS_KEY,
    KNOWN,
    isOpenableUrl,
    describeError,
    listBrowsers,
    openInBrowser,
    getIcon,
    defaultSettings,
    loadSettings,
    saveSettings,
    shownBrowsers,
    readCachedBrowsers,
    writeCachedBrowsers,
    CUSTOM_PATHS_KEY,
    loadCustomPaths,
    saveCustomPath,
    TOOLBAR_KEY,
    HELPER_URL,
    loadToolbarBrowser,
    saveToolbarBrowser,
    iconImageData,
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
