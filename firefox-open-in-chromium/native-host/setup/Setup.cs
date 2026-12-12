// Open in Chromium Browser: the setup program for the native helper.
//
// Double-click the file to install. It copies the helper into %LOCALAPPDATA%\OpenInChromium, writes the
// manifest that Firefox reads, and registers it for the current Windows user only (HKCU). Nothing else is
// needed: no PowerShell, no Node.js, no terminal.
//
//   OpenInChromium-Helper-Setup.exe             install (or repair) and show the result
//   OpenInChromium-Helper-Setup.exe /uninstall  remove the registration and the files
//   add /silent to either command to skip the message boxes (for scripts)
//
// The helper program itself is stored inside this file (an embedded resource named oic-host.exe).

using System;
using System.IO;
using System.Reflection;
using System.Text;
using System.Windows.Forms;
using Microsoft.Win32;

internal static class Setup
{
    // These must match the add-on: the extension ID is the one in its manifest.
    const string HostName = "open_in_chromium_host";
    const string ExtensionId = "{0a570109-a67d-42c4-bf3d-4def5d6aa764}";
    const string RegistryPath = @"SOFTWARE\Mozilla\NativeMessagingHosts\open_in_chromium_host";
    const string HelperResource = "oic-host.exe";

    [STAThread]
    static int Main(string[] args)
    {
        bool uninstall = Array.IndexOf(args, "/uninstall") >= 0;
        bool silent = Array.IndexOf(args, "/silent") >= 0;
        try
        {
            if (uninstall)
            {
                Remove();
                Say(silent, "The helper was removed. You can remove the add-on in Firefox too.", MessageBoxIcon.Information);
            }
            else
            {
                Install();
                Say(silent, "The helper is installed.\n\nRestart Firefox, then click \"Check again\" in the add-on's Settings.", MessageBoxIcon.Information);
            }
            return 0;
        }
        catch (Exception e)
        {
            Say(silent, "The helper could not be " + (uninstall ? "removed" : "installed") + ":\n\n" + e.Message
                + "\n\nIf Firefox is open, close it and run this again.", MessageBoxIcon.Error);
            return 1;
        }
    }

    static string InstallFolder
    {
        get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "OpenInChromium"); }
    }

    static void Install()
    {
        string folder = InstallFolder;
        Directory.CreateDirectory(folder);

        // 1) The helper program, copied out of this file.
        string program = Path.Combine(folder, HelperResource);
        using (Stream source = Assembly.GetExecutingAssembly().GetManifestResourceStream(HelperResource))
        {
            if (source == null) throw new InvalidOperationException("The helper is missing from this setup file.");
            using (FileStream target = File.Create(program))
            {
                source.CopyTo(target);
            }
        }

        // 2) The manifest that Firefox reads: the program, and the one extension allowed to use it.
        string manifest = Path.Combine(folder, HostName + ".json");
        File.WriteAllText(manifest, ManifestText(program), new UTF8Encoding(false));

        // 3) Tell Firefox where the manifest is (default value of the per-user registry key).
        using (RegistryKey key = Registry.CurrentUser.CreateSubKey(RegistryPath))
        {
            key.SetValue("", manifest);
        }
    }

    static void Remove()
    {
        Registry.CurrentUser.DeleteSubKey(RegistryPath, false);

        string folder = InstallFolder;
        foreach (string file in new[] { Path.Combine(folder, HelperResource), Path.Combine(folder, HostName + ".json") })
        {
            if (File.Exists(file)) File.Delete(file);
        }
        if (Directory.Exists(folder) && Directory.GetFileSystemEntries(folder).Length == 0)
        {
            Directory.Delete(folder);
        }
    }

    static string ManifestText(string program)
    {
        return "{\n"
            + "  \"name\": \"" + HostName + "\",\n"
            + "  \"description\": \"Opens the current page in a Chromium-based browser\",\n"
            + "  \"path\": \"" + Escape(program) + "\",\n"
            + "  \"type\": \"stdio\",\n"
            + "  \"allowed_extensions\": [ \"" + ExtensionId + "\" ]\n"
            + "}\n";
    }

    static string Escape(string text)
    {
        return text.Replace("\\", "\\\\").Replace("\"", "\\\"");
    }

    static void Say(bool silent, string text, MessageBoxIcon icon)
    {
        if (silent) return;
        MessageBox.Show(text, "Open in Chromium Browser", MessageBoxButtons.OK, icon);
    }
}
