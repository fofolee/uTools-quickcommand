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
    [StructLayout(LayoutKind.Sequential)]
    struct LastInput { public uint Size, Time; }
    [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LastInput input);
    // Console.IsOutputRedirected is unavailable on .NET 3.5/4.0.
    [DllImport("kernel32.dll")] static extern IntPtr GetStdHandle(int handle);
    [DllImport("kernel32.dll")] static extern uint GetFileType(IntPtr handle);
    const int StdOutput = -11;
    const uint FileTypePipe = 3;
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

    static void Click(bool right, string app, int pid, System.Drawing.Point p)
    {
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

    static AutomationElement TextField(int pid, AutomationElement expected, System.Drawing.Point? point, out string text)
    {
        text = null;
        var el = AutomationElement.FocusedElement;
        if (el == null || el.Current.ProcessId != pid ||
            el.Current.ControlType != ControlType.Edit || !el.Current.HasKeyboardFocus) return null;
        if (expected != null && !Automation.Compare(expected, el)) return null;
        if (point.HasValue && !el.Current.BoundingRectangle.Contains(point.Value.X, point.Value.Y)) return null;
        if (el.Current.IsPassword || System.Text.RegularExpressions.Regex.IsMatch(el.Current.Name + " " + el.Current.AutomationId,
            "password|passcode|otp|token|secret|credit.card|验证码|密码", System.Text.RegularExpressions.RegexOptions.IgnoreCase)) return el; // null text marks a protected field.
        object pattern;
        if (!el.TryGetCurrentPattern(ValuePattern.Pattern, out pattern)) return null;
        var value = ((ValuePattern)pattern).Current;
        if (value.IsReadOnly) return null;
        text = value.Value;
        return text != null && text.Length <= 4096 ? el : null;
    }

    // Only observe the selected edit control. UIA callbacks can arrive on another
    // thread, so they only request a read; never use the event's raw value.
    sealed class TextTracker
    {
        AutomationElement field;
        System.Drawing.Point? point;
        readonly AutomationPropertyChangedEventHandler changed;
        bool subscribed, waitingForClear;
        int dirty, fieldId;
        string previous = "";
        long armUntil, nextRead, activeUntil, lostAt = -1;
        LastInput input = new LastInput { Size = (uint)Marshal.SizeOf(typeof(LastInput)) };

        public TextTracker()
        {
            changed = delegate { Interlocked.Exchange(ref dirty, 1); };
        }

        public bool Tracking { get { return field != null; } }

        public void Reset()
        {
            if (subscribed)
            {
                try { Automation.RemoveAutomationPropertyChangedEventHandler(field, changed); }
                catch (Exception) { } // The window may already have closed.
                subscribed = false;
            }
            field = null;
            point = null;
            previous = "";
            armUntil = nextRead = activeUntil = 0;
            lostAt = -1;
            Interlocked.Exchange(ref dirty, 0);
        }

        public void Arm(long now, System.Drawing.Point? click)
        {
            point = click;
            armUntil = now + 3000;
            nextRead = now + (click.HasValue ? 0 : 45);
        }

        public void Sample(IntPtr window, int pid, long now, bool flush)
        {
            if (field == null && (now >= armUntil || flush)) return;
            // Any input activity (including normal keys, paste and modifiers)
            // accelerates sampling without storing individual keystrokes.
            uint last = input.Time;
            if (GetLastInputInfo(ref input) && last != input.Time)
            {
                activeUntil = now + 250;
                if (field != null) nextRead = Math.Min(nextRead, now + 12);
            }
            bool notified = Interlocked.Exchange(ref dirty, 0) != 0;
            if (!flush && now < nextRead && !notified) return;
            nextRead = now + (field == null || now < activeUntil ? 35 : 150);
            try
            {
                string value;
                var focused = TextField(pid, field, point, out value);
                if (GetForegroundWindow() != window) { Reset(); return; }
                if (focused == null)
                {
                    if (lostAt < 0) lostAt = now;
                    if (field != null && now - lostAt > 500) Reset();
                    return;
                }
                lostAt = -1;
                if (value == null)
                {
                    Reset();
                    Emit(new { kind = "manual" });
                    return;
                }
                if (field == null)
                {
                    field = focused;
                    point = null;
                    armUntil = 0;
                    fieldId++;
                    waitingForClear = value.Length != 0;
                    try
                    {
                        Automation.AddAutomationPropertyChangedEventHandler(field, TreeScope.Element,
                            changed, ValuePattern.ValueProperty, AutomationElement.HasKeyboardFocusProperty);
                        subscribed = true;
                    }
                    catch (Exception) { } // Some providers only support polling.
                    return;
                }
                if (waitingForClear) { waitingForClear = value.Length != 0; return; }
                if (previous == value) return;
                previous = value;
                Emit(new { kind = "text", selector = "field" + fieldId, value });
            }
            catch (ElementNotAvailableException) { Reset(); }
            catch (InvalidOperationException) { Reset(); }
            catch (COMException) { Reset(); }
        }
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
        var tracker = new TextTracker();
        while (!parent.HasExited)
        {
            var handle = GetForegroundWindow();
            bool changed = handle != last;
            last = handle;
            if (changed) { tracker.Reset(); app = Owner(handle, out pid); }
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
                    var point = Cursor.Position;
                    tracker.Sample(handle, pid, time.ElapsedMilliseconds, true);
                    tracker.Reset();
                    if (textEnabled && key == Keys.LButton)
                    {
                        tracker.Arm(time.ElapsedMilliseconds, point);
                    }
                    Click(key == Keys.RButton, app, pid, point);
                }
            if (!skip) tracker.Sample(handle, pid, time.ElapsedMilliseconds, false);
            // Drain skipped events too so a shortcut in uTools cannot leak into the next window.
            foreach (var key in allowed)
            {
                if (Pressed(key, previous, current) && !skip &&
                    (mods.Contains("control") || Array.IndexOf(navigation, key) >= 0))
                {
                    if (key == Keys.Tab || key == Keys.Enter || key == Keys.Escape)
                    {
                        tracker.Sample(handle, pid, time.ElapsedMilliseconds, true);
                        tracker.Reset();
                        if (textEnabled && key == Keys.Tab) tracker.Arm(time.ElapsedMilliseconds, null);
                    }
                    else if (tracker.Tracking)
                    {
                        if (!mods.Contains("control") || (key != Keys.C && key != Keys.F && key != Keys.S)) continue;
                        tracker.Sample(handle, pid, time.ElapsedMilliseconds, true);
                        tracker.Reset();
                    }
                    Emit(new { kind = "key", key = key == Keys.Enter ? "enter" : key.ToString().ToLowerInvariant(), mods });
                }
            }
            var swap = previous;
            previous = current;
            current = swap;
            Thread.Sleep(skip ? 20 : 8);
        }
        tracker.Reset();
    }

    static int Main(string[] args)
    {
        Console.OutputEncoding = new UTF8Encoding(false);
        try
        {
            if ((args.Length == 2 || args.Length == 3) && args[0] == "record" &&
                GetFileType(GetStdHandle(StdOutput)) == FileTypePipe)
                using (var parent = Process.GetProcessById(Int32.Parse(args[1]))) Record(parent, args.Length == 3 && args[2] == "text");
            else return 1;
            return 0;
        }
        catch (Exception e) { Console.Error.WriteLine(e.Message); return 1; }
    }
}
