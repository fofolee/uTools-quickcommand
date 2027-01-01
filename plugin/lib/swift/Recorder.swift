import AppKit
import ApplicationServices

let navigation: [UInt16: String] = [
  36: "enter", 76: "enter", 48: "tab", 53: "escape", 123: "left", 124: "right", 125: "down",
  126: "up",
]
let shortcuts: [UInt16: String] = [0: "a", 6: "z", 7: "x", 8: "c", 9: "v", 1: "s", 3: "f"]
let keyNames: [UInt16: String] = [
  0: "a", 1: "s", 2: "d", 3: "f", 4: "h", 5: "g", 6: "z", 7: "x", 8: "c", 9: "v",
  11: "b", 12: "q", 13: "w", 14: "e", 15: "r", 16: "y", 17: "t",
  18: "1", 19: "2", 20: "3", 21: "4", 22: "6", 23: "5", 24: "=", 25: "9",
  26: "7", 27: "-", 28: "8", 29: "0", 30: "]", 31: "o", 32: "u", 33: "[",
  34: "i", 35: "p", 36: "Enter", 37: "l", 38: "j", 39: "'", 40: "k", 41: ";",
  42: "\\", 43: ",", 44: "/", 45: "n", 46: "m", 47: ".", 48: "Tab", 49: "Space",
  50: "`", 51: "Backspace", 53: "Esc", 65: ".", 67: "*", 69: "+", 71: "Clear",
  75: "/", 76: "Enter", 78: "-", 81: "=", 82: "0", 83: "1", 84: "2", 85: "3",
  86: "4", 87: "5", 88: "6", 89: "7", 91: "8", 92: "9",
  96: "F5", 97: "F6", 98: "F7", 99: "F3", 100: "F8", 101: "F9", 103: "F11",
  105: "F13", 107: "F14", 109: "F10", 111: "F12", 113: "F15", 115: "Home",
  116: "PageUp", 117: "Delete", 118: "F4", 119: "End", 120: "F2", 121: "PageDown",
  122: "F1", 123: "Left", 124: "Right", 125: "Down", 126: "Up",
]
func keyLabel(_ code: UInt16, _ flags: CGEventFlags) -> String {
  guard let base = keyNames[code] else { return "Key(\(code))" }
  let upper = flags.contains(.maskShift) || flags.contains(.maskAlphaShift)
  if base.count == 1, base >= "a", base <= "z", upper {
    return base.uppercased()
  }
  return base
}
func allowedKey(_ code: UInt16, _ command: Bool) -> String? {
  navigation[code] ?? (command ? shortcuts[code] : nil)
}
// Capture virtual key codes and press/release edges directly from the low-level CGEvent tap
// so missing AX input can still report the full key sequence without logging or AI exposure.
private enum KeyboardSignal {
  case released(Bool, UInt16, String, Double)
  case typing(Double, UInt16, String)
  case editing(Double, UInt16, String)
  case panel
  case shortcut(String, [String], UInt16, String, Double)

  init?(_ type: CGEventType, _ event: CGEvent) {
    // Modifier releases arrive as flagsChanged, not keyUp. A focus check
    // on both edges also handles left and right modifiers held together.
    let time = now()
    if type == .flagsChanged {
      self = .released(false, 0, "", time)
      return
    }
    let code = UInt16(clamping: event.getIntegerValueField(.keyboardEventKeycode))
    let flags = event.flags
    let label = keyLabel(code, flags)
    if type == .keyUp {
      self = .released(navigation[code] == "enter", code, label, time)
      return
    }
    guard type == .keyDown, event.getIntegerValueField(.keyboardEventAutorepeat) == 0 else {
      return nil
    }
    let mods = flags.intersection([.maskControl, .maskAlternate, .maskCommand, .maskShift])
    if code == 17 && mods == [.maskControl, .maskAlternate] {
      self = .panel
    } else if let key = allowedKey(code, flags.contains(.maskCommand)) {
      let pairs: [(CGEventFlags, String)] = [
        (.maskCommand, "command"), (.maskShift, "shift"), (.maskAlternate, "alt"),
        (.maskControl, "control"),
      ]
      self = .shortcut(key, pairs.filter { flags.contains($0.0) }.map { $0.1 }, code, label, time)
    } else if flags.intersection([.maskCommand, .maskControl]).isEmpty {
      if [51, 117].contains(code) {
        self = .editing(time, code, label)
      } else if !flags.contains(.maskSecondaryFn) || keyNames[code] != nil {
        self = .typing(time, code, label)
      } else {
        return nil
      }
    } else {
      return nil
    }
  }
}
func sensitive(_ text: String) -> Bool {
  text.range(
    of: "secure|password|passcode|otp|token|secret|credit.card|验证码|密码",
    options: [.regularExpression, .caseInsensitive]) != nil
}
func now() -> Double { ProcessInfo.processInfo.systemUptime }
func captureClickSnapshot(_ point: CGPoint) -> String? {
  guard CGPreflightScreenCaptureAccess() else { return nil }
  let width: CGFloat = 180, height: CGFloat = 120
  let rect = CGRect(x: point.x - width / 2, y: point.y - height / 2, width: width, height: height)
  guard let image = try? capture(rect) else { return nil }
  let size = NSSize(width: width, height: height)
  let rep = NSBitmapImageRep(
    bitmapDataPlanes: nil, pixelsWide: Int(width), pixelsHigh: Int(height),
    bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
    colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)
  guard let bitmap = rep, let context = NSGraphicsContext(bitmapImageRep: bitmap) else { return nil }
  NSGraphicsContext.saveGraphicsState()
  NSGraphicsContext.current = context
  NSImage(cgImage: image, size: size).draw(in: NSRect(origin: .zero, size: size))
  NSColor.systemRed.withAlphaComponent(0.9).setStroke()
  let ring = NSBezierPath(ovalIn: NSRect(x: width / 2 - 8, y: height / 2 - 8, width: 16, height: 16))
  ring.lineWidth = 2
  ring.stroke()
  NSGraphicsContext.restoreGraphicsState()
  guard let jpeg = bitmap.representation(using: .jpeg, properties: [.compressionFactor: 0.65])
  else { return nil }
  return "data:image/jpeg;base64," + jpeg.base64EncodedString()
}

// A single, visible recording session. Never serialize key characters or existing field contents.
final class Recorder {
  let text: Bool, elements: Bool
  var lastApp = ""
  var focusOwner: AX?, clickPoint: CGPoint?
  var waitingForClear = false
  var cached: (point: CGPoint, time: Double, target: Dict?)?
  var tracking: AX?, emptyAtClick: AX?, inputTarget: Dict?, fieldID = 0, query = "", previous = ""
  var armed = 0.0, nextRead = 0.0
  var editingUntil = 0.0, lostFocusAt: Double?
  private var observer: AXObserver?
  private var press: RecordedPress?
  private var panelOpen = false
  private var promptApp: App?
  private var autoFocus = false
  private var waitingForTyping = false
  // 记录本次未读到文字时的按键序列（虚拟键码与按下/松开边沿），敏感字段或重置时立即清空。
  private var lastTypingAt: Double?
  private var typingCount = 0
  private var firstKey: (code: UInt16, label: String)?
  private var firstKeyEvents: [Dict] = []
  private var pressedKeys: [String] = []
  private var keyEvents: [Dict] = []
  private var placeholder = false
  private var protectedField = false
  private var receivedValue = false
  private var generation = 0
  private var retry = 0
  private var pendingReturn: Dict?
  private var returnDeadline = 0.0
  private var mayCommit = false
  private var returnValue = ""
  fileprivate var keyboardTap: CFMachPort?
  init(_ args: [String]) {
    text = args.contains("text")
    elements = args.contains("elements")
  }
  func send(_ data: Dict) {
    if let down = press, ["mouse", "element", "control"].contains(data.str("kind")) {
      down.click = data
      return
    }
    do { try emit(data) } catch { exit(1) }
  }
  func finishPress(_ event: NSEvent? = nil) {
    guard let down = press else { return }
    press = nil
    if let event = event, let drag = down.finish(event) {
      reset()
      send(drag)
    } else if let click = down.click {
      send(click)
    }
  }
  // 通知只唤醒采样。读取前仍要核实前台应用、焦点和敏感字段。
  private func observeValue(_ field: AX) {
    var source: AXObserver?
    guard
      AXObserverCreate(
        field.pid,
        { _, _, _, context in
          guard let context = context else { return }
          let session = Unmanaged<Recorder>.fromOpaque(context).takeUnretainedValue()
          session.nextRead = 0
        }, &source) == .success, let source = source,
      AXObserverAddNotification(
        source, field, kAXValueChangedNotification as CFString,
        Unmanaged.passUnretained(self).toOpaque()) == .success
    else { return }
    observer = source
    CFRunLoopAddSource(CFRunLoopGetMain(), AXObserverGetRunLoopSource(source), .commonModes)
  }
  private func stopObserving() {
    if let observer = observer {
      CFRunLoopRemoveSource(CFRunLoopGetMain(), AXObserverGetRunLoopSource(observer), .commonModes)
      self.observer = nil
    }
  }
  deinit { stopObserving() }
  private func finishReturn() {
    guard let action = pendingReturn else { return }
    pendingReturn = nil
    returnValue = ""
    mayCommit = false
    send(action)
  }
  func reset() {
    finishReturn()
    generation += 1
    stopObserving()
    lastTypingAt = nil
    typingCount = 0
    firstKey = nil
    firstKeyEvents = []
    pressedKeys = []
    keyEvents = []
    placeholder = false
    protectedField = false
    receivedValue = false
    autoFocus = false
    waitingForTyping = false
    editingUntil = 0
    lostFocusAt = nil
    tracking = nil
    emptyAtClick = nil
    focusOwner = nil
    clickPoint = nil
    waitingForClear = false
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
      finishPress()
      lastApp = ""
      reset()
      return nil
    }
    // 浏览器建议框、弹窗也会改变 CG 窗口号。录制只记录应用切换。
    if app.id != lastApp {
      reset()
      finishPress()
      lastApp = app.id
      // 新窗口或网页可能已经把焦点放在空输入框，不必再点一次。
      expectFocus()
      send(["kind": "focus", "app": app.id])
    }
    return app
  }
  private func expectFocus() {
    guard text else { return }
    autoFocus = true
    armed = now() + 3
    nextRead = 0
  }
  private func appendKeyEvent(_ code: UInt16, _ label: String, down: Bool) {
    guard keyEvents.count < 1024 else { return }
    keyEvents.append(["code": Int(code), "down": down, "key": label])
  }
  private func emitPlaceholder(_ app: App) {
    var payload: Dict = [
      "kind": "text", "app": app.id, "selector": "field\(fieldID)",
      "value": "", "missing": true, "typingCount": typingCount,
    ]
    if !pressedKeys.isEmpty { payload["keys"] = pressedKeys }
    if !keyEvents.isEmpty { payload["keyEvents"] = keyEvents }
    send(payload)
  }
  private func typing(_ app: App, at time: Double, code: UInt16, label: String, editing: Bool = false) {
    guard text, !protectedField else { return }
    // 旧的点击探测可能已过期。重新检查当前焦点，不猜测已有内容。
    if tracking == nil {
      if now() >= armed { expectFocus() }
      armed = now() + 1
      nextRead = 0
      sample(app)
    }
    guard !protectedField else { return }
    if editing && !placeholder && lastTypingAt == nil && tracking == nil { return }
    waitingForTyping = false
    nextRead = 0
    editingUntil = now() + 0.25
    defer { lastTypingAt = time }
    guard !receivedValue else { return }
    if !placeholder {
      guard let last = lastTypingAt, time - last < 3.0 else {
        firstKey = (code, label)
        firstKeyEvents = [["code": Int(code), "down": true, "key": label]]
        return
      }
      if tracking == nil { fieldID += 1 }
      if let first = firstKey {
        pressedKeys = [first.label]
        keyEvents = firstKeyEvents
        firstKey = nil
        firstKeyEvents = []
      }
      typingCount = pressedKeys.count
    }
    typingCount += 1
    if pressedKeys.count < 512 { pressedKeys.append(label) }
    appendKeyEvent(code, label, down: true)
    placeholder = true
    emitPlaceholder(app)
  }
  func sample(_ app: App, clicked: AX? = nil) {
    guard text, tracking != nil || now() < armed, now() >= nextRead else { return }
    nextRead = now() + (tracking == nil || now() < editingUntil ? 0.035 : 0.15)
    // 部分 WebView 的输入焦点只在宿主自己的渲染子进程内可见。
    let focused =
      focusOwner?.element("AXFocusedUIElement") ?? app.root.element("AXFocusedUIElement")
    guard let el = focused, ["AXTextField", "AXTextArea"].contains(el.role), owns(app, el)
    else {
      // 候选框可能暂时接管焦点。只允许原控件恢复，期间不读任何内容。
      if tracking != nil {
        if lostFocusAt == nil { lostFocusAt = now() }
        if let since = lostFocusAt, now() - since > 0.5 { reset() }
      }
      return
    }
    lostFocusAt = nil
    if tracking == nil, let point = clickPoint, el.frame?.contains(point) != true { return }
    if let clicked = clicked, !CFEqual(clicked, el) { return }
    if let current = tracking, !CFEqual(current, el) {
      reset()
      return
    }
    if el.secure
      || sensitive(
        [
          "AXSubrole", "AXTitle", "AXDescription", "AXPlaceholderValue", "AXIdentifier",
          "AXDOMIdentifier",
        ].map {
          el.text($0)
        }.joined(separator: " "))
    {
      if autoFocus && lastTypingAt == nil { return }
      let replaces = placeholder ? "field\(fieldID)" : ""
      reset()
      protectedField = true
      send(["kind": "manual", "replaces": replaces])
      return
    }
    if autoFocus && (el.attr("AXNumberOfCharacters") as? Int ?? 0) > 0 { return }
    // During composition AXValue may briefly be unavailable. Keep the
    // existing field identity for the retry window, never follow a new one.
    guard let value = el.attr("AXValue") as? String else {
      if tracking != nil && now() >= editingUntil && pendingReturn == nil { reset() }
      return
    }
    guard value.count <= 4096 else { reset(); return }
    if tracking == nil {
      if autoFocus && !value.isEmpty { return }
      waitingForTyping = autoFocus && lastTypingAt == nil
      autoFocus = false
      armed = 0
      tracking = el
      observeValue(el)
      if !placeholder { fieldID += 1 }
      previous = ""
      // 聚焦已有内容时仅等待用户清空，绝不把原内容发给录制面板。
      waitingForClear = !value.isEmpty && emptyAtClick != el
      emptyAtClick = nil
      if elements && inputTarget == nil,
        var fields = try? picked(app, el, "fillInput", "")
      {
        fields["op"] = "fillInput"
        inputTarget = fields
      }
    }
    // 自动聚焦后页面可能自行填充内容。未发生输入时不把这些值录入流程。
    if waitingForTyping {
      waitingForClear = !value.isEmpty
    } else if waitingForClear {
      waitingForClear = !value.isEmpty
    } else if value != previous {
      if pendingReturn != nil {
        // Submission can clear the field. Do not erase the recorded input.
        if value.isEmpty { return }
        if mayCommit && value != returnValue && !value.hasSuffix("\n") {
          // The IME committed the composition. Keep tracking this field so
          // continued typing updates the same action.
          pendingReturn = nil
          returnValue = ""
          mayCommit = false
          lastTypingAt = nil
        }
      }
      receivedValue = true
      placeholder = false
      previous = value
      cached = nil
      var event: Dict = [
        "kind": "text", "selector": "field\(fieldID)", "value": value, "app": app.id,
      ]
      if let target = inputTarget {
        event["target"] = target
        query = value
      }
      send(event)
    }
  }
  func tick() {
    if let app = promptApp {
      promptApp = nil
      guard app.isActive else { return }
      panelOpen = true
      defer { panelOpen = false }
      reset()
      do {
        if let value = try promptForText(app) {
          fieldID += 1
          send(["kind": "text", "app": app.id, "value": value, "selector": "panel\(fieldID)"])
        }
      } catch { send(["kind": "notice", "message": error.localizedDescription]) }
      return
    }
    guard !panelOpen, let app = foreground(), press == nil else { return }
    sample(app)
    if pendingReturn != nil && now() >= returnDeadline {
      nextRead = 0
      sample(app)
      if pendingReturn != nil { reset() }
    }
    // Resolve focus before an expensive element-tree traversal can stall sampling.
    if armed > now() || editingUntil > now() || (tracking != nil && previous.isEmpty) { return }
    guard elements, let point = CGEvent(source: nil)?.location else { return }
    // Do not traverse the entire AX tree while the pointer is still moving.
    if let old = cached, old.point == point, now() - old.time < 0.45 { return }
    if let old = cached, now() - old.time < 0.08 { return }
    // Resolve a transient menu or row before a click can destroy it.
    cached = (point, now(), inspect(app, point, query, hovering: true))
  }
  // The first read is independent for every release. Only delayed retries
  // are superseded by the next release in the same editing session.
  private func released(_ app: App, enter: Bool = false, code: UInt16 = 0, label: String = "") {
    guard text, !protectedField else { return }
    if !label.isEmpty && !receivedValue {
      if placeholder {
        appendKeyEvent(code, label, down: false)
      } else if let first = firstKey, first.code == code, firstKeyEvents.count < 4 {
        firstKeyEvents.append(["code": Int(code), "down": false, "key": label])
      }
    }
    if tracking == nil && now() >= armed { expectFocus() }
    if enter && pendingReturn != nil { returnDeadline = now() + 0.32 }
    nextRead = 0
    editingUntil = now() + 0.32
    let session = generation
    sample(app)
    guard generation == session else { return }
    retry += 1
    let ticket = retry
    for delay in [30, 80, 150, 300] {
      DispatchQueue.main.asyncAfter(deadline: .now() + .milliseconds(delay)) { [weak self] in
        guard let self = self, self.generation == session, self.retry == ticket,
          !self.panelOpen, !self.protectedField, app.isActive, self.press == nil
        else { return }
        self.nextRead = 0
        self.sample(app)
      }
    }
  }
  fileprivate func enqueue(_ signal: KeyboardSignal) {
    guard !panelOpen, let app = workspace.frontmostApplication,
      !app.id.isEmpty, !app.id.lowercased().contains("utools") else { return }
    DispatchQueue.main.async { [weak self] in
      guard let self = self, !self.panelOpen, app.isActive,
        self.foreground()?.processIdentifier == app.processIdentifier else { return }
      self.keyboard(signal, app)
    }
  }
  private func keyboard(_ signal: KeyboardSignal, _ app: App) {
    if case .released(let enter, let code, let label, _) = signal {
      released(app, enter: enter, code: code, label: label)
      return
    }
    // A second Enter is a separate action, even within the retry window.
    if pendingReturn != nil {
      nextRead = 0
      sample(app)
      if pendingReturn != nil { reset() }
    }
    switch signal {
    case .released: break
    case .panel:
      if text {
        finishPress()
        promptApp = app
      }
    case .typing(let time, let code, let label):
      typing(app, at: time, code: code, label: label)
    case .editing(let time, let code, let label):
      typing(app, at: time, code: code, label: label, editing: true)
    case .shortcut(let key, let mods, let code, let label, _):
      let action: Dict = ["kind": "key", "key": key, "mods": mods]
      if key == "enter" && text && !protectedField &&
        (tracking != nil || placeholder || lastTypingAt != nil) {
        if placeholder && !receivedValue {
          if pressedKeys.count < 512 { pressedKeys.append(label) }
          appendKeyEvent(code, label, down: true)
          emitPlaceholder(app)
        }
        pendingReturn = action
        returnValue = previous
        mayCommit = mods.isEmpty && lastTypingAt != nil && !waitingForClear
        returnDeadline = now() + 2 // fallback if the key-up is unavailable
        nextRead = 0
        sample(app)
        return
      }
      if mods.contains("command") && key == "v" { waitingForTyping = false }
      lastTypingAt = nil
      if ["enter", "tab", "escape"].contains(key) {
        nextRead = 0
        sample(app)
        reset()
        if text && key == "tab" { expectFocus() }
      } else if tracking != nil {
        guard mods.contains("command"), ["c", "f", "s"].contains(key) else { return }
        sample(app)
        reset()
      }
      send(action)
    }
  }
  func handle(_ event: NSEvent) {
    guard !panelOpen, let app = foreground() else { return }
    switch event.type {
    case .leftMouseDragged:
      press?.move(event)
      return
    case .leftMouseUp:
      finishPress(event)
      released(app)
      return
    case .rightMouseUp, .otherMouseUp:
      released(app)
      return
    case .scrollWheel:
      finishPress()
      if let wheel = wheelAction(app, event) {
        cached = nil
        send(wheel)
      }
      return
    case .leftMouseDown, .rightMouseDown: finishPress()
    default: break
    }
    guard let point = event.cgEvent?.location else { return }
    if tracking != nil {
      nextRead = 0
      sample(app)
    }
    // Keep a real Return ahead of the next click, even if it arrives
    // before the delayed checks have finished.
    finishReturn()
    let right = event.type == .rightMouseDown
    if !right { press = RecordedPress(app, event, point) }
    // 先确认点击时是否为空，避免遍历控件树期间输入的首批文字被当作原有内容。
    let raw = text && !right ? hit(point) : nil
    let clicked = raw?.chain().first(where: { $0.input })
    let wasEmpty =
      clicked.map {
        owns(app, $0) && ($0.attr("AXNumberOfCharacters") as? Int) == 0
      } ?? false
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
      expectFocus()
      return
    } else if elements && !right, let el = hit(point), el.pid == app.processIdentifier, el.role == "AXButton",
      !el.text("AXIdentifier").isEmpty
    {
      send(["kind": "control", "app": app.id, "selector": el.text("AXIdentifier")])
      return
    }
    if text && !right {
      clickPoint = point
      if wasEmpty { emptyAtClick = clicked }
      if let raw = raw, raw.pid != app.processIdentifier, owns(app, raw) {
        focusOwner = AXUIElementCreateApplication(raw.pid)
      }
      armed = now() + 3
      nextRead = 0
    }
    send([
      "kind": "mouse", "app": app.id, "button": right ? "RightClick" : "Click", "x": Int(point.x.rounded()),
      "y": Int(point.y.rounded()), "inputTarget": inputTarget != nil,
    ].merging(captureClickSnapshot(point).map { ["preview": $0] } ?? [:]) { a, _ in a })
    // Establish the empty-field baseline on mouse down when focus is already
    // available. Otherwise let the short polling window handle deferred focus.
    if let clicked = clicked {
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
  NSApp.setActivationPolicy(.accessory)
  NSApp.finishLaunching()
  let session = Recorder(args)
  let mask = CGEventMask(1 << CGEventType.keyDown.rawValue) |
    CGEventMask(1 << CGEventType.keyUp.rawValue) |
    CGEventMask(1 << CGEventType.flagsChanged.rawValue)
  let tapCallback: CGEventTapCallBack = { _, type, event, context in
    guard let context = context else { return nil }
    let recorder = Unmanaged<Recorder>.fromOpaque(context).takeUnretainedValue()
    if type == .tapDisabledByTimeout {
      if let tap = recorder.keyboardTap { CGEvent.tapEnable(tap: tap, enable: true) }
    } else if type == .tapDisabledByUserInput {
      recorder.send(["kind": "notice", "message": "系统已暂停键盘监听，请停止录制并检查输入监控权限。"])
    } else if let signal = KeyboardSignal(type, event) {
      recorder.enqueue(signal)
    }
    return nil
  }
  let userInfo = Unmanaged.passUnretained(session).toOpaque()
  // 使用会话级 listenOnly 钩子，避免非 root 进程挂载 HID 钩子时出现事件丢失或被系统静默限制。
  guard let tap = CGEvent.tapCreate(
    tap: .cgSessionEventTap, place: .headInsertEventTap, options: .listenOnly,
    eventsOfInterest: mask, callback: tapCallback, userInfo: userInfo
  ), let source = CFMachPortCreateRunLoopSource(nil, tap, 0)
  else { throw Failure("键盘监听启动失败，请检查 uTools 的输入监控权限") }
  session.keyboardTap = tap
  CFRunLoopAddSource(CFRunLoopGetMain(), source, .commonModes)
  CGEvent.tapEnable(tap: tap, enable: true)
  defer {
    CFRunLoopRemoveSource(CFRunLoopGetMain(), source, .commonModes)
    CFMachPortInvalidate(tap)
    session.keyboardTap = nil
  }
  guard
    let monitor = NSEvent.addGlobalMonitorForEvents(
      matching: [
        .leftMouseDown, .leftMouseUp, .leftMouseDragged, .rightMouseDown, .rightMouseUp,
        .otherMouseUp, .scrollWheel,
      ],
      handler: { session.handle($0) })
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
