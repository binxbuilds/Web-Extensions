// Built-in checks that do not start any browser. Run: oic-host.exe --selftest

using System;
using System.Collections.Generic;
using System.IO;
using System.Text;

internal static class SelfTest
{
    static int passed;
    static int failed;
    static TextWriter output;

    public static int Run(TextWriter writer)
    {
        output = writer;
        passed = 0;
        failed = 0;

        CheckWebAddresses();
        CheckFraming();
        CheckRequests();
        CheckBrowsers();

        output.WriteLine("{0} passed, {1} failed", passed, failed);
        return failed == 0 ? 0 : 1;
    }

    static void Check(string name, bool ok)
    {
        if (ok)
        {
            passed += 1;
        }
        else
        {
            failed += 1;
            output.WriteLine("FAIL: " + name);
        }
    }

    static void CheckWebAddresses()
    {
        Check("https address is kept", WebUrl.Normalize("https://example.com/a?b=1#c") == "https://example.com/a?b=1#c");
        Check("http with a port is accepted", WebUrl.Normalize("http://localhost:8080/") != null);
        string[] refused =
        {
            "javascript:alert(1)", "file:///C:/Windows/win.ini", "--no-sandbox", "", "https://", "example.com",
            "https://a.test/\"x", "https://a.test/" + new string('x', 9000),
        };
        foreach (string bad in refused)
        {
            Check("refused: " + Shorten(bad), WebUrl.Normalize(bad) == null);
        }
        Check("a number is refused", WebUrl.Normalize(42) == null);
        Check("null is refused", WebUrl.Normalize(null) == null);
    }

    static void CheckFraming()
    {
        byte[] body = Encoding.UTF8.GetBytes("{\"action\":\"ping\",\"extra\":\"h\u00e9llo\"}");
        var framed = new MemoryStream();
        framed.Write(new byte[] { (byte)body.Length, (byte)(body.Length >> 8), 0, 0 }, 0, 4);
        framed.Write(body, 0, body.Length);
        framed.Position = 0;
        var dict = Protocol.Read(framed) as Dictionary<string, object>;
        Check("a framed message is read", dict != null && (string)dict["extra"] == "h\u00e9llo");

        Check("an oversized length is refused", ErrorOf(new byte[] { 0, 0, 0xA0, 0 }) == "Request too large");
        Check("an early end is reported", ErrorOf(new byte[] { 5, 0, 0, 0, 0x7b }) == "Input closed before a full request arrived");
        Check("invalid JSON is reported", ErrorOf(FrameText("{nope")) == "Request is not valid JSON");

        var reply = new MemoryStream();
        Protocol.Write(reply, Host.Dict("ok", true));
        byte[] bytes = reply.ToArray();
        Check("a reply has a length prefix", bytes.Length > 4 && BitConverter.ToInt32(bytes, 0) == bytes.Length - 4);
    }

    static void CheckRequests()
    {
        Check("ping answers ok", (bool)Host.Handle(Host.Dict("action", "ping"))["ok"]);
        Check("a request that is not an object is refused", (bool)Host.Handle("open")["ok"] == false);
        Check("an unknown action is refused", ErrorOf(Host.Handle(Host.Dict("action", "shell"))).StartsWith("Unknown action"));
        Check("open refuses a file address", (bool)Host.Handle(Host.Dict("action", "open", "browser", "edge", "url", "file:///C:/x.txt"))["ok"] == false);
        Check("open refuses an unknown browser", (bool)Host.Handle(Host.Dict("action", "open", "browser", @"C:\evil.exe", "url", "https://example.com"))["ok"] == false);
        Check("icon refuses an unknown browser", (bool)Host.Handle(Host.Dict("action", "icon", "browser", "firefox"))["ok"] == false);
        var list = Host.Handle(Host.Dict("action", "list"));
        Check("list names every browser", ((List<Dictionary<string, object>>)list["browsers"]).Count == Browsers.Ids().Length);
    }

    static void CheckBrowsers()
    {
        Check("an unset variable gives no path", Browsers.Expand(@"%NO_SUCH_VARIABLE_OIC%\a.exe") == null);
        Check("a set variable is expanded", Browsers.Expand(@"%SystemRoot%\x.exe") == Environment.GetEnvironmentVariable("SystemRoot") + @"\x.exe");
        Check("the browser ids are unique", new HashSet<string>(Browsers.Ids()).Count == Browsers.Ids().Length);
        Check("an unknown id finds nothing", Browsers.FindExe("nope") == null);
        Check("a missing id finds nothing", Browsers.FindExe(null) == null);

        string problem;
        Check("a path set for a missing file is refused",
            Browsers.Resolve("chrome", @"C:\no\such\folder\chrome.exe", out problem) == null && problem == "That file does not exist.");
        string windowsProgram = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System), "notepad.exe");
        Check("a path to another program is refused",
            Browsers.Resolve("chrome", windowsProgram, out problem) == null && problem == "That program is not Google Chrome.");
        Check("a path on a network share is refused",
            Browsers.Resolve("chrome", @"\\localhost\C$\Program Files\Google\Chrome\Application\chrome.exe", out problem) == null && problem != null);
        Check("an extended-length path is refused",
            Browsers.Resolve("chrome", @"\\?\C:\Program Files\Google\Chrome\Application\chrome.exe", out problem) == null && problem != null);
        Check("a path that is not a full .exe path is refused",
            Browsers.Resolve("chrome", "chrome.exe", out problem) == null && problem != null);
        Check("a path with a quote is refused",
            Browsers.Resolve("chrome", "C:\\a\"b\\chrome.exe", out problem) == null && problem != null);
        Check("a path for an unknown browser is refused",
            Browsers.Resolve("firefox", windowsProgram, out problem) == null && problem == null);
        Check("no path set uses detection", Browsers.Resolve("chrome", null, out problem) == Browsers.FindExe("chrome") && problem == null);
    }

    static string ErrorOf(object reply)
    {
        var dict = reply as Dictionary<string, object>;
        return dict != null && dict.ContainsKey("error") ? (string)dict["error"] : "";
    }

    static string ErrorOf(byte[] framed)
    {
        try
        {
            Protocol.Read(new MemoryStream(framed));
            return "";
        }
        catch (Exception e)
        {
            return e.Message;
        }
    }

    static byte[] FrameText(string text)
    {
        byte[] body = Encoding.UTF8.GetBytes(text);
        var stream = new MemoryStream();
        stream.Write(new byte[] { (byte)body.Length, (byte)(body.Length >> 8), 0, 0 }, 0, 4);
        stream.Write(body, 0, body.Length);
        return stream.ToArray();
    }

    static string Shorten(string text)
    {
        return text.Length <= 40 ? text : text.Substring(0, 40);
    }
}
