// Chromium-based browsers this helper can start on Windows, and where their programs are installed.
// The add-on never sends a file path: it sends one of these ids, and the program is found here.
// To support another Chromium browser, add a row here and an entry to KNOWN in extension/lib/common.js.

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Text.RegularExpressions;

internal static class Browsers
{
    private sealed class Browser
    {
        public readonly string Id;
        public readonly string Name;
        public readonly string[] Candidates;

        public Browser(string id, string name, params string[] candidates)
        {
            Id = id;
            Name = name;
            Candidates = candidates;
        }
    }

    // Display order matches the add-on.
    private static readonly Browser[] All =
    {
        new Browser("chrome", "Google Chrome",
            @"%ProgramFiles%\Google\Chrome\Application\chrome.exe",
            @"%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe",
            @"%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"),
        new Browser("edge", "Microsoft Edge",
            @"%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe",
            @"%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"),
        new Browser("brave", "Brave",
            @"%ProgramFiles%\BraveSoftware\Brave-Browser\Application\brave.exe",
            @"%ProgramFiles(x86)%\BraveSoftware\Brave-Browser\Application\brave.exe",
            @"%LOCALAPPDATA%\BraveSoftware\Brave-Browser\Application\brave.exe"),
        new Browser("vivaldi", "Vivaldi",
            @"%LOCALAPPDATA%\Vivaldi\Application\vivaldi.exe",
            @"%ProgramFiles%\Vivaldi\Application\vivaldi.exe"),
        new Browser("opera", "Opera",
            @"%LOCALAPPDATA%\Programs\Opera\opera.exe",
            @"%ProgramFiles%\Opera\opera.exe"),
        new Browser("operagx", "Opera GX",
            @"%LOCALAPPDATA%\Programs\Opera GX\opera.exe"),
        new Browser("yandex", "Yandex Browser",
            @"%LOCALAPPDATA%\Yandex\YandexBrowser\Application\browser.exe"),
        new Browser("chromium", "Chromium",
            @"%LOCALAPPDATA%\Chromium\Application\chrome.exe",
            @"%ProgramFiles%\Chromium\Application\chrome.exe"),
    };

    // Replaces each %NAME% with its environment value. Returns null when a name is not set.
    public static string Expand(string template)
    {
        bool missing = false;
        string result = Regex.Replace(template, "%([^%]+)%", delegate (Match m)
        {
            string value = Environment.GetEnvironmentVariable(m.Groups[1].Value);
            if (string.IsNullOrEmpty(value))
            {
                missing = true;
                return "";
            }
            return value;
        });
        return missing ? null : result;
    }

    // The first installed program for a browser id, or null.
    public static string FindExe(string id)
    {
        if (id == null) return null;
        foreach (Browser browser in All)
        {
            if (browser.Id != id) continue;
            foreach (string template in browser.Candidates)
            {
                string exe = Expand(template);
                if (exe != null && File.Exists(exe)) return exe;
            }
            return null;
        }
        return null;
    }

    // Product names that a browser's program may carry in its file properties, besides its own name.
    private static readonly Dictionary<string, string[]> ProductAliases = new Dictionary<string, string[]>
    {
        { "brave", new[] { "Brave" } },
        { "opera", new[] { "Opera" } },
        { "operagx", new[] { "Opera" } },
        { "yandex", new[] { "Yandex" } },
    };

    static Browser Find(string id)
    {
        if (id == null) return null;
        foreach (Browser browser in All)
        {
            if (browser.Id == id) return browser;
        }
        return null;
    }

    // The program to start for a browser. A path the person has set is used only after it passes
    // CheckCustomPath; otherwise the first detected program is used. Returns null when the browser
    // cannot be started: problem then says why, or stays null when nothing is installed.
    public static string Resolve(string id, string customPath, out string problem)
    {
        problem = null;
        Browser browser = Find(id);
        if (browser == null) return null;
        if (string.IsNullOrEmpty(customPath)) return FindExe(id);

        problem = CheckCustomPath(browser, customPath);
        return problem == null ? customPath : null;
    }

    // Checks a path the person typed: a full path to an existing .exe whose program name is this browser.
    // Returns null when it is acceptable, or the reason it is not.
    static string CheckCustomPath(Browser browser, string path)
    {
        // A quote could end the argument when the browser is started, so it is refused with the other invalid characters.
        if (path.IndexOf('"') >= 0 || path.IndexOfAny(Path.GetInvalidPathChars()) >= 0)
        {
            return "Enter the full path to the browser's .exe file.";
        }
        // Only a program on a local drive. A network path (\\server\share, or a \\?\ path) is refused, so the
        // helper never starts a program that is kept on another computer.
        if (!Regex.IsMatch(path, @"^[A-Za-z]:\\"))
        {
            return "Use a program on this PC, with its drive letter (for example C:\\...\\brave.exe).";
        }
        if (!Path.IsPathRooted(path) || !path.EndsWith(".exe", StringComparison.OrdinalIgnoreCase))
        {
            return "Enter the full path to the browser's .exe file.";
        }
        if (!File.Exists(path)) return "That file does not exist.";

        string product = ProductName(path);
        if (!ProductMatches(browser, product))
        {
            return string.Format("That program is not {0}.", browser.Name);
        }
        return null;
    }

    static string ProductName(string path)
    {
        try
        {
            return FileVersionInfo.GetVersionInfo(path).ProductName ?? "";
        }
        catch (Exception)
        {
            return "";
        }
    }

    static bool ProductMatches(Browser browser, string product)
    {
        if (product.Length == 0) return false;
        if (product.IndexOf(browser.Name, StringComparison.OrdinalIgnoreCase) >= 0) return true;
        string[] aliases;
        if (ProductAliases.TryGetValue(browser.Id, out aliases))
        {
            foreach (string alias in aliases)
            {
                if (product.IndexOf(alias, StringComparison.OrdinalIgnoreCase) >= 0) return true;
            }
        }
        return false;
    }

    // Every known browser with an installed flag, and why a path the person set was refused.
    // customPaths maps browser ids to paths the person set. Program paths are not returned.
    public static List<Dictionary<string, object>> ListAll(Dictionary<string, object> customPaths)
    {
        var list = new List<Dictionary<string, object>>();
        foreach (Browser browser in All)
        {
            string custom = null;
            object value;
            if (customPaths != null && customPaths.TryGetValue(browser.Id, out value)) custom = value as string;

            string problem;
            string exe = Resolve(browser.Id, custom, out problem);
            list.Add(Host.Dict(
                "id", browser.Id,
                "name", browser.Name,
                "installed", exe != null,
                "pathError", problem));
        }
        return list;
    }

    // Prints the list for a person at a terminal. Returns 0.
    public static int PrintCheck(System.IO.TextWriter output)
    {
        foreach (Dictionary<string, object> row in ListAll(null))
        {
            bool installed = (bool)row["installed"];
            output.WriteLine("{0} {1,-9} {2}", installed ? "FOUND  " : "missing", row["id"], row["name"]);
        }
        return 0;
    }

    // Used by the self-test: the ids in display order.
    public static string[] Ids()
    {
        var ids = new string[All.Length];
        for (int i = 0; i < All.Length; i++) ids[i] = All[i].Id;
        return ids;
    }
}
