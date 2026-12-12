// Starts a browser with a web address and brings the browser's window to the front, and reads a
// browser's icon.
//
// Why WMI: Firefox runs the helper inside a Windows job object. A browser started by a plain child
// process can be cut off before it hands the address to the browser that is already running. A
// process created through WMI (Win32_Process.Create) is parented by the WMI service and survives.
// Windows does not show the windows of such processes by itself, so the helper shows the browser's
// window, restores it if minimized, and makes it the foreground window.

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Management;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

internal static class Launcher
{
    delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc callback, IntPtr lParam);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hWnd);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
    [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr hWnd);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hWnd);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
    [DllImport("user32.dll")] static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool attach);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")] static extern void keybd_event(byte key, byte scan, uint flags, UIntPtr extra);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr hWnd, StringBuilder text, int maxCount);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int maxCount);

    const int SW_SHOW = 5;
    const int SW_RESTORE = 9;
    const int WAIT_MS = 6000;
    const int NEW_WINDOW_GRACE_MS = 1000;

    // Starts exe with the address and brings its window to the front.
    // Returns { ok: true, focused } (focused is false when Windows would not hand over focus).
    public static Dictionary<string, object> Launch(string exe, string url)
    {
        string procName = Path.GetFileNameWithoutExtension(exe);
        string[] suffixes = Suffixes(exe);
        var before = new HashSet<IntPtr>(BrowserWindows(procName));
        bool visibleBefore = false;
        foreach (IntPtr h in before)
        {
            if (IsWindowVisible(h)) { visibleBefore = true; break; }
        }

        int rc = CreateProcess(exe, url);
        if (rc != 0) return Host.Fail("Windows did not start the browser (ERR " + rc + ").");

        int started = Environment.TickCount;
        int deadline = started + WAIT_MS;
        IntPtr last = IntPtr.Zero;
        int stable = 0;
        while (Environment.TickCount < deadline)
        {
            IntPtr h = Pick(procName, suffixes, before);
            if (h != IntPtr.Zero)
            {
                Focus(h);
                if (IsWindowVisible(h) && GetForegroundWindow() == h)
                {
                    stable = (h == last) ? stable + 1 : 1;
                    last = h;
                    // A window that was not open before is the new tab's window: done as soon as it
                    // is stable. An old window is the answer when a visible window was open already
                    // (the address went into it), or after a short grace period in case the browser
                    // is about to open a new window for the address.
                    bool isNew = !before.Contains(h);
                    bool graceOver = Environment.TickCount - started >= NEW_WINDOW_GRACE_MS;
                    if (stable >= 2 && (isNew || visibleBefore || graceOver))
                    {
                        return Host.Dict("ok", true, "focused", true);
                    }
                }
                else
                {
                    stable = 0;
                }
            }
            Thread.Sleep(25);
        }
        return Host.Dict("ok", true, "focused", false);
    }

    // The browser's icon from its program file, as a base64 PNG (64 x 64).
    public static string IconBase64(string exe)
    {
        using (Icon icon = Icon.ExtractAssociatedIcon(exe))
        using (Bitmap source = icon.ToBitmap())
        using (Bitmap bmp = new Bitmap(64, 64))
        using (Graphics g = Graphics.FromImage(bmp))
        using (MemoryStream ms = new MemoryStream())
        {
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.DrawImage(source, 0, 0, 64, 64);
            bmp.Save(ms, ImageFormat.Png);
            return Convert.ToBase64String(ms.ToArray());
        }
    }

    static int CreateProcess(string exe, string url)
    {
        using (ManagementClass cls = new ManagementClass("Win32_Process"))
        {
            ManagementBaseObject p = cls.GetMethodParameters("Create");
            p["CommandLine"] = "\"" + exe + "\" \"" + url + "\"";
            ManagementBaseObject r = cls.InvokeMethod("Create", p, null);
            return Convert.ToInt32(r["ReturnValue"]);
        }
    }

    // Browser main windows of procName, front-most first (EnumWindows walks the Z-order from the top).
    // Only Chromium's main window class is taken, so popups and helper windows are skipped.
    static List<IntPtr> BrowserWindows(string procName)
    {
        var list = new List<IntPtr>();
        EnumWindows(delegate (IntPtr h, IntPtr l)
        {
            if (ClassName(h) != "Chrome_WidgetWin_1") return true;
            if (Title(h).Length == 0) return true;
            uint pid;
            GetWindowThreadProcessId(h, out pid);
            if (!ProcessNameIs(pid, procName)) return true;
            list.Add(h);
            return true;
        }, IntPtr.Zero);
        return list;
    }

    // Chooses the window that should show the page. Order: a window opened by this launch, then the
    // front-most visible browser window, then a hidden browser window, then any window of the browser.
    // Web-app windows (such as Edge's "Netflix" app) have no browser name in the title, so they are
    // skipped in the first three steps.
    static IntPtr Pick(string procName, string[] suffixes, HashSet<IntPtr> before)
    {
        List<IntPtr> wins = BrowserWindows(procName);
        foreach (IntPtr h in wins)
        {
            if (!before.Contains(h) && EndsWithAny(Title(h), suffixes)) return h;
        }
        foreach (IntPtr h in wins)
        {
            if (IsWindowVisible(h) && EndsWithAny(Title(h), suffixes)) return h;
        }
        foreach (IntPtr h in wins)
        {
            if (EndsWithAny(Title(h), suffixes)) return h;
        }
        return wins.Count > 0 ? wins[0] : IntPtr.Zero;
    }

    // Shows and restores the window, then makes it the foreground window.
    static void Focus(IntPtr h)
    {
        if (IsIconic(h)) ShowWindow(h, SW_RESTORE);
        else if (!IsWindowVisible(h)) ShowWindow(h, SW_SHOW);
        if (GetForegroundWindow() == h) return;

        // Windows only lets the foreground process move focus. Sharing input state with the current
        // foreground thread is the usual way around that.
        IntPtr fg = GetForegroundWindow();
        uint ignored;
        uint fgThread = GetWindowThreadProcessId(fg, out ignored);
        uint me = GetCurrentThreadId();
        AttachThreadInput(me, fgThread, true);
        BringWindowToTop(h);
        SetForegroundWindow(h);
        AttachThreadInput(me, fgThread, false);
        if (GetForegroundWindow() == h) return;

        // Last resort: a synthetic Alt tap lets this process take focus.
        keybd_event(0x12, 0, 0, UIntPtr.Zero);
        keybd_event(0x12, 0, 2, UIntPtr.Zero);
        SetForegroundWindow(h);
    }

    // The browser's name as it ends a window title, e.g. "Microsoft Edge", and "Brave" for "Brave Browser".
    static string[] Suffixes(string exe)
    {
        string product = "";
        try { product = FileVersionInfo.GetVersionInfo(exe).ProductName ?? ""; } catch (Exception) { }
        var list = new List<string>();
        if (product.Length > 0) list.Add(product);
        const string browser = " Browser";
        if (product.EndsWith(browser, StringComparison.OrdinalIgnoreCase))
        {
            list.Add(product.Substring(0, product.Length - browser.Length));
        }
        return list.ToArray();
    }

    static bool EndsWithAny(string title, string[] suffixes)
    {
        foreach (string s in suffixes)
        {
            if (s.Length > 0 && title.EndsWith(s, StringComparison.OrdinalIgnoreCase)) return true;
        }
        return false;
    }

    static bool ProcessNameIs(uint pid, string procName)
    {
        try
        {
            return string.Equals(Process.GetProcessById((int)pid).ProcessName, procName, StringComparison.OrdinalIgnoreCase);
        }
        catch (ArgumentException)
        {
            return false;
        }
    }

    static string ClassName(IntPtr h)
    {
        var sb = new StringBuilder(256);
        GetClassName(h, sb, sb.Capacity);
        return sb.ToString();
    }

    static string Title(IntPtr h)
    {
        var sb = new StringBuilder(512);
        GetWindowText(h, sb, sb.Capacity);
        return sb.ToString();
    }
}
