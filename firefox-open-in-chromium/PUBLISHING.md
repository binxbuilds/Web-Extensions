# Publishing kit: Open in Chromium Browser

Everything you need for addons.mozilla.org (AMO), in the order the form asks for it. Text in `[square brackets]` is for you to fill in. Nothing here has been submitted; you do the upload and the form yourself, because it needs your Mozilla account.

---

## 0. Before you start

Decide these first. Some cannot be changed later.

| Decision | Recommendation | Why |
| --- | --- | --- |
| Add-on ID (`browser_specific_settings.gecko.id` in `extension/manifest.json`) | Use `{0a570109-a67d-42c4-bf3d-4def5d6aa764}` (already set). It is random, so no domain or email is needed. | The ID is permanent once listed. It must match the ID in `native-host/setup/Setup.cs`, which registers the helper for it. |
| Listed or unlisted | **Listed** to publish on AMO. **Unlisted** if you only want a signed file for yourself and friends. | Unlisted gets a signed `.xpi` without a public listing page. |
| License | MIT (short, permissive). The text is in `LICENSE`. | The form asks for a license. Put your name in `LICENSE` first. |
| Support email | A mailbox you check, not a personal one if you prefer. | Required by the form for listed add-ons. |
| Helper download | A GitHub release (or similar) with `dist\open-in-chromium-helper-<version>.zip`. | The helper is a separate program; the add-on cannot install it. |

Versions: each version can be uploaded and signed once. Bump `version` in `extension/manifest.json` before every new upload.

---

## 1. Accounts and agreements

1. Create or sign in to a Mozilla account at addons.mozilla.org. Open the **Developer Hub**.
2. Accept the Developer Agreement and the Add-on Policies when asked.
3. Create API keys (**Manage API Keys**), for `npm run sign`. Keep them private. They are not stored in this project.

---

## 2. Upload the package

1. In the Developer Hub choose **Submit a New Add-on**.
2. Choose **On this site** (listed) or **On your own** (unlisted).
3. Upload `dist\open-in-chromium-<version>.xpi`.
4. Wait for validation. The package lints clean (`npm run lint` shows 0 errors and 0 warnings).
5. **Source code question:** answer **No**. The add-on is not minified, transpiled, bundled or obfuscated. It is the source as shipped, so no source archive is needed.
   - If you ever change the build so it minifies or bundles code, you must submit the source and build steps then.
6. Select platforms: **Firefox for desktop** only. The add-on needs a Windows helper and does not work on Firefox for Android.

For **On your own** (unlisted), Mozilla signs the file after validation. Download the signed `.xpi` from the version page. `npm run sign` does the same from the command line.

---

## 3. Listing details (listed add-ons only)

### Name

```
Open in Chromium Browser
```

### Summary (250 characters maximum; the form counts them)

```
Windows only. Open the page you are on in Chrome, Edge, Brave, Vivaldi or another Chromium browser: one click, or Ctrl+Shift+1 to 4. Quick switch for sites you are already signed in to.
```

### Description

Paste this as plain text. Line breaks are kept.

```
Open the page you are on in Chrome, Edge, Brave, Vivaldi or another Chromium browser, straight from Firefox.

WHY USE IT
• Quick switch: you are already signed in to a site in Edge or Chrome? Open it there instead of signing in again in Firefox.
• Test in another browser: check how a page or a script behaves in Chromium, without leaving Firefox.

HOW IT WORKS
• Click the toolbar button, then pick a browser. Each browser you choose shows its own icon.
• Press Ctrl+Shift+1 to 4 to open the page in the first to fourth browser, without opening the popup. You can change the keys in Manage Extension Shortcuts.
• Right-click a page or a link, then choose "Open in other browser".
• If a browser is closed, it starts. Its window is brought to the front, and restored if minimized.
• In Settings, choose which browsers appear in the popup and in the right-click menu. Installed browsers are detected automatically; a browser installed in an unusual folder can be set by its path.
• For mouse users: pick a favourite browser in Settings, and the toolbar icon opens the current page in it with one click. Right-click the icon to open Settings.

REQUIREMENTS
• Windows 10 or 11, and Firefox 142 or newer.
• A small helper program, set up once on your PC. Download the setup from [link to the releases page], double-click it, and restart Firefox. It needs no other software.

PRIVACY
• The address of the page is passed only to the helper on your PC, so it can open it. Nothing is sent to any server, and nothing is tracked. Settings stay on your computer. See the privacy policy.

This is the first release. I plan more features and browser support in future versions, and I expect to improve it based on your feedback. Bug reports and ideas are welcome at [support link or email].

Not affiliated with Google, Microsoft, Brave, Vivaldi, Opera, Yandex or Mozilla. Browser names are used only to identify them.
```

### Categories and tags

- **Category:** choose the closest one the form offers (for example Web Development or Tab Management; check the names in the form).
- **Tags** (paste the words the form asks for):

```
chromium, chrome, edge, brave, vivaldi, open in browser, switch browser, quick switch, test, native messaging, windows
```

### Support

- **Support email:** `[your support email]`
- **Support website:** `[your GitHub repository or website]`
- **Homepage:** `[optional]`

### Icon

Upload `extension\icons\icon-128.png` if the form asks for a separate listing icon. The package includes PNG icons in 32, 48, 64, 96 and 128 pixels.

### Screenshots

Upload 4 to 5 screenshots at **1280 × 800** (PNG). Suggested scenes:

1. The popup on a web page, with four browser icons and the shortcut numbers.
2. The Settings page: the browser list, "Show in popup", "Right-click menu", and the shortcut card.
3. The right-click menu on a link, with the "Open in other browser" submenu open.
4. Microsoft Edge (or Chrome) in front with the page open after a click on the popup.
5. Optional: the Manage Extension Shortcuts page showing Ctrl+Shift+1 to 4.
6. Optional: the toolbar icon set to a favourite browser, with its tooltip.

Before you take them: remove bookmarks, tabs with personal content, account names, email addresses and profile names from the screen. Use a demo site or a neutral page.

### Privacy policy

Tick **This add-on has a privacy policy** and paste the text from section 5 into the policy field. It must be the full text on the listing page, not a link to another site.

### Notes to reviewers

Paste the text from section 4.

### License

Select **MIT**, or the license you chose in `LICENSE`.

---

## 4. Notes to reviewers (paste into the form)

```
This add-on needs a small helper program on the user's Windows PC. The helper is a separate download, not part of this add-on, and the add-on does not download or run any code.

What the add-on does:
- It shows one popup, a right-click submenu, and a Settings entry in the right-click menu of the toolbar icon. A click on the toolbar icon opens the popup, or, if the user chose a favourite browser in Settings, opens the page in that browser directly.
- When the user picks a browser, it sends the address of the current page, and the id of the chosen browser (for example "edge"), to the helper through Firefox native messaging (permission: nativeMessaging).
- The helper starts the chosen browser with that address and brings its window to the front. It does not read the browser's data, and it keeps no log.
- Browser icons are read by the helper from the .exe of each browser installed on the user's PC, and are cached in the add-on's storage. No icon files of any browser are included in the add-on.

Source code: the add-on is submitted exactly as it is. Nothing is minified, transpiled, bundled or obfuscated, and there is no build step; the package is the extension folder zipped. The helper's source is in [link to the helper repository or release], with its installer. It is written in C#. The installer compiles it on the user's PC with the C# compiler that ships with Windows (csc.exe, .NET Framework 4); no binary is distributed.

How to test (needs Windows and Firefox 142 or newer):
1. Use Windows 10 or 11 with Firefox 142 or newer.
2. Download open-in-chromium-helper-setup-<version>.exe from [link to the releases page] and double-click it once. If Windows shows "Windows protected your PC" (the setup is not signed yet), choose More info, then Run anyway.
   It prints the browsers it found (browsers that are not installed show "missing") and registers the helper for the current Windows user only.
3. Install this add-on (the .xpi you received).
4. Open any https page, for example https://example.com. Click the toolbar button and choose an installed browser in the popup. The page opens in that browser. (If a favourite browser is set in Settings, a click on the toolbar button opens the page there directly instead.)
5. Right-click a page or a link, and choose "Open in other browser".
6. Keyboard shortcuts: Ctrl+Shift+1 opens the page in the first browser shown in the popup. The keys can be changed in about:addons.

Without the helper, the add-on shows "The native helper is not installed" with the steps to set it up, and does nothing else. The helper is removed by running the setup with /uninstall.

Permissions:
- menus: the "Open in other browser" submenu, and the Settings entry in the right-click menu of the toolbar icon.
- nativeMessaging: the connection to the helper described above.
- notifications: short error messages (for example, a browser could not start).
- storage: the user's settings, and a cache of the browser list and icons.
- tabs: reading the address of the active tab, so the popup and the shortcuts know which page to open.

Data: the add-on declares "browsingActivity" as required data. That is the address of the page the user chooses to open. It is sent only to the helper on the same PC.
```

---

## 5. Privacy policy (paste into the form)

```
Privacy policy for Open in Chromium Browser

Last updated: [date]

Summary: this add-on does not send your data to anyone. It has no servers, no analytics and no advertising.

What the add-on handles
- The address (URL) of the page you choose to open, and the browser you choose. This is needed to open the page in that browser. The add-on passes them to a helper program on your Windows PC through Firefox native messaging. The helper starts the browser with the address.
- Your settings (which browsers are shown, the right-click menu, the favourite browser for the toolbar icon, and any program path you typed) are stored in Firefox on your computer. Keyboard shortcuts are stored by Firefox itself.
- The list of browsers found on your PC, and their icons, are cached in Firefox on your computer, so the popup opens quickly.

What happens to it
- The address is used only to open that page. It is not sent to the add-on author, to Mozilla, or to any other server. The helper keeps no log.
- Nothing is sent to the internet by this add-on or its helper.
- You can clear the stored settings and cache by removing the add-on in Firefox.

Your choices
- You choose each page and each browser yourself. You can uninstall the add-on and the helper at any time (the helper uninstall command is in its readme).

Contact: [your support email]
```

---

## 6. Release notes (for the version page)

```
First release.

- One popup with your browsers, each with its own icon. Click one to open the current page there.
- Keyboard shortcuts Ctrl+Shift+1 to 4 for the first four browsers shown in the popup.
- Right-click menu: "Open in other browser", on a page or a link.
- Starts a closed browser and brings its window to the front.
- Settings to choose the popup browsers and the right-click menu, and to type the path of a browser installed in an unusual folder.
- Optional toolbar mode: a favourite browser opens with one click on the toolbar icon. Right-click the icon for Settings.

More browser support and features are planned for later versions. Feedback is welcome.
```

---

## 7. Final checklist

- [ ] Add-on ID decided and final (section 0). Helper default ID matches.
- [ ] `version` in `extension/manifest.json` bumped and `npm run build` run.
- [ ] `npm test` passes; `npm run lint` shows 0 errors and 0 warnings.
- [ ] Icons present: `extension/icons/icon-32.png`, `icon-48.png`, `icon-64.png`, `icon-96.png`, `icon-128.png`.
- [x] `LICENSE` names the copyright holder (binXbuilds, 2026).
- [ ] Helper zip built and uploaded to your download location; the link in the description and notes is correct.
- [ ] Summary is 250 characters or fewer (the form counts).
- [ ] Screenshots taken at 1280 × 800, with no personal information on screen.
- [ ] Privacy policy pasted in full, and "This add-on has a privacy policy" ticked.
- [ ] Source code question answered **No** (no minification, bundling or obfuscation).
- [ ] Notes to reviewers pasted, with the helper link.
- [ ] Support email and website filled in.
- [ ] Category and tags chosen.
- [ ] Submitted. Mozilla does not publish a review time. It may review the add-on further, and it emails you if it does.

---

## 8. After submission

- Watch your email from Mozilla. Reviewers may ask for test steps or a clearer explanation of the helper; use the notes in section 4.
- For an update: bump the version, build, upload the new `.xpi`, and paste the release notes for that version.
- Keep the helper zip and the add-on version in step. If the helper changes, say so in the release notes.
