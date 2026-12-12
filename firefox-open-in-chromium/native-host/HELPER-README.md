# Open in Chromium Browser: native helper

Firefox can only start other programs through a helper that is registered on your PC. The setup below does that in one step.

Windows 10 or 11 and Firefox 142 or newer. Windows only for now; Linux and macOS support is planned for a future build.

## Install (one time)

1. Download **open-in-chromium-helper-setup-\<version>.exe** from the releases page: https://github.com/binxbuilds/Web-Extensions/releases
2. Double-click it. A message says the helper is installed.
3. If Firefox is open, restart it. Then open the add-on's Settings and click **Check again**.

Windows may show "Windows protected your PC", because this setup is not signed yet. Click **More info**, then **Run anyway**. The source code is in the repository, and you can build the same file yourself (see the README there).

The setup copies the helper to `%LOCALAPPDATA%\OpenInChromium` and registers it for your Windows user only. It needs no administrator rights, no other software, and changes nothing else.

## Uninstall

Open PowerShell and run the setup with `/uninstall`, for example:

```powershell
& "$env:USERPROFILE\Downloads\open-in-chromium-helper-setup-1.2.0.exe" /uninstall
```

Then remove the add-on in `about:addons`.

## What it does with your data

- The helper receives the address of the page you chose, and the browser you chose. It starts that browser with the address.
- It does not send anything to the internet, does not store the address, and does not keep a log.

## Supported browsers

Google Chrome, Microsoft Edge, Brave, Vivaldi, Opera, Opera GX, Yandex Browser and Chromium, when they are installed in their usual folders.

If a browser is installed somewhere else, open the add-on's Settings and type the full path to its `.exe` in **Program path**. The helper accepts the path only if it is on this PC, the file exists, and its program name is that browser.

## Troubleshooting

- **"The native helper is not installed"**: run the setup once, restart Firefox, then click **Check again**.
- **The setup says it could not install**: close Firefox, then run the setup again.
- **A browser is listed as not found**: type its full path under **Program path** in Settings.

## For developers

This zip also holds the helper's source code and `install.ps1`, which builds and registers the helper from a copy of the source folder. The one-file setup is built by `npm run build` in the repository.
