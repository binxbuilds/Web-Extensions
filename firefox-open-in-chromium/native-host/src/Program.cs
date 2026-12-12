// Open in Chromium Browser: the native helper for Firefox.
//
// Firefox starts this program when the add-on asks for something. It sends one request on standard
// input and reads one reply on standard output, using Firefox's native messaging format: a 4-byte
// little-endian length, then UTF-8 JSON.
//
// Run from a terminal:
//   oic-host.exe --check      lists the browsers found on this PC
//   oic-host.exe --selftest   runs the built-in checks (exit code 0 when they all pass)
//
// Built by install.ps1 with the C# compiler that comes with Windows. No other software is needed.

using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

internal static class Program
{
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool AttachConsole(int processId);

    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern IntPtr CreateFile(string name, uint access, uint share, IntPtr security, uint disposition, uint flags, IntPtr template);

    static int Main(string[] args)
    {
        foreach (string arg in args)
        {
            if (arg == "--check") return Browsers.PrintCheck(ConsoleWriter());
            if (arg == "--selftest") return SelfTest.Run(ConsoleWriter());
        }
        return Host.Serve(Console.OpenStandardInput(), Console.OpenStandardOutput());
    }

    // The helper is built as a windowless program, so for the terminal modes the output is sent
    // to the console that started it.
    static TextWriter ConsoleWriter()
    {
        if (Console.IsOutputRedirected) return Console.Out;
        if (!AttachConsole(-1)) return Console.Out;
        const uint GENERIC_WRITE = 0x40000000;
        const uint FILE_SHARE_WRITE = 0x2;
        const uint OPEN_EXISTING = 3;
        IntPtr handle = CreateFile("CONOUT$", GENERIC_WRITE, FILE_SHARE_WRITE, IntPtr.Zero, OPEN_EXISTING, 0, IntPtr.Zero);
        if (handle == new IntPtr(-1)) return Console.Out;
        var stream = new FileStream(new Microsoft.Win32.SafeHandles.SafeFileHandle(handle, true), FileAccess.Write);
        return new StreamWriter(stream, Encoding.UTF8) { AutoFlush = true };
    }
}
