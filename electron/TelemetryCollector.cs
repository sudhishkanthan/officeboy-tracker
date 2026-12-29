using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace OfficeBoyTracker.Telemetry
{
    class Program
    {
        private const int WH_MOUSE_LL = 14;
        private const int WH_KEYBOARD_LL = 13;

        private const int WM_LBUTTONDOWN = 0x0201;
        private const int WM_RBUTTONDOWN = 0x0204;
        private const int WM_MBUTTONDOWN = 0x0207;
        private const int WM_KEYDOWN = 0x0100;
        private const int WM_SYSKEYDOWN = 0x0104;

        private delegate IntPtr LowLevelProc(int nCode, IntPtr wParam, IntPtr lParam);

        [DllImport("user32.dll", CharSet = CharSet.Auto, SetLastError = true)]
        private static extern IntPtr SetWindowsHookEx(int idHook, LowLevelProc lpfn, IntPtr hMod, uint dwThreadId);

        [DllImport("user32.dll", CharSet = CharSet.Auto, SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool UnhookWindowsHookEx(IntPtr hhk);

        [DllImport("user32.dll", CharSet = CharSet.Auto, SetLastError = true)]
        private static extern IntPtr CallNextHookEx(IntPtr hhk, int nCode, IntPtr wParam, IntPtr lParam);

        [DllImport("kernel32.dll", CharSet = CharSet.Auto, SetLastError = true)]
        private static extern IntPtr GetModuleHandle(string lpModuleName);

        [DllImport("user32.dll")]
        private static extern IntPtr GetForegroundWindow();

        [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern int GetWindowTextW(IntPtr hWnd, StringBuilder text, int count);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);

        [StructLayout(LayoutKind.Sequential)]
        struct LASTINPUTINFO
        {
            public static readonly int SizeOf = Marshal.SizeOf(typeof(LASTINPUTINFO));
            [MarshalAs(UnmanagedType.U4)]
            public int cbSize;
            [MarshalAs(UnmanagedType.U4)]
            public int dwTime;
        }

        [DllImport("user32.dll")]
        static extern bool GetLastInputInfo(ref LASTINPUTINFO plii);

        [DllImport("user32.dll")]
        private static extern sbyte GetMessage(out MSG lpMsg, IntPtr hWnd, uint wMsgFilterMin, uint wMsgFilterMax);

        [DllImport("user32.dll")]
        private static extern bool TranslateMessage([In] ref MSG lpMsg);

        [DllImport("user32.dll")]
        private static extern IntPtr DispatchMessage([In] ref MSG lpMsg);

        [StructLayout(LayoutKind.Sequential)]
        private struct MSG
        {
            public IntPtr hwnd;
            public uint message;
            public IntPtr wParam;
            public IntPtr lParam;
            public uint time;
            public POINT pt;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct POINT
        {
            public int x;
            public int y;
        }

        private static int _clicks = 0;
        private static int _keys = 0;
        private static LowLevelProc _mouseProc;
        private static LowLevelProc _keyboardProc;
        private static IntPtr _mouseHook = IntPtr.Zero;
        private static IntPtr _keyboardHook = IntPtr.Zero;

        static void Main(string[] args)
        {
            Console.OutputEncoding = Encoding.UTF8;
            Console.WriteLine("{\"status\":\"started\"}");

            _mouseProc = HookCallbackMouse;
            _keyboardProc = HookCallbackKeyboard;

            using (Process curProcess = Process.GetCurrentProcess())
            using (ProcessModule curModule = curProcess.MainModule)
            {
                IntPtr hModule = GetModuleHandle(curModule.ModuleName);
                _mouseHook = SetWindowsHookEx(WH_MOUSE_LL, _mouseProc, hModule, 0);
                _keyboardHook = SetWindowsHookEx(WH_KEYBOARD_LL, _keyboardProc, hModule, 0);
            }

            // Reporting thread
            Thread reportThread = new Thread(() =>
            {
                while (true)
                {
                    Thread.Sleep(2000);
                    EmitTelemetry();
                }
            });
            reportThread.IsBackground = true;
            reportThread.Start();

            // Win32 message pump for hooks
            MSG msg;
            while (GetMessage(out msg, IntPtr.Zero, 0, 0) > 0)
            {
                TranslateMessage(ref msg);
                DispatchMessage(ref msg);
            }

            if (_mouseHook != IntPtr.Zero) UnhookWindowsHookEx(_mouseHook);
            if (_keyboardHook != IntPtr.Zero) UnhookWindowsHookEx(_keyboardHook);
        }

        private static IntPtr HookCallbackMouse(int nCode, IntPtr wParam, IntPtr lParam)
        {
            if (nCode >= 0)
            {
                int msg = wParam.ToInt32();
                if (msg == WM_LBUTTONDOWN || msg == WM_RBUTTONDOWN || msg == WM_MBUTTONDOWN)
                {
                    Interlocked.Increment(ref _clicks);
                }
            }
            return CallNextHookEx(_mouseHook, nCode, wParam, lParam);
        }

        private static IntPtr HookCallbackKeyboard(int nCode, IntPtr wParam, IntPtr lParam)
        {
            if (nCode >= 0)
            {
                int msg = wParam.ToInt32();
                if (msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN)
                {
                    Interlocked.Increment(ref _keys);
                }
            }
            return CallNextHookEx(_keyboardHook, nCode, wParam, lParam);
        }

        private static void EmitTelemetry()
        {
            int clicks = Interlocked.Exchange(ref _clicks, 0);
            int keys = Interlocked.Exchange(ref _keys, 0);

            string title = "";
            string procName = "Desktop Workplace";
            string exeName = "explorer.exe";

            try
            {
                IntPtr hwnd = GetForegroundWindow();
                if (hwnd != IntPtr.Zero)
                {
                    StringBuilder sb = new StringBuilder(512);
                    if (GetWindowTextW(hwnd, sb, sb.Capacity) > 0)
                    {
                        title = sb.ToString();
                    }

                    uint pid;
                    GetWindowThreadProcessId(hwnd, out pid);
                    if (pid > 0)
                    {
                        using (Process p = Process.GetProcessById((int)pid))
                        {
                            procName = p.ProcessName;
                            try
                            {
                                exeName = Path.GetFileName(p.MainModule.FileName);
                            }
                            catch
                            {
                                exeName = procName + ".exe";
                            }
                        }
                    }
                }
            }
            catch {}

            // Enumerate all running applications that have active user windows
            string openAppsJson = GetRunningApplicationsJson();

            // Calculate system idle seconds
            int idleSeconds = 0;
            LASTINPUTINFO lastInput = new LASTINPUTINFO();
            lastInput.cbSize = LASTINPUTINFO.SizeOf;
            if (GetLastInputInfo(ref lastInput))
            {
                int idleTicks = Environment.TickCount - lastInput.dwTime;
                idleSeconds = Math.Max(0, idleTicks / 1000);
            }

            string cleanTitle = EscapeJson(title);
            string cleanProc = EscapeJson(procName);
            string cleanExe = EscapeJson(exeName);

            Console.WriteLine(string.Format(
                "{{\"type\":\"telemetry\",\"clicks\":{0},\"keys\":{1},\"app\":\"{2}\",\"exe\":\"{3}\",\"title\":\"{4}\",\"idleSeconds\":{5},\"openApps\":{6}}}",
                clicks, keys, cleanProc, cleanExe, cleanTitle, idleSeconds, openAppsJson
            ));
        }

        private static string GetRunningApplicationsJson()
        {
            StringBuilder sb = new StringBuilder();
            sb.Append("[");
            bool first = true;
            try
            {
                Process[] processes = Process.GetProcesses();
                foreach (Process p in processes)
                {
                    try
                    {
                        if (p.MainWindowHandle != IntPtr.Zero && !string.IsNullOrEmpty(p.MainWindowTitle))
                        {
                            string pName = p.ProcessName;
                            string pExe = "";
                            try
                            {
                                pExe = Path.GetFileName(p.MainModule.FileName);
                            }
                            catch
                            {
                                pExe = pName + ".exe";
                            }
                            string pTitle = p.MainWindowTitle;

                            if (!first) sb.Append(",");
                            sb.Append(string.Format("{{\"app\":\"{0}\",\"exe\":\"{1}\",\"title\":\"{2}\"}}",
                                EscapeJson(pName), EscapeJson(pExe), EscapeJson(pTitle)));
                            first = false;
                        }
                    }
                    catch {}
                    finally
                    {
                        p.Dispose();
                    }
                }
            }
            catch {}
            sb.Append("]");
            return sb.ToString();
        }

        private static string EscapeJson(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            return s.Replace("\\", "\\\\")
                    .Replace("\"", "\\\"")
                    .Replace("\r", "")
                    .Replace("\n", " ")
                    .Replace("\t", " ");
        }
    }
}
