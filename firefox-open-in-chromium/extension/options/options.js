'use strict';
// Settings page: choose which browsers are shown in the popup and in the right-click menu, and where
// a browser's program is if the helper does not find it. Every change is saved immediately.

const rowsEl = document.getElementById('rows');
const helperEl = document.getElementById('helper');
const savedEl = document.getElementById('saved');

document.getElementById('shortcuts').addEventListener('click', () => {
  // Opens the page where Firefox lists and changes the shortcut keys. Not every Firefox has it.
  if (browser.commands && browser.commands.openShortcutSettings) {
    browser.commands.openShortcutSettings().catch(() => {});
  }
});

let settings = null;
let browsers = [];
let helperOk = false;
let flashTimer = null;

function flash(text) {
  savedEl.textContent = text;
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => { savedEl.textContent = ''; }, 1500);
}

function setField(id, field, on) {
  const current = new Set(settings[field]);
  if (on) current.add(id);
  else current.delete(id);
  // Keep the stored order the same as the table order.
  settings[field] = OIC.KNOWN.map((b) => b.id).filter((known) => current.has(known));
  OIC.saveSettings(settings).then(() => flash('Saved'));
}

function makeCheckbox(b, field) {
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = settings[field].includes(b.id);
  input.addEventListener('change', () => setField(b.id, field, input.checked));
  return input;
}

function cell(child, className = 'c') {
  const td = document.createElement('td');
  td.className = className;
  td.append(child);
  return td;
}

// The program path box. A new path is checked by the helper when the list is read again, so the
// result (and any problem) is shown straight after the change.
function makePathCell(b) {
  const td = document.createElement('td');
  td.className = 'path-cell';

  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'path-input';
  input.value = b.customPath || '';
  input.placeholder = 'Detected automatically';
  input.spellcheck = false;
  input.setAttribute('aria-label', `Program path for ${b.name}`);
  input.addEventListener('change', async () => {
    await OIC.saveCustomPath(b.id, input.value);
    browser.runtime.sendMessage({ type: 'rebuild-menus' }).catch(() => {});
    await load();
    flash(input.value.trim() ? 'Path saved' : 'Path removed');
  });
  td.append(input);

  if (b.customPath && b.pathError) {
    const error = document.createElement('div');
    error.className = 'path-error';
    error.textContent = b.pathError;
    td.append(error);
  }
  return td;
}

function render() {
  rowsEl.replaceChildren(...browsers.map((b) => {
    const tr = document.createElement('tr');

    const name = document.createElement('td');
    const icon = document.createElement('img');
    icon.className = 'app-icon';
    icon.alt = '';
    const label = document.createElement('span');
    label.textContent = b.name;
    name.append(icon, label);
    if (b.installed) {
      OIC.getIcon(b.id).then((dataUrl) => {
        if (dataUrl) icon.src = dataUrl;
      });
    }

    const status = document.createElement('td');
    if (!helperOk) {
      status.textContent = 'Unknown';
      status.className = 'muted';
    } else {
      status.textContent = b.installed ? 'Installed' : 'Not found';
      status.className = b.installed ? 'ok' : 'muted';
    }

    tr.append(
      name,
      status,
      cell(makeCheckbox(b, 'pinned')),
      cell(makeCheckbox(b, 'contextMenu')),
      makePathCell(b),
    );
    return tr;
  }));
}

// Lists the quick-open shortcuts with the keys Firefox has for them now.
async function renderShortcuts() {
  const list = document.getElementById('shortcut-list');
  let commands = [];
  try {
    commands = (await browser.commands.getAll())
      .filter((c) => /^quick-open-\d+$/.test(c.name))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  } catch (_) {
    // Not available: the list stays empty and the message below says so.
  }
  if (commands.length === 0) {
    list.textContent = 'Keyboard shortcuts are not available in this Firefox.';
    list.className = 'hint';
    return;
  }
  list.replaceChildren(...commands.map((c) => {
    const row = document.createElement('div');
    row.className = 'shortcut-row';
    const label = document.createElement('span');
    label.textContent = c.description;
    const key = document.createElement('kbd');
    key.textContent = c.shortcut || 'Not set';
    row.append(label, key);
    return row;
  }));
}

async function load() {
  // Lets the background script rebuild the context menu, e.g. after the helper was installed.
  browser.runtime.sendMessage({ type: 'rebuild-menus' }).catch(() => {});

  const detected = await OIC.listBrowsers();
  helperOk = detected.ok;
  document.getElementById('helper-card').hidden = detected.ok;
  if (detected.ok) {
    helperEl.textContent = 'Native helper: connected.';
    helperEl.className = 'pill ok';
  } else {
    helperEl.textContent = detected.error;
    helperEl.className = 'pill error';
  }

  if (detected.ok) {
    browsers = detected.browsers;
  } else {
    const paths = await OIC.loadCustomPaths();
    browsers = OIC.KNOWN.map((b) => ({ ...b, installed: false, pathError: null, customPath: paths[b.id] || '' }));
  }
  const installedIds = browsers.filter((b) => b.installed).map((b) => b.id);
  settings = await OIC.loadSettings(installedIds);
  render();
  await renderToolbarChoice();
}

// The toolbar icon choice: the popup, or one browser that a click on the icon opens directly.
async function renderToolbarChoice() {
  const select = document.getElementById('toolbar-browser');
  const favourite = await OIC.loadToolbarBrowser();
  const installed = browsers.filter((b) => b.installed);
  const options = [new Option('Show the popup (default)', '')];
  for (const b of installed) options.push(new Option(b.name, b.id));
  if (favourite && !installed.some((b) => b.id === favourite)) {
    const known = OIC.KNOWN.find((b) => b.id === favourite);
    options.push(new Option(`${known ? known.name : favourite} (not installed)`, favourite));
  }
  select.replaceChildren(...options);
  select.value = favourite;
}

document.getElementById('toolbar-browser').addEventListener('change', async (event) => {
  await OIC.saveToolbarBrowser(event.target.value);
  flash('Saved');
});

document.getElementById('refresh').addEventListener('click', async () => {
  await load();
  flash('Checked');
});

document.getElementById('helper-link').addEventListener('click', () => {
  browser.tabs.create({ url: OIC.HELPER_URL });
});

// Firefox lets people change the keys in another tab; refresh the list when this page is shown again.
window.addEventListener('focus', renderShortcuts);
renderShortcuts();
load();
