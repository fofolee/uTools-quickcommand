import AppKit
import ApplicationServices

let navigation: [UInt16: String] = [
  36: "enter", 76: "enter", 48: "tab", 53: "escape", 123: "left", 124: "right", 125: "down",
  126: "up",
]
let shortcuts: [UInt16: String] = [0: "a", 6: "z", 7: "x", 8: "c", 9: "v", 1: "s", 3: "f"]
func allowedKey(_ code: UInt16, _ command: Bool) -> String? {
  navigation[code] ?? (command ? shortcuts[code] : nil)
}
func sensitive(_ text: String) -> Bool {
  text.range(
    of: "secure|password|passcode|otp|token|secret|credit.card|验证码|密码",
    options: [.regularExpression, .caseInsensitive]) != nil
}
func now() -> Double { ProcessInfo.processInfo.systemUptime }

// A single, visible recording session. Never serialize key characters or existing field contents.
final class Recorder {
  let text: Bool, elements: Bool
  var lastApp = "", windowID = 0, nextWindow = 0.0
  var cached: (point: CGPoint, time: Double, target: Dict?)?
  var tracking: AX?, inputTarget: Dict?, fieldID = 0, query = "", previous = ""
  var armed = 0.0, nextRead = 0.0
  init(_ args: [String]) {
    text = args.contains("text")
    elements = args.contains("elements")
  }
  func send(_ data: Dict) { do { try emit(data) } catch { exit(1) } }
  func reset() {
    tracking = nil
    inputTarget = nil
    armed = 0
    previous = ""
    cached = nil
    query = ""
  }
  func foreground() -> App? {
    guard let app = workspace.frontmostApplication, !app.id.isEmpty,
      !app.id.lowercased().contains("utools")
    else {
      lastApp = ""
      reset()
      return nil
    }
    let changed = app.id != lastApp
    if changed {
      reset()
      lastApp = app.id
    }
    if changed || now() >= nextWindow {
      nextWindow = now() + 0.25
      let id = visibleWindows(app.processIdentifier).first?["kCGWindowNumber"] as? Int ?? 0
      if changed
        || (id != 0 && id != windowID
          && (!elements || app.root.element("AXFocusedWindow")?.text("AXSubrole") != "AXUnknown"))
      {
        windowID = id
        cached = nil
        send(["kind": "focus", "app": app.id, "windowId": id])
      }
    }
    return app
  }
  func sample(_ app: App, clicked: AX? = nil) {
    guard text, tracking != nil || now() < armed, now() >= nextRead else { return }
    nextRead = now() + 0.07
    guard let el = app.root.element("AXFocusedUIElement"),
      ["AXTextField", "AXTextArea"].contains(el.role), el.pid == app.processIdentifier
    else {
      tracking = nil
      return
    }
    if let clicked = clicked, !CFEqual(clicked, el) { return }
    if let current = tracking, !CFEqual(current, el) {
      tracking = nil
      return
    }
    if sensitive(
      ["AXSubrole", "AXTitle", "AXDescription", "AXPlaceholderValue", "AXIdentifier"].map {
        el.text($0)
      }.joined(separator: " "))
    {
      armed = 0
      tracking = nil
      inputTarget = nil
      send(["kind": "manual"])
      return
    }
    var writable = DarwinBoolean(false)
    guard AXUIElementIsAttributeSettable(el, "AXValue" as CFString, &writable) == .success,
      writable.boolValue, let value = el.attr("AXValue") as? String, value.count <= 4096
    else {
      tracking = nil
      return
    }
    if tracking == nil {
      armed = 0
      if value.isEmpty {
        tracking = el
        fieldID += 1
        previous = ""
      }
    } else if value != previous {
      previous = value
      cached = nil
      var event: Dict = ["kind": "text", "selector": "field\(fieldID)", "value": value]
      if let target = inputTarget {
        event["target"] = target
        query = value
      }
      send(event)
    }
  }
  func tick() {
    guard let app = foreground() else { return }
    sample(app)
    // Resolve focus before an expensive element-tree traversal can stall sampling.
    if armed > now() || (tracking != nil && previous.isEmpty) { return }
    guard elements, let point = CGEvent(source: nil)?.location else { return }
    // Do not traverse the entire AX tree while the pointer is still moving.
    if let old = cached, old.point == point, now() - old.time < 0.45 { return }
    if let old = cached, now() - old.time < 0.08 { return }
    // Resolve a transient menu or row before a click can destroy it.
    cached = (point, now(), inspect(app, point, query))
  }
  func handle(_ event: NSEvent) {
    guard let app = foreground() else { return }
    if event.type == .keyDown {
      let flags = event.modifierFlags
      guard !event.isARepeat, let key = allowedKey(event.keyCode, flags.contains(.command)) else {
        return
      }
      if ["enter", "tab", "escape"].contains(key) {
        nextRead = 0
        sample(app)
        reset()
        if text && key == "tab" {
          armed = now() + 0.6
          nextRead = now() + 0.05
        }
      } else if tracking != nil {
        guard flags.contains(.command), ["c", "f", "s"].contains(key) else { return }
        reset()
      }
      let pairs: [(NSEvent.ModifierFlags, String)] = [
        (.command, "command"), (.shift, "shift"), (.option, "alt"), (.control, "control"),
      ]
      send(["kind": "key", "key": key, "mods": pairs.filter { flags.contains($0.0) }.map { $0.1 }])
      return
    }
    guard let point = event.cgEvent?.location else { return }
    if tracking != nil {
      nextRead = 0
      sample(app)
    }
    let right = event.type == .rightMouseDown
    var target: Dict?
    if elements && !right {
      if let old = cached, abs(old.point.x - point.x) < 3, abs(old.point.y - point.y) < 3,
        now() - old.time < 0.8
      {
        target = old.target
      }
      if target == nil { target = inspect(app, point, query) }
      if target?.yes("filtered") == true { target?["source"] = "field\(fieldID)" }
    }
    reset()
    if let target = target, target.str("op") == "fillInput" {
      inputTarget = target
    } else if let target = target {
      send(["kind": "element", "target": target])
      return
    } else if !right, let el = hit(point), el.pid == app.processIdentifier, el.role == "AXButton",
      !el.text("AXIdentifier").isEmpty
    {
      send(["kind": "control", "app": app.id, "selector": el.text("AXIdentifier")])
      return
    }
    if text && !right {
      armed = now() + 0.6
      nextRead = now() + 0.045
    }
    send([
      "kind": "mouse", "button": right ? "RightClick" : "Click", "x": Int(point.x.rounded()),
      "y": Int(point.y.rounded()), "inputTarget": inputTarget != nil,
    ])
    // Establish the empty-field baseline on mouse down when focus is already
    // available. Otherwise let the short polling window handle deferred focus.
    if text && !right,
      let clicked = hit(point)?.chain().first(where: {
        ["AXTextField", "AXTextArea"].contains($0.role)
      })
    {
      nextRead = 0
      sample(app, clicked: clicked)
    }
  }
}
func record(_ args: [String]) throws {
  guard args.count >= 3, let parent = Int32(args[2]), parent > 1, parent == getppid() else {
    throw Failure("录制窗口已关闭")
  }
  try requireAX()
  guard CGPreflightListenEventAccess() else { throw Failure("请在系统设置 → 隐私与安全性 → 输入监控中允许 uTools") }
  _ = NSApplication.shared
  let session = Recorder(args)
  guard
    let monitor = NSEvent.addGlobalMonitorForEvents(
      matching: [.leftMouseDown, .rightMouseDown, .keyDown], handler: { session.handle($0) })
  else { throw Failure("无法启动系统录制，请检查权限") }
  defer { NSEvent.removeMonitor(monitor) }
  try emit(["kind": "ready"])
  while getppid() == parent {
    autoreleasepool {
      if let event = NSApp.nextEvent(
        matching: .any, until: Date(timeIntervalSinceNow: 0.025), inMode: .default, dequeue: true)
      {
        NSApp.sendEvent(event)
      }
      session.tick()
    }
  }
}
