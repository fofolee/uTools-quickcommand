import AppKit
import ApplicationServices

let inputRoles = ["AXTextField", "AXTextArea", "AXComboBox"]
let unnamed = "（无名称）"
extension AXUIElement {
  func attr(_ key: String) -> CFTypeRef? {
    var value: CFTypeRef?
    guard AXUIElementCopyAttributeValue(self, key as CFString, &value) == .success else {
      return nil
    }
    return value
  }
  func element(_ key: String) -> AX? {
    guard let value = attr(key), CFGetTypeID(value) == AXUIElementGetTypeID() else { return nil }
    return (value as! AX)
  }
  func elements(_ key: String = "AXChildren") -> [AX] { attr(key) as? [AX] ?? [] }
  func text(_ key: String) -> String { attr(key) as? String ?? "" }
  func flag(_ key: String) -> Bool { attr(key) as? Bool ?? false }
  func set(_ key: String, _ value: CFTypeRef) throws {
    guard AXUIElementSetAttributeValue(self, key as CFString, value) == .success else {
      throw Failure("无法设置控件属性：" + key)
    }
  }
  var pid: pid_t {
    var p: pid_t = 0
    AXUIElementGetPid(self, &p)
    return p
  }
  var role: String { text("AXRole") }
  var kind: String { text("AXSubrole") == "AXTabButton" ? "AXTabButton" : role }
  var secure: Bool { text("AXSubrole") == "AXSecureTextField" }
  var input: Bool { inputRoles.contains(role) && !secure }
  var label: String {
    for key in ["AXTitle", "AXDescription", "AXPlaceholderValue", "AXIdentifier"] {
      let value = text(key).clean
      if !value.isEmpty { return value }
    }
    return role == "AXStaticText" ? text("AXValue").clean : ""
  }
  // 保留原有名称参数和序号，只有显式标记的查询才按属性匹配。
  var locator: String? {
    if secure { return nil }
    for (key, prefix) in [("AXDOMIdentifier", "@dom:"), ("AXIdentifier", "@ax:")] {
      let id = text(key).clean
      if !id.isEmpty { return prefix + id }
    }
    // 网页的 placeholder 经常变化。限定在网页内，避免匹配到地址栏。
    if input && chain().contains(where: { $0.role == "AXWebArea" }) { return "@web:" + kind }
    return nil
  }
  func matchesLocator(_ query: String) -> Bool? {
    if query.hasPrefix("@dom:") {
      return query.count > 5 && text("AXDOMIdentifier").clean == String(query.dropFirst(5))
    }
    if query.hasPrefix("@ax:") {
      return query.count > 4 && text("AXIdentifier").clean == String(query.dropFirst(4))
    }
    if query.hasPrefix("@web:") {
      return input && query == "@web:" + kind && chain().contains(where: { $0.role == "AXWebArea" })
    }
    return nil
  }
  var frame: CGRect? {
    guard let pos = attr("AXPosition"), let size = attr("AXSize"),
      CFGetTypeID(pos) == AXValueGetTypeID(), CFGetTypeID(size) == AXValueGetTypeID()
    else { return nil }
    var point = CGPoint.zero
    var dimensions = CGSize.zero
    guard AXValueGetValue(pos as! AXValue, .cgPoint, &point),
      AXValueGetValue(size as! AXValue, .cgSize, &dimensions)
    else { return nil }
    return CGRect(origin: point, size: dimensions)
  }
  func chain() -> [AX] {
    var result = [self]
    while result.count < 64, let p = result.last?.element("AXParent"),
      !result.contains(where: { CFEqual($0, p) })
    { result.append(p) }
    return result
  }
  func press() throws {
    guard AXUIElementPerformAction(self, "AXPress" as CFString) == .success else {
      throw Failure("系统未确认点击，请检查控件状态")
    }
  }
  func buttonLabel(_ byId: Bool) -> String {
    if byId { return text("AXIdentifier") }
    for key in ["AXTitle", "AXDescription", "AXIdentifier"] where !text(key).isEmpty {
      return text(key)
    }
    return ""
  }
}
func hit(_ pt: CGPoint) -> AX? {
  var el: AX?
  AXUIElementCopyElementAtPosition(AXUIElementCreateSystemWide(), Float(pt.x), Float(pt.y), &el)
  return el
}
func window(_ app: App, _ title: String) throws -> AX? {
  if title.isEmpty { return app.root.element("AXFocusedWindow") }
  let list = app.root.elements("AXWindows").filter { $0.text("AXTitle") == title }
  if list.count > 1 { throw Failure("窗口标题不唯一：" + title) }
  return list.first
}
func owns(_ app: App, _ el: AX) -> Bool {
  if el.pid == app.processIdentifier { return true }
  guard let path = app.bundleURL?.path, let child = App(processIdentifier: el.pid)?.bundleURL?.path
  else { return false }
  return child.hasPrefix(path + "/")
}
func embedded(_ app: App, _ win: AX) -> AX? {
  guard let frame = win.frame else { return nil }
  for (dx, dy) in [(0.5, 0.5), (0.75, 0.25), (0.75, 0.75), (0.25, 0.25), (0.25, 0.75)] {
    let pt = CGPoint(x: frame.minX + frame.width * dx, y: frame.minY + frame.height * dy)
    if let el = hit(pt), el.pid != app.processIdentifier, owns(app, el),
      let web = el.chain().first(where: { $0.role == "AXWebArea" })
    {
      return web
    }
  }
  return nil
}
// One traversal order for listing, picking and playback. Do not read input values.
@discardableResult func walk(
  _ win: AX, _ app: App? = nil, skipWeb: Bool = false, _ visit: (AX, Int, Int) -> Bool
) throws -> AX? {
  var index = 0
  var seen = Set<AX>()
  func traverse(_ root: AX, _ parent: Int) throws -> AX? {
    var stack = [(root, parent, 0)]
    while let (el, parent, depth) = stack.popLast() {
      guard depth <= 256 else { throw Failure("窗口控件层级过深") }
      guard seen.insert(el).inserted else { continue }
      let id = index
      index += 1
      if visit(el, parent, id) { return el }
      if ["AXTextField", "AXTextArea", "AXStaticText"].contains(el.role) || el.secure
        || (skipWeb && el.role == "AXWebArea")
      {
        continue
      }
      for child in el.elements().reversed() { stack.append((child, id, depth + 1)) }
    }
    return nil
  }
  if let found = try traverse(win, -1) { return found }
  if let app = app, let web = embedded(app, win) { return try traverse(web, 0) }
  return nil
}
struct Counts {
  var counts = [String: [String: Int]]()
  mutating func next(_ key: String, _ name: String) -> Int {
    counts[key, default: [:]][name, default: 0] += 1
    return counts[key]![name]!
  }
}
func listElements(_ app: App, _ win: AX) throws -> [Dict] {
  var items = [Dict]()
  var counts = Counts()
  let origin = win.frame?.origin
  try walk(win, app) { el, parent, id in
    let kind = el.kind
    let name = el.label
    var item: Dict = [
      "id": id, "parent": parent, "name": name, "kind": kind, "index": counts.next(kind, name),
      "input": el.input,
    ]
    if let locator = el.locator {
      item["locator"] = locator
      item["locatorIndex"] = counts.next("locator:" + kind, locator)
      if el.input { item["inputLocatorIndex"] = counts.next("inputLocator", locator) }
    }
    if el.input {
      item["inputIndex"] = counts.next("input", name.compact)
      if let pt = el.frame?.origin, let origin = origin {
        item["location"] =
          "距窗口左侧 \(Int((pt.x-origin.x).rounded()))，顶部 \(Int((pt.y-origin.y).rounded()))"
      }
    }
    items.append(item)
    return false
  }
  return items
}
func matches(_ kind: String, _ name: String, _ label: String) -> Bool {
  if name == unnamed { return label.isEmpty }
  if name.isEmpty { return true }
  if kind == "input" { return name.compact == label.compact }
  return kind == "AXRow" ? label.contains(name) : label == name
}
func locate(
  _ app: App, _ win: AX, _ kind: String, _ name: String, _ index: Int, until target: AX? = nil
) throws -> (AX?, Int) {
  var count = 0
  let found = try walk(win, app) { el, _, _ in
    guard kind == "input" ? el.input : el.kind == kind else { return false }
    let propertyMatch = kind == "AXRow" ? nil : el.matchesLocator(name)
    guard propertyMatch ?? matches(kind, name, el.label) else {
      return false
    }
    count += 1
    if let target = target { return CFEqual(el, target) }
    return count == index
  }
  return (found, count)
}
func buttons(_ win: AX, byId: Bool = false) throws -> [(AX, String)] {
  var result = [(AX, String)]()
  try walk(win, skipWeb: !byId) { el, _, _ in
    if el.role == "AXButton" {
      let name = el.buttonLabel(byId)
      if !name.isEmpty { result.append((el, name)) }
    }
    return false
  }
  return result
}
func post(_ app: App, _ el: AX, _ point: CGPoint, move: Bool = false) throws {
  if !move {
    guard let actual = hit(point), owns(app, actual),
      actual.chain().contains(where: { CFEqual($0, el) })
        || (el.role == "AXWindow" && actual.pid != app.processIdentifier
          && actual.chain().contains(where: { $0.role == "AXWebArea" }))
    else { throw Failure("目标被遮挡或已移动，停止点击") }
  }
  try app.ensureFront()
  let types: [CGEventType] = move ? [.mouseMoved] : [.mouseMoved, .leftMouseDown, .leftMouseUp]
  for type in types {
    guard
      let event = CGEvent(
        mouseEventSource: nil, mouseType: type, mouseCursorPosition: point, mouseButton: .left)
    else { throw Failure("无法创建鼠标事件") }
    event.post(tap: .cghidEventTap)
    Thread.sleep(forTimeInterval: 0.04)
  }
}
func click(_ app: App, _ el: AX, mouse: Bool = false, move: Bool = false) throws {
  try app.ensureFront()
  var actions: CFArray?
  if !move && !mouse, AXUIElementCopyActionNames(el, &actions) == .success,
    (actions as? [String])?.contains("AXPress") == true
  {
    try el.press()
    return
  }
  guard let frame = el.frame, !frame.isEmpty else { throw Failure("无法获取元素位置") }
  try post(app, el, CGPoint(x: frame.minX + frame.width * 0.4, y: frame.midY), move: move)
}
