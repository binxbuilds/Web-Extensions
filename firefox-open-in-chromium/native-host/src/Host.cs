// Turns one request into one reply. The requests and replies are the ones the add-on sends:
//   { "action": "ping" }                               -> { ok, host, version }
//   { "action": "list" }                               -> { ok, browsers: [{ id, name, installed }] }
//   { "action": "icon", "browser": "edge" }            -> { ok, png }   (base64 PNG, 64x64)
//   { "action": "open", "browser": "edge", "url": "…" } -> { ok, focused }

using System;
using System.Collections.Generic;
using System.IO;

internal static class Host
{
    public const string Name = "open_in_chromium_host";
    public const string Version = "2.0.0";

    // Reads one request from input, writes one reply to output. Always returns 0.
    public static int Serve(Stream input, Stream output)
    {
        Dictionary<string, object> reply;
        try
        {
            reply = Handle(Protocol.Read(input));
        }
        catch (Exception e)
        {
            reply = Fail(e.Message);
        }
        Protocol.Write(output, reply);
        return 0;
    }

    public static Dictionary<string, object> Handle(object request)
    {
        var dict = request as Dictionary<string, object>;
        if (dict == null) return Fail("Malformed request.");

        string action = Text(Get(dict, "action"));
        switch (action)
        {
            case "ping":
                return Dict("ok", true, "host", Name, "version", Version);

            case "list":
                return Dict("ok", true, "browsers", Browsers.ListAll(CustomPaths(dict)));

            case "icon":
            {
                string id = Get(dict, "browser") as string;
                string problem;
                string exe = Browsers.Resolve(id, CustomPathFor(dict, id), out problem);
                if (exe == null) return Fail(problem ?? "Browser is not installed or not supported.");
                try
                {
                    return Dict("ok", true, "png", Launcher.IconBase64(exe));
                }
                catch (Exception)
                {
                    return Fail("No icon could be read from the browser.");
                }
            }

            case "open":
            {
                string url = WebUrl.Normalize(Get(dict, "url"));
                if (url == null) return Fail("Only http:// and https:// addresses can be opened.");

                object browser = Get(dict, "browser");
                string id = browser as string;
                string problem;
                string exe = Browsers.Resolve(id, CustomPathFor(dict, id), out problem);
                if (exe == null)
                {
                    return Fail(problem ?? "Browser \"" + Shorten(Text(browser), 40) + "\" is not installed or not supported.");
                }
                try
                {
                    return Launcher.Launch(exe, url);
                }
                catch (Exception e)
                {
                    return Fail("Could not start the browser: " + e.Message);
                }
            }

            default:
                return Fail("Unknown action: " + Shorten(action, 40));
        }
    }

    // Builds a dictionary from alternating keys and values.
    public static Dictionary<string, object> Dict(params object[] pairs)
    {
        var d = new Dictionary<string, object>();
        for (int i = 0; i + 1 < pairs.Length; i += 2)
        {
            d[(string)pairs[i]] = pairs[i + 1];
        }
        return d;
    }

    public static Dictionary<string, object> Fail(string message)
    {
        return Dict("ok", false, "error", message);
    }

    static object Get(Dictionary<string, object> dict, string key)
    {
        object value;
        return dict.TryGetValue(key, out value) ? value : null;
    }

    // The program paths the person set in Settings, keyed by browser id (or null).
    static Dictionary<string, object> CustomPaths(Dictionary<string, object> dict)
    {
        return Get(dict, "customPaths") as Dictionary<string, object>;
    }

    static string CustomPathFor(Dictionary<string, object> dict, string id)
    {
        Dictionary<string, object> paths = CustomPaths(dict);
        object value;
        if (id == null || paths == null || !paths.TryGetValue(id, out value)) return null;
        return value as string;
    }

    // Like String(value) in JavaScript: undefined becomes "undefined".
    static string Text(object value)
    {
        return value == null ? "undefined" : Convert.ToString(value);
    }

    static string Shorten(string text, int max)
    {
        return text.Length <= max ? text : text.Substring(0, max);
    }
}
