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

    static object Click(bool right, string app, int pid, System.Drawing.Point p)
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
                    return new { kind = "control", app, selector = el.Current.AutomationId };
                }
            }
            catch (ElementNotAvailableException) {}
            catch (InvalidOperationException) {}
            catch (COMException) {}
        }
        return new { kind = "mouse", button = right ? "RightClick" : "Click", x = p.X, y = p.Y };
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

    // Only active for the lifetime of the visible recording session. Raw keyboard
    // packets provide release pulses, never character data or a history of keys.
    sealed class InputSignals : NativeWindow, IDisposable
    {
        [StructLayout(LayoutKind.Sequential)]
        struct Device { public ushort Page, Usage; public uint Flags; public IntPtr Target; }
        [DllImport("user32.dll")]
        static extern bool RegisterRawInputDevices(Device[] devices, uint count, uint size);
        [DllImport("user32.dll")]
        static extern uint GetRawInputData(IntPtr packet, uint command, [Out] byte[] data, ref uint size, uint header);
        readonly byte[] packet = new byte[64];
        public int Releases;
        public readonly Queue<object> Wheels = new Queue<object>();
        public string App;
        public IntPtr Window;

        public InputSignals()
        {
            CreateHandle(new CreateParams { Parent = new IntPtr(-3) });
            var devices = new[] {
                new Device { Page = 1, Usage = 6, Flags = 0x100, Target = Handle },
                new Device { Page = 1, Usage = 2, Flags = 0x100, Target = Handle }
            };
            if (!RegisterRawInputDevices(devices, 2, (uint)Marshal.SizeOf(typeof(Device))))
                Emit(new { kind = "notice", message = "无法接收底层输入事件，已回退轮询。滚轮录制不可用。" });
        }

        protected override void WndProc(ref Message m)
        {
            if (m.Msg == 0x00FF && Window != IntPtr.Zero && Window == GetForegroundWindow())
            {
                int header = 8 + IntPtr.Size * 2;
                uint size = (uint)packet.Length;
                uint read = GetRawInputData(m.LParam, 0x10000003, packet, ref size, (uint)header);
                if (read != uint.MaxValue && read >= header + 8)
                {
                    int type = BitConverter.ToInt32(packet, 0);
                    if (type == 1)
                    {
                        if ((packet[header + 2] & 1) != 0) Releases++; // RI_KEY_BREAK
                    }
                    else if (type == 0)
                    {
                        int flags = BitConverter.ToUInt16(packet, header + 4);
                        if ((flags & 0x2AA) != 0) Releases++; // mouse button up
                        if ((flags & 0xC00) != 0)
                        {
                            int delta = BitConverter.ToInt16(packet, header + 6);
                            var point = Cursor.Position;
                            Wheels.Enqueue(new { kind = "wheel", app = App, x = point.X, y = point.Y,
                                dx = (flags & 0x800) != 0 ? delta : 0, dy = (flags & 0x400) != 0 ? delta : 0 });
                        }
                    }
                }
                Array.Clear(packet, 0, packet.Length);
            }
            base.WndProc(ref m);
        }
        public void Dispose() { DestroyHandle(); }
    }

    sealed class MousePress
    {
        readonly List<int[]> path = new List<int[]>();
        readonly long start;
        readonly object click;
        readonly string app;

        public MousePress(string owner, int pid, System.Drawing.Point point, long now)
        {
            start = now;
            app = owner;
            click = Click(false, owner, pid, point);
            path.Add(new[] { point.X, point.Y, 0 });
        }
        public void Move(System.Drawing.Point point, long now, bool finish)
        {
            int elapsed = (int)Math.Min(55000, now - start);
            var last = path[path.Count - 1];
            if (path.Count == 1 && Math.Abs(point.X - last[0]) < 4 && Math.Abs(point.Y - last[1]) < 4) return;
            if (!finish && (elapsed - last[2] < 15 || path.Count >= 999 ||
                (point.X == last[0] && point.Y == last[1]))) return;
            path.Add(new[] { point.X, point.Y, elapsed });
        }
        public bool Finish()
        {
            if (path.Count == 1) Emit(click);
            else Emit(new { kind = "drag", app, path });
            return path.Count > 1;
        }
    }

    // Only observe the selected edit control. UIA callbacks can arrive on another
    // thread, so they only request a read; never use the event's raw value.
    sealed class TextTracker
    {
        AutomationElement field;
        System.Drawing.Point? point;
        readonly AutomationPropertyChangedEventHandler changed;
        bool subscribed, waitingForClear, autoFocus;
        int dirty, fieldId, retry;
        static readonly int[] Delays = { 30, 80, 150, 300 };
        long releasedAt = -1, enterUntil;
        bool pendingEnter;
        public bool PendingEnter { get { return pendingEnter; } }
        public void BeginEnter(long now)
        {
            pendingEnter = true;
            enterUntil = now + 2000;
        }

        public void Release(IntPtr window, int pid, long now)
        {
            // A slow web view can expose its focused edit after the original
            // click probe expired. Retry only at the selected location.
            if (field == null && now >= armUntil)
            {
                if (!point.HasValue) return;
                armUntil = now + 320;
            }
            releasedAt = now;
            retry = 0;
            activeUntil = now + 320;
            nextRead = 0;
            Sample(window, pid, now, false);
        }

        public void Tick(IntPtr window, int pid, long now)
        {
            if (releasedAt >= 0 && retry < Delays.Length && now - releasedAt >= Delays[retry])
            {
                nextRead = 0;
                retry++;
            }
            if (pendingEnter && !Down(Keys.Enter)) enterUntil = Math.Min(enterUntil, now + 320);
            Sample(window, pid, now, pendingEnter && now >= enterUntil);
            if (pendingEnter && now >= enterUntil) Reset();
        }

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
            if (pendingEnter) Emit(new { kind = "key", key = "enter", mods = new string[0] });
            pendingEnter = false;
            releasedAt = -1;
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
            autoFocus = !click.HasValue;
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
                // Auto-focus must never import pre-existing content or add a
                // password step merely because a window became active.
                if (field == null && autoFocus && value != "") return;
                if (value == null)
                {
                    Reset();
                    Emit(new { kind = "manual" });
                    return;
                }
                if (field == null)
                {
                    field = focused;
                    autoFocus = false;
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
                if (pendingEnter)
                {
                    // A cleared field indicates submission, not an empty replacement.
                    if (value.Length == 0) return;
                    if (!value.EndsWith("\n") && !value.EndsWith("\r")) pendingEnter = false;
                }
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
        using (var signals = new InputSignals())
            RecordLoop(parent, textEnabled, signals);
    }

    static void RecordLoop(Process parent, bool textEnabled, InputSignals signals)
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
        MousePress press = null;
        while (!parent.HasExited)
        {
            var handle = GetForegroundWindow();
            bool changed = handle != last;
            last = handle;
            if (changed)
            {
                if (press != null) { press.Finish(); press = null; }
                tracker.Reset();
                app = Owner(handle, out pid);
            }
            bool skip = app.Length == 0 || app.IndexOf("utools", StringComparison.OrdinalIgnoreCase) >= 0;
            if (changed && !skip)
            {
                Emit(new { kind = "focus", app, windowId = handle.ToInt64() });
                if (textEnabled) tracker.Arm(time.ElapsedMilliseconds, null);
            }
            signals.Window = skip ? IntPtr.Zero : handle;
            signals.App = app;
            Application.DoEvents();
            if (GetForegroundWindow() != handle)
            {
                signals.Releases = 0;
                signals.Wheels.Clear();
                continue;
            }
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
                    if (press != null) { press.Finish(); press = null; }
                    if (textEnabled && key == Keys.LButton)
                    {
                        tracker.Arm(time.ElapsedMilliseconds, point);
                    }
                    if (key == Keys.LButton) press = new MousePress(app, pid, point, time.ElapsedMilliseconds);
                    else Emit(Click(true, app, pid, point));
                }
            if (press != null)
            {
                bool up = !current.Contains(Keys.LButton);
                press.Move(Cursor.Position, time.ElapsedMilliseconds, up);
                if (up)
                {
                    if (press.Finish()) tracker.Reset();
                    press = null;
                }
            }
            while (signals.Wheels.Count != 0) Emit(signals.Wheels.Dequeue());
            // Drain skipped events too so a shortcut in uTools cannot leak into the next window.
            foreach (var key in allowed)
            {
                if (Pressed(key, previous, current) && !skip &&
                    (mods.Contains("control") || Array.IndexOf(navigation, key) >= 0))
                {
                    if (tracker.PendingEnter)
                    {
                        tracker.Sample(handle, pid, time.ElapsedMilliseconds, true);
                        if (tracker.PendingEnter) tracker.Reset();
                    }
                    if (key == Keys.Enter && mods.Count == 0 && tracker.Tracking)
                    {
                        tracker.BeginEnter(time.ElapsedMilliseconds);
                        continue;
                    }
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
            if (!skip && textEnabled && press == null)
            {
                for (int i = 0; i < signals.Releases; i++)
                    tracker.Release(handle, pid, time.ElapsedMilliseconds);
                tracker.Tick(handle, pid, time.ElapsedMilliseconds);
            }
            signals.Releases = 0;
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
