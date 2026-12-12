'use strict';
// Toolbar popup: one slot per installed, pinned browser, in one row. A click asks the background page
// to open the active tab's page in that browser. Under the first four slots is the keyboard shortcut
// Firefox has for that slot, so the label follows whatever keys the person set in about:addons.
//
// Jitter: the popup has a fixed width, and every slot keeps its label row even when the label is
// empty, so the size does not change while the data loads. The last known list is shown at once,
// and the fresh list replaces it.

const grid = document.getElementById('grid');
const statusEl = document.getElementById('status');
const pageEl = document.getElementById('page');
const hostEl = document.getElementById('host');

const SHORTCUT_SLOTS = 4;
const NO_SHORTCUT = 'No shortcut';
const iconRequests = new Map();
let pageUrl = '';

function setStatus(text, isError = false) {
  statusEl.textContent = text;
  statusEl.classList.toggle('error', isError);
}

document.getElementById('settings').addEventListener('click', () => {
  browser.runtime.openOptionsPage();
  window.close();
});

function renderPage(url) {
  if (OIC.isOpenableUrl(url)) {
    hostEl.textContent = new URL(url).hostname;
  } else {
    hostEl.textContent = url ? 'Not a web page' : 'No page';
  }
  pageEl.textContent = url || '';
  pageEl.title = url || '';
}

// One request per browser icon, even when the popup paints twice.
function iconFor(browserId) {
  if (!iconRequests.has(browserId)) iconRequests.set(browserId, OIC.getIcon(browserId));
  return iconRequests.get(browserId);
}

function applyIcon(badge, dataUrl) {
  const img = document.createElement('img');
  img.src = dataUrl;
  img.alt = '';
  badge.classList.add('has-icon');
  badge.style.background = '';
  badge.replaceChildren(img);
}

// The shortcut Firefox currently has for each quick-open command, for example
// "quick-open-1" -> "Ctrl+Shift+1". A command without a key maps to an empty string.
async function shortcutLabels() {
  const labels = {};
  try {
    const commands = await browser.commands.getAll();
    for (const command of commands) labels[command.name] = command.shortcut || '';
  } catch (_) {
    // Shortcuts unavailable: the labels stay empty.
  }
  return labels;
}

function makeSlot(b, index, openable, labels) {
  const slot = document.createElement('div');
  slot.className = 'slot';

  const tile = document.createElement('button');
  tile.type = 'button';
  tile.className = 'tile';
  tile.disabled = !openable;
  tile.title = `Open in ${b.name}`;
  tile.setAttribute('aria-label', `Open in ${b.name}`);

  // The letter badge stays until the browser's own icon has been read.
  const badge = document.createElement('span');
  badge.className = 'badge';
  badge.style.background = b.color;
  badge.textContent = b.letter;
  tile.append(badge);
  tile.addEventListener('click', () => openWith(b));
  iconFor(b.id).then((dataUrl) => {
    if (dataUrl) applyIcon(badge, dataUrl);
  });
  slot.append(tile);

  const hotkey = document.createElement('span');
  hotkey.className = 'hotkey';
  if (index < SHORTCUT_SLOTS) {
    const keys = labels[`quick-open-${index + 1}`];
    hotkey.textContent = keys || NO_SHORTCUT;
    hotkey.classList.toggle('none', !keys);
    hotkey.title = keys ? `${keys} opens ${b.name}` : `No shortcut set for ${b.name}. Set one in about:addons.`;
  }
  slot.append(hotkey);
  return slot;
}

// The background page does the opening and shows any error as a notification. The popup closes
// first: while it is open, Firefox takes the focus back from the browser that was just brought
// to the front.
async function openWith(b) {
  try {
    await browser.runtime.sendMessage({ type: 'open-in', browserId: b.id, url: pageUrl });
  } catch (_) {
    setStatus(`Could not open in ${b.name}. Try again.`, true);
    return;
  }
  window.close();
}

async function paint(browsers, openable, labels) {
  const installedIds = browsers.filter((b) => b.installed).map((b) => b.id);
  const settings = await OIC.loadSettings(installedIds);
  const shown = OIC.shownBrowsers(browsers, settings);

  grid.replaceChildren(...shown.map((b, i) => makeSlot(b, i, openable, labels)));
  if (shown.length === 0) {
    setStatus('No browsers shown yet. Open Settings to choose some.');
  } else if (!openable) {
    setStatus('Works on web pages (http and https) only.');
  } else {
    setStatus('');
  }
}

async function init() {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  pageUrl = (tab && tab.url) || '';
  renderPage(pageUrl);
  const openable = OIC.isOpenableUrl(pageUrl);

  const labels = await shortcutLabels();

  // Paint the last known list first, so the popup opens already filled.
  const cached = await OIC.readCachedBrowsers();
  if (cached) await paint(cached, openable, labels);

  const detected = await OIC.listBrowsers();
  if (!detected.ok) {
    setStatus(detected.error, true);
    return;
  }
  OIC.writeCachedBrowsers(detected.browsers);
  await paint(detected.browsers, openable, labels);
}

init();
