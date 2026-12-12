# Open in Chromium Browser

Open the page you are on in Chrome, Edge, Brave, Vivaldi or another Chromium browser, straight from Firefox.

- **Popup**: one row of browser icons. Click one to open the current page there.
- **Toolbar icon**: opens the popup. For mouse users, a favourite browser can be chosen in Settings: then a click on the icon opens the current page in that browser at once, and the icon shows its icon. Right-click the icon for Settings.
- **Keyboard shortcuts**: Ctrl+Shift+1 to 4 open the page in the first to fourth browser shown in the popup.
- **Right-click**: "Open in other browser", on a page or a link.
- **Settings**: choose which browsers appear in the popup and in the right-click menu.

A browser that is closed is started, and its window is brought to the front.

> [!NOTE]
> Currently this works on Windows only. Linux and macOS support is planned for a future build.

Firefox 142 or newer.

## Two parts

| Part | What it is | Where it comes from |
| --- | --- | --- |
| The add-on | The popup, settings, right-click menu and shortcuts | `dist\open-in-chromium-<version>.xpi` |
| The native helper | A small program that starts the browser. Firefox cannot start programs by itself, so the add-on needs it. | `dist\open-in-chromium-helper-<version>.zip` |

The add-on cannot install the helper on its own, so the helper has a one-time setup: double-click `open-in-chromium-helper-setup-<version>.exe` (built by `npm run build`), then restart Firefox. No PowerShell or other software is needed. See [native-host/HELPER-README.md](native-host/HELPER-README.md).

## Set up (for development)

1. Node.js LTS (https://nodejs.org) is needed only to build and test this project. The helper itself needs nothing but Windows.
2. In the project folder, run once:

   ```powershell
   npm install
   npm run build
   ```

3. Register the helper: double-click `dist\open-in-chromium-helper-setup-<version>.exe`, the same file users get. To register the copy in `native-host\` instead, run `native-host\install.ps1` in PowerShell.

   It prints the browsers it found, builds the helper program `native-host\oic-host.exe`, and registers it for your Windows user only. Re-run it after changing `native-host\src\`.

4. Load the add-on. For a quick test, open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on…** and select `extension\manifest.json`. Temporary add-ons are removed when Firefox restarts. For permanent use, see [Making it permanent](#making-it-permanent).

## Pin the toolbar button

Firefox lets you pin the button yourself: click the puzzle-piece (Extensions) icon, then **Pin to Toolbar** next to Open in Chromium Browser. An add-on cannot pin itself, so this is done in Firefox. Pinning gives one icon only; the browser icons themselves are in the popup or on the toolbar icon when a favourite browser is chosen.

## Make it permanent

Release Firefox only installs add-ons that Mozilla has signed. Signing is free and works for listed or unlisted add-ons.

1. In PowerShell, set your Mozilla API keys for this window only (see [PUBLISHING.md](PUBLISHING.md) section 1):

   ```powershell
   $env:WEB_EXT_API_KEY = "YOUR_ISSUER"
   $env:WEB_EXT_API_SECRET = "YOUR_SECRET"
   ```

2. Run `npm run sign`. The signed file is written to `dist\signed\`. Install it with **Install Add-on From File** in `about:addons`.

Firefox Developer Edition or Nightly can install the unsigned `.xpi` instead: set `xpinstall.signatures.required` to `false` in `about:config`.

## Publish

[PUBLISHING.md](PUBLISHING.md) has everything for addons.mozilla.org: the name, summary and description to paste, the notes to reviewers, the privacy policy, screenshot list, and a checklist.

## Layout

```
extension/                 the add-on (this is what Firefox runs)
  manifest.json
  background.js            right-click menus, keyboard shortcuts, toolbar icon choice
  lib/common.js            shared: browser list, settings, messaging, cache
  lib/ui.css               the look of the popup and settings page
  popup/                   the popup
  options/                 the settings page
  icons/                   PNG icons (made by tools\make-icons.ps1)
native-host/               the native helper (C#, built on the PC by install.ps1)
  src/Program.cs           entry point; --check and --selftest
  src/Host.cs              the requests: ping, list, icon, open
  src/Protocol.cs          Firefox's message format (length + JSON)
  src/Browsers.cs          known browsers and where they are installed
  src/Launcher.cs          starts the browser and brings its window forward; reads icons
  src/WebUrl.cs            only http and https addresses are allowed
  src/SelfTest.cs          built-in checks (oic-host.exe --selftest)
  install.ps1              builds and registers the helper (current user only)
  HELPER-README.md         the readme that ships in the helper zip
tools/                     build.js, sign.js, zip.js, make-icons.ps1
test/                      automated tests (npm test)
dist/                      built packages (npm run build)
PUBLISHING.md              the publishing kit
LICENSE                    MIT
```

## Privacy

The address of the page you open is passed only to the helper on this PC, which starts the browser with it. The helper does not store the address, does not keep a log, and does not send anything to the internet. The add-on keeps its settings, the paths you type, and a cache of the browser list and icons in Firefox on your computer.

The add-on declares `browsingActivity` as required data in its manifest, because the page address is passed to the helper.

## Notes

- **How a browser is found:** the add-on sends only the browser's id. The helper (`native-host/src/Browsers.cs`) checks a fixed list of install folders for that browser, built from Windows folder variables such as `%ProgramFiles%` and `%LOCALAPPDATA%`, and uses the first program that exists. It does not search the registry or the disk.
- **Browser in another folder:** type the full path to its `.exe` in the **Program path** box in Settings. The helper accepts it only if the file exists and its program name is that browser (for example "Brave Browser" for Brave), so the box cannot start other programs.
- **To add another Chromium browser** to the helper's list, add a row to `Browsers.cs` and an entry to `KNOWN` in `extension/lib/common.js` (same id). Then run `npm run build` and `install.ps1` again.
- **Windows only.** The helper uses Windows-only interfaces (WMI, the registry, the Windows C# compiler), so Linux and macOS are not supported.
- Pages open in a normal window, not a private one.
- Keyboard shortcuts can be changed in **Manage Extension Shortcuts** (`about:addons`).

## Uninstall the helper

```powershell
powershell -ExecutionPolicy Bypass -File .\native-host\install.ps1 -Uninstall
```

Then remove the add-on in `about:addons`.

## Tests

```powershell
npm test
npm run lint
```

The tests build the helper and run it the way Firefox does (framed requests over stdin and stdout), check URL and browser validation, the program-path check, the menu and shortcut logic, settings and cache, the zip format, and that the manifest matches the files. They do not start a browser. The window focus when a browser is opened was checked by hand on Windows 11 with Chrome, Edge and Brave; it is not part of `npm test`.
