using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Automation;
using System.Windows.Forms;

// Started by the visible recorder only. Text capture requires opt-in and a focused, initially empty edit control.
class Recorder
{
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out int pid);
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(Keys key);
    static readonly JavaScriptSerializer Json = new JavaScriptSerializer();

    static string Owner(IntPtr window, out int pid)
    {
        GetWindowThreadProcessId(window, out pid);
        if (pid == 0) return "";
        try { using (var process = Process.GetProcessById(pid)) return process.ProcessName; }
        catch (ArgumentException) { return ""; }
        catch (InvalidOperationException) { return ""; }
    }

    static void Replay(string app, string id, string selector)
    {
        int pid;
        if (String.IsNullOrEmpty(app)) throw new Exception("缺少目标应用");
        if (selector.Length > 0)
        {
            var handle = GetForegroundWindow();
            if (Owner(handle, out pid) != app) throw new Exception("当前应用与录制目标不匹配");
            var window = AutomationElement.FromHandle(handle);
            var targets = window.FindAll(TreeScope.Descendants,
                new PropertyCondition(AutomationElement.AutomationIdProperty, selector));
            if (targets.Count != 1 || targets[0].Current.IsPassword || targets[0].Current.ProcessId != pid)
                throw new Exception("无法唯一定位目标控件");
            ((InvokePattern)targets[0].GetCurrentPattern(InvokePattern.Pattern)).Invoke();
            return;
        }
        long number;
        var target = Int64.TryParse(id, out number) ? new IntPtr(number) : IntPtr.Zero;
        if (Owner(target, out pid) != app)
        {
            target = IntPtr.Zero;
            foreach (var process in Process.GetProcessesByName(app))
            using (process)
            {
                if (process.MainWindowHandle == IntPtr.Zero) continue;
                if (target != IntPtr.Zero) throw new Exception("有多个同名窗口，请重新录制");
                target = process.MainWindowHandle;
            }
        }
        if (target == IntPtr.Zero || !SetForegroundWindow(target)) throw new Exception("无法激活录制窗口");
        Thread.Sleep(250);
    }

    static void Emit(object action) { Console.WriteLine(Json.Serialize(action)); }

    static void Click(bool right, string app, int pid)
    {
        var p = Cursor.Position;
        if (!right)
        {
            try
            {
                var el = AutomationElement.FromPoint(new System.Windows.Point(p.X, p.Y));
                object pattern;
                if (el.Current.ProcessId == pid && !el.Current.IsPassword &&
                    !String.IsNullOrEmpty(el.Current.AutomationId) &&
                    el.TryGetCurrentPattern(InvokePattern.Pattern, out pattern))
                {
                    Emit(new { kind = "control", app, selector = el.Current.AutomationId });
                    return;
                }
            }
            catch (ElementNotAvailableException) {}
            catch (InvalidOperationException) {}
            catch (COMException) {}
        }
        Emit(new { kind = "mouse", button = right ? "RightClick" : "Click", x = p.X, y = p.Y });
    }

    static bool Down(Keys key) { return GetAsyncKeyState(key) < 0; }

    static AutomationElement TextField(int pid, out string text)
    {
        text = null;
        var el = AutomationElement.FocusedElement;
        if (el == null || el.Current.ProcessId != pid ||
            el.Current.ControlType != ControlType.Edit || !el.Current.HasKeyboardFocus) return null;
        if (el.Current.IsPassword || System.Text.RegularExpressions.Regex.IsMatch(el.Current.Name + " " + el.Current.AutomationId,
            "password|passcode|otp|token|secret|credit.card|验证码|密码", System.Text.RegularExpressions.RegexOptions.IgnoreCase)) return el; // null text marks a protected field.
        object pattern;
        if (!el.TryGetCurrentPattern(ValuePattern.Pattern, out pattern)) return null;
        var value = ((ValuePattern)pattern).Current;
        if (value.IsReadOnly) return null;
        text = value.Value;
        return text != null && text.Length <= 4096 ? el : null;
    }

    static void Record(Process parent, bool textEnabled)
    {
        var navigation = new[] { Keys.Tab, Keys.Enter, Keys.Escape, Keys.Left, Keys.Up, Keys.Right, Keys.Down };
        var shortcuts = new[] { Keys.A, Keys.C, Keys.V, Keys.X, Keys.Z, Keys.S, Keys.F };
        var previous = new HashSet<Keys>();
        var time = Stopwatch.StartNew();
        IntPtr last = IntPtr.Zero;
        string app = "";
        int pid = 0;
        AutomationElement field = null;
        string previousText = "";
        int fieldId = 0;
        long armUntil = 0, nextRead = 0;
        while (!parent.HasExited)
        {
            var handle = GetForegroundWindow();
            bool changed = handle != last;
            last = handle;
            if (changed) { app = Owner(handle, out pid); field = null; armUntil = 0; }
            bool skip = app.Length == 0 || app.IndexOf("utools", StringComparison.OrdinalIgnoreCase) >= 0;
            if (changed && !skip) Emit(new { kind = "focus", app, windowId = handle.ToInt64() });
            var current = new HashSet<Keys>();
            var mods = new List<string>();
            if (Down(Keys.ControlKey)) mods.Add("control");
            if (Down(Keys.ShiftKey)) mods.Add("shift");
            if (Down(Keys.Menu)) mods.Add("alt");
            foreach (var key in new[] { Keys.LButton, Keys.RButton })
                if (GetAsyncKeyState(key) != 0 && current.Add(key) && !skip && !previous.Contains(key))
                {
                    field = null;
                    armUntil = textEnabled && key == Keys.LButton ? time.ElapsedMilliseconds + 600 : 0;
                    nextRead = time.ElapsedMilliseconds + 45;
                    Click(key == Keys.RButton, app, pid);
                }
            if (!skip)
            {
                long now = time.ElapsedMilliseconds;
                if ((field != null || now < armUntil) && now >= nextRead)
                {
                    nextRead = now + 70;
                    try
                    {
                        string text;
                        var focused = TextField(pid, out text);
                        if (field != null)
                        {
                            if (focused == null || text == null || !Automation.Compare(field, focused)) field = null;
                            else if (previousText != text)
                            {
                                previousText = text;
                                Emit(new { kind = "text", selector = "field" + fieldId, value = text });
                            }
                        }
                        else if (focused != null)
                        {
                            armUntil = 0;
                            if (text == null) Emit(new { kind = "manual" });
                            else if (text == "") { field = focused; fieldId++; previousText = ""; }
                        }
                    }
                    catch (Exception) { field = null; armUntil = 0; }
                }
                var allowed = new List<Keys>(navigation);
                if (mods.Contains("control")) allowed.AddRange(shortcuts);
                foreach (var key in allowed)
                    if (GetAsyncKeyState(key) != 0 && current.Add(key) && !previous.Contains(key))
                    {
                        if (key == Keys.Tab || key == Keys.Enter || key == Keys.Escape)
                        {
                            field = null;
                            armUntil = textEnabled && key == Keys.Tab ? now + 600 : 0;
                            nextRead = now + 60;
                        }
                        else if (field != null)
                        {
                            if (!mods.Contains("control") || (key != Keys.C && key != Keys.F && key != Keys.S)) continue;
                            field = null;
                        }
                        Emit(new { kind = "key", key = key == Keys.Enter ? "enter" : key.ToString().ToLowerInvariant(), mods });
                    }
            }
            previous = current;
            Thread.Sleep(16);
        }
    }

    static int Main(string[] args)
    {
        Console.OutputEncoding = new UTF8Encoding(false);
        try
        {
            if (args.Length == 4 && args[0] == "replay") Replay(args[1], args[2], args[3]);
            else if ((args.Length == 2 || args.Length == 3) && args[0] == "record" && Console.IsOutputRedirected)
                using (var parent = Process.GetProcessById(Int32.Parse(args[1]))) Record(parent, args.Length == 3 && args[2] == "text");
            else return 1;
            return 0;
        }
        catch (Exception e) { Console.Error.WriteLine(e.Message); return 1; }
    }
}
