# Open in Chromium Browser: native helper

The Firefox add-on opens pages in Chromium browsers through this small helper. It only runs when you click, and it only works on Windows.

## What you need

- Windows 10 or 11
- Firefox 142 or newer

Nothing else is needed. The installer builds the helper with the C# compiler that comes with Windows.

## Install (once)

1. Extract this zip to a folder you keep, for example `Documents\OpenInChromiumHelper`.
2. Open PowerShell in that folder and run:

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\install.ps1
   ```

3. The installer lists the browsers it found, builds the helper program (`oic-host.exe`), and registers it for your Windows user only. Nothing else on the PC is changed.
4. If Firefox is open, restart it. Then install the add-on.

## Uninstall

```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1 -Uninstall
```

Then remove the add-on in `about:addons`.

## What it does with your data

- The helper receives the address of the page you chose, and the browser you chose. It starts that browser with the address.
- It does not send anything to the internet, does not store the address, and does not keep a log.

## Supported browsers

Google Chrome, Microsoft Edge, Brave, Vivaldi, Opera, Opera GX, Yandex Browser and Chromium, when they are installed in their usual folders.

If a browser is installed somewhere else, open the add-on's Settings and type the full path to its `.exe` in **Program path**. The helper accepts the path only if the file exists and its program name is that browser.

## Troubleshooting

- "Native helper is not installed": run `install.ps1` again, then restart Firefox.
- "The C# compiler (csc.exe) was not found": it comes with Windows (.NET Framework 4.x). Check that `C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe` exists.
- A browser does not open or is listed as not found: check that it is installed in its usual folder, or type its full `.exe` path under **Program path** in the add-on's Settings.
