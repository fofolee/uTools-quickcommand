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

    // The low bit can remain set after a short tap. Keep only held keys in
    // previous, otherwise two quick clicks in adjacent frames collapse into one.
    static bool Pressed(Keys key, HashSet<Keys> previous, HashSet<Keys> current)
    {
        short state = GetAsyncKeyState(key);
        if (state < 0) current.Add(key);
        return state != 0 && !previous.Contains(key);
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
        var buttons = new[] { Keys.LButton, Keys.RButton };
        var allowed = new List<Keys>(navigation);
        allowed.AddRange(shortcuts);
        var previous = new HashSet<Keys>();
        var current = new HashSet<Keys>();
        var mods = new List<string>(3);
        foreach (var key in buttons) if (Down(key)) previous.Add(key);
        foreach (var key in allowed) if (Down(key)) previous.Add(key);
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
            current.Clear();
            mods.Clear();
            if (Down(Keys.ControlKey)) mods.Add("control");
            if (Down(Keys.ShiftKey)) mods.Add("shift");
            if (Down(Keys.Menu)) mods.Add("alt");
            foreach (var key in buttons)
                if (Pressed(key, previous, current) && !skip)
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
            }
            // Drain skipped events too so a shortcut in uTools cannot leak into the next window.
            foreach (var key in allowed)
            {
                if (Pressed(key, previous, current) && !skip &&
                    (mods.Contains("control") || Array.IndexOf(navigation, key) >= 0))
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
            var swap = previous;
            previous = current;
            current = swap;
            Thread.Sleep(skip ? 20 : 8);
        }
    }

    static int Main(string[] args)
    {
        Console.OutputEncoding = new UTF8Encoding(false);
        try
        {
            if ((args.Length == 2 || args.Length == 3) && args[0] == "record" && Console.IsOutputRedirected)
                using (var parent = Process.GetProcessById(Int32.Parse(args[1]))) Record(parent, args.Length == 3 && args[2] == "text");
            else return 1;
            return 0;
        }
        catch (Exception e) { Console.Error.WriteLine(e.Message); return 1; }
    }
}
