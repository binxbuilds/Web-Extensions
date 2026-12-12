'use strict';
// Background script. It keeps the right-click menus in step with the detected browsers and the choices in
// Settings, opens pages for the popup, the menus and the keyboard shortcuts, and applies the toolbar icon
// choice (the popup, or a favourite browser that a click opens directly).

const PARENT_ID = 'oic-parent';
const ITEM_PREFIX = 'oic-open-';
const SETTINGS_MENU_ID = 'oic-settings';
const MENU_CONTEXTS = ['page', 'link'];

let queue = Promise.resolve();

async function buildMenus() {
  await browser.menus.removeAll();

  // Right-clicking the toolbar icon always offers Settings.
  browser.menus.create({ id: SETTINGS_MENU_ID, title: 'Settings', contexts: ['action'] });

  const detected = await OIC.listBrowsers();
  if (!detected.ok) {
    console.warn('[Open in Chromium] Browser list unavailable:', detected.error);
    return;
  }
  OIC.writeCachedBrowsers(detected.browsers);

  const installed = detected.browsers.filter((b) => b.installed);
  const settings = await OIC.loadSettings(installed.map((b) => b.id));
  const shown = installed.filter((b) => settings.contextMenu.includes(b.id));
  if (shown.length === 0) return;

  browser.menus.create({ id: PARENT_ID, title: 'Open in other browser', contexts: MENU_CONTEXTS });
  for (const b of shown) {
    browser.menus.create({
      id: ITEM_PREFIX + b.id,
      parentId: PARENT_ID,
      title: b.name,
      contexts: MENU_CONTEXTS,
    });
  }
}

// Rebuilds run one after another so overlapping triggers cannot interleave.
function rebuildMenus() {
  queue = queue
    .then(buildMenus)
    .catch((err) => console.error('[Open in Chromium] Menu rebuild failed:', err));
  return queue;
}

function notify(message) {
  browser.notifications
    .create({ type: 'basic', title: 'Open in Chromium Browser', message })
    .catch((err) => console.error('[Open in Chromium] Notification failed:', err));
}

async function openFromMenu(browserId, url) {
  const known = OIC.KNOWN.find((b) => b.id === browserId);
  const name = known ? known.name : browserId;
  if (!url || !OIC.isOpenableUrl(url)) {
    notify('Only http and https pages can be opened in another browser.');
    return;
  }
  const result = await OIC.openInBrowser(browserId, url);
  if (!result.ok) notify(`Could not open in ${name}: ${result.error}`);
}

browser.menus.onClicked.addListener((info, tab) => {
  const id = String(info.menuItemId);
  if (id === SETTINGS_MENU_ID) {
    browser.runtime.openOptionsPage();
    return;
  }
  if (!id.startsWith(ITEM_PREFIX)) return;
  // On a link, open the link; otherwise open the page.
  const url = info.linkUrl || info.pageUrl || (tab && tab.url);
  openFromMenu(id.slice(ITEM_PREFIX.length), url);
});

// Messages from the popup and the settings page.
//  - "rebuild-menus": the settings page asks for a rebuild after the helper was installed or checked again.
//  - "open-in": the popup asks for a browser to be opened. This replies at once, so the popup can close,
//    and the browser is started afterwards (errors are shown as notifications).
browser.runtime.onMessage.addListener((message) => {
  if (message && message.type === 'rebuild-menus') {
    return rebuildMenus().then(() => ({ ok: true }));
  }
  if (message && message.type === 'open-in') {
    openFromMenu(String(message.browserId), message.url);
    return undefined;
  }
  return undefined;
});

// Toolbar icon. With no favourite browser the icon opens the popup. With a favourite browser the popup is
// switched off, so a click starts the page in that browser (see the action.onClicked listener below), and
// the icon shows that browser's icon.
async function applyToolbarMode() {
  const favourite = await OIC.loadToolbarBrowser();
  if (!favourite) {
    await browser.action.setPopup({ popup: 'popup/popup.html' });
    await browser.action.setTitle({ title: 'Open in Chromium Browser' });
    await browser.action.setIcon({ path: 'icons/icon-32.png' });
    return;
  }

  await browser.action.setPopup({ popup: '' });
  const known = OIC.KNOWN.find((b) => b.id === favourite);
  await browser.action.setTitle({ title: `Open in ${known ? known.name : favourite}` });
  try {
    const dataUrl = await OIC.getIcon(favourite);
    if (dataUrl) await browser.action.setIcon({ imageData: await OIC.iconImageData(dataUrl, [16, 32]) });
  } catch (err) {
    // The click still works with the default icon.
    console.warn('[Open in Chromium] The toolbar icon could not be changed:', err);
  }
}

// Runs only when the popup is switched off (a favourite browser is set).
browser.action.onClicked.addListener(async (tab) => {
  const favourite = await OIC.loadToolbarBrowser();
  if (!favourite) return;
  await openFromMenu(favourite, tab && tab.url);
});

// Any change in Settings (pinned, menu choices or program paths) updates the context menu. A change of
// the toolbar choice updates the toolbar icon.
browser.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes[OIC.SETTINGS_KEY] || changes[OIC.CUSTOM_PATHS_KEY]) rebuildMenus();
  if (changes[OIC.TOOLBAR_KEY]) applyToolbarMode().catch((err) => console.error('[Open in Chromium] Toolbar update failed:', err));
});

// Keyboard shortcuts Ctrl+Shift+1 to 4: open the current page in the first to fourth browser
// shown in the popup. Uses the cached browser list, so the shortcut starts the browser right away.
browser.commands.onCommand.addListener(async (command) => {
  const match = /^quick-open-([1-4])$/.exec(command);
  if (!match) return;
  const slot = Number(match[1]) - 1;

  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  const url = tab && tab.url;
  if (!OIC.isOpenableUrl(url)) {
    notify('Only http and https pages can be opened in another browser.');
    return;
  }

  let browsers = await OIC.readCachedBrowsers();
  if (!browsers) {
    const detected = await OIC.listBrowsers();
    if (!detected.ok) {
      notify(detected.error);
      return;
    }
    browsers = detected.browsers;
    OIC.writeCachedBrowsers(browsers);
  }
  const settings = await OIC.loadSettings(browsers.filter((b) => b.installed).map((b) => b.id));
  const target = OIC.shownBrowsers(browsers, settings)[slot];
  if (!target) {
    notify(`No browser is shown in slot ${slot + 1}. Choose browsers under "Show in popup" in Settings.`);
    return;
  }
  const result = await OIC.openInBrowser(target.id, url);
  if (!result.ok) notify(`Could not open in ${target.name}: ${result.error}`);
});

applyToolbarMode().catch((err) => console.error('[Open in Chromium] Toolbar setup failed:', err));
rebuildMenus();
