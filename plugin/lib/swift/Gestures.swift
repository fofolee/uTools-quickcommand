import AppKit
import ApplicationServices

// 录制生成的输入节点使用键盘事件，网页可以收到自己的 input/change 事件。
func typeInApp(_ app: App, _ value: String, replacing field: AX? = nil) throws {
  func check() throws {
    try app.ensureFront()
    if let field = field {
      guard field.input, owns(app, field),
        AXUIElementCreateApplication(field.pid).element("AXFocusedUIElement") == field
          || field.flag("AXFocused")
      else { throw Failure("输入框已失去焦点，停止输入") }
    }
  }
  func key(_ code: CGKeyCode, _ flags: CGEventFlags, _ text: String = "") throws {
    try check()
    for down in [true, false] {
      guard let event = CGEvent(keyboardEventSource: nil, virtualKey: code, keyDown: down) else {
        throw Failure("无法创建键盘事件")
      }
      event.flags = flags
      if !text.isEmpty {
        let chars = Array(text.utf16)
        event.keyboardSetUnicodeString(stringLength: chars.count, unicodeString: chars)
      }
      event.post(tap: .cghidEventTap)
    }
    Thread.sleep(forTimeInterval: 0.012)
  }
  guard value.utf16.count <= 4096 else { throw Failure("模拟输入最多支持 4096 个 UTF-16 单元") }
  if let field = field, !field.text("AXValue").isEmpty {
    try check()
    var range = CFRange(location: 0, length: field.text("AXValue").utf16.count)
    if let selection = AXValueCreate(.cfRange, &range),
       AXUIElementSetAttributeValue(field, "AXSelectedTextRange" as CFString, selection) == .success {
      Thread.sleep(forTimeInterval: 0.03)
    } else {
      try key(0, .maskCommand)
    }
    if value.isEmpty { try key(51, []) }
  }
  for character in value {
    try key(0, [], String(character))
  }
}

func gesture(_ app: App, _ action: String, _ data: Dict) throws -> Bool {
  try app.ensureFront()
  if action == "typeText" {
    try typeInApp(app, data.str("value"))
    return true
  }
  func mouse(_ type: CGEventType, _ point: CGPoint) throws {
    guard
      let event = CGEvent(
        mouseEventSource: nil, mouseType: type, mouseCursorPosition: point, mouseButton: .left)
    else { throw Failure("无法创建鼠标事件") }
    event.post(tap: .cghidEventTap)
  }
  func position(_ p: CGPoint) throws {
    guard let target = hit(p), owns(app, target) else { throw Failure("起点不在目标应用内，请检查窗口位置") }
    try mouse(.mouseMoved, p)
    Thread.sleep(forTimeInterval: 0.05)
    try app.ensureFront()
  }
  if action == "wheel", let x = data["x"] as? Double, let y = data["y"] as? Double,
    let dx = data["dx"] as? Double, let dy = data["dy"] as? Double
  {
    let p = CGPoint(x: x, y: y)
    try position(p)
    guard
      let event = CGEvent(
        scrollWheelEvent2Source: nil, units: .pixel, wheelCount: 2,
        wheel1: Int32(clamping: Int(dy.rounded())), wheel2: Int32(clamping: Int(dx.rounded())),
        wheel3: 0)
    else { throw Failure("无法创建滚动事件") }
    event.location = p
    event.post(tap: .cghidEventTap)
    return true
  }
  guard action == "drag", let path = data["path"] as? [[Double]], (2...2048).contains(path.count),
    path.allSatisfy({ $0.count == 3 && $0[2] >= 0 && $0[2] <= 55000 }),
    zip(path, path.dropFirst()).allSatisfy({ $0[2] <= $1[2] })
  else { throw Failure("拖拽路径应为 [x, y, 毫秒] 组成的数组，时长不超过 55 秒") }
  var point = CGPoint(x: path[0][0], y: path[0][1])
  try position(point)
  try mouse(.leftMouseDown, point)
  defer { try? mouse(.leftMouseUp, point) }
  let start = now()
  for item in path.dropFirst() {
    let delay = start + item[2] / 1000 - now()
    if delay > 0 { Thread.sleep(forTimeInterval: delay) }
    try app.ensureFront()
    point = CGPoint(x: item[0], y: item[1])
    try mouse(.leftMouseDragged, point)
  }
  return true
}

// Like Macrobot's pending-down model, wait for mouse-up before committing a click.
// Keep the resolved AX target on press: menus can disappear before mouse-up.
final class RecordedPress {
  let app: String, start: Double
  var click: Dict?
  private var path: [[Int]]
  init(_ owner: App, _ event: NSEvent, _ point: CGPoint) {
    app = owner.id
    start = event.timestamp
    path = [[Int(point.x.rounded()), Int(point.y.rounded()), 0]]
  }
  func move(_ event: NSEvent) {
    guard let p = event.cgEvent?.location, let last = path.last else { return }
    let t = Int((event.timestamp - start) * 1000)
    if event.type != .leftMouseUp && (t - last[2] < 12 || path.count >= 2047) { return }
    let x = Int(p.x.rounded())
    let y = Int(p.y.rounded())
    if path.count == 1 && hypot(Double(x - last[0]), Double(y - last[1])) < 4 { return }
    path.append([x, y, max(t, last[2])])
  }
  func finish(_ event: NSEvent) -> Dict? {
    move(event)
    return path.count > 1 ? ["kind": "drag", "app": app, "path": path] : nil
  }
}

func wheelAction(_ app: App, _ event: NSEvent) -> Dict? {
  guard let cg = event.cgEvent, let target = hit(cg.location), owns(app, target) else { return nil }
  let scale: CGFloat = event.hasPreciseScrollingDeltas ? 1 : 10
  let dx = event.scrollingDeltaX * scale
  let dy = event.scrollingDeltaY * scale
  guard dx != 0 || dy != 0 else { return nil }
  return [
    "kind": "wheel", "app": app.id, "x": Int(cg.location.x.rounded()),
    "y": Int(cg.location.y.rounded()), "dx": dx, "dy": dy,
  ]
}

func promptForText(_ app: App) throws -> String? {
  let win = app.root.element("AXFocusedWindow")
  let alert = NSAlert()
  alert.messageText = "向「" + app.name + "」输入文字"
  alert.informativeText = "发送到原来的输入位置，并添加到录制动作。请勿输入密码或敏感信息。"
  let field = NSTextField(frame: NSRect(x: 0, y: 0, width: 350, height: 26))
  alert.accessoryView = field
  alert.addButton(withTitle: "发送并录制")
  alert.addButton(withTitle: "取消")
  field.target = alert.buttons[0]
  field.action = #selector(NSButton.performClick(_:))
  alert.window.level = .floating
  alert.window.collectionBehavior = [.moveToActiveSpace, .fullScreenAuxiliary]
  alert.window.initialFirstResponder = field
  DispatchQueue.main.async {
    NSApp.activate(ignoringOtherApps: true)
    alert.window.makeKeyAndOrderFront(nil)
    alert.window.makeFirstResponder(field)
  }
  let result = alert.runModal()
  alert.window.orderOut(nil)
  try app.bringForward()
  guard result == .alertFirstButtonReturn, !field.stringValue.isEmpty else { return nil }
  guard let win = win, app.root.element("AXFocusedWindow") == win else {
    throw Failure("目标窗口已切换，已取消发送")
  }
  if let focused = app.root.element("AXFocusedUIElement"),
    focused.secure || sensitive(focused.label)
  {
    throw Failure("请用密码变量填写敏感输入框")
  }
  try typeInApp(app, field.stringValue)
  return field.stringValue
}
