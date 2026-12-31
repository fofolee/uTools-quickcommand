import AppKit
import ApplicationServices

let supported = [
  "AXHeading", "AXWebArea", "AXTextField", "AXTextArea", "AXComboBox", "AXTabButton", "AXButton",
  "AXCheckBox", "AXRadioButton", "AXLink", "AXPopUpButton", "AXStaticText",
]
func candidate(_ mode: String, _ hit: AX, _ point: CGPoint) -> AX? {
  // 内嵌网页有时命中的是覆盖在输入框上的容器。
  if mode == "fillInput", ["AXGroup", "AXWebArea"].contains(hit.role),
    let web = hit.chain().first(where: { $0.role == "AXWebArea" }),
    let field = try? walk(
      web, nil,
      { el, _, _ in
        el.input && !el.flag("AXHidden") && el.frame?.contains(point) == true
      })
  {
    return field
  }
  // Chromium toolbars can expose an empty group over the actual button.
  if mode == "pressButton", hit.role == "AXGroup", let win = hit.element("AXWindow"),
    let items = try? buttons(win)
  {
    let covered = items.filter { !$0.0.flag("AXHidden") && $0.0.frame?.contains(point) == true }
    if covered.count == 1 { return covered[0].0 }
  }
  for el in hit.chain() {
    if el.secure { return nil }
    switch mode {
    case "fillInput": if el.input { return el }
    case "clickRow": if el.role == "AXRow" { return el }
    case "pressButton":
      if el.role == "AXButton" && !el.buttonLabel(false).isEmpty { return el }
    default: if supported.contains(el.kind) { return el }
    }
  }
  return nil
}
// CG window numbers are valid only for the lifetime of the window.
private func windowNumber(_ app: App, _ win: AX) -> Int? {
  guard let frame = win.frame else { return nil }
  let matches = visibleWindows(app.processIdentifier).filter {
    guard let bounds = $0["kCGWindowBounds"] as? Dict else { return false }
    return bounds["X"] as? Double == frame.minX && bounds["Y"] as? Double == frame.minY
      && bounds["Width"] as? Double == frame.width && bounds["Height"] as? Double == frame.height
  }
  return matches.count == 1 ? matches[0]["kCGWindowNumber"] as? Int : nil
}
private func containingWindow(_ app: App, _ el: AX) -> AX? {
  if el.role == "AXWindow" { return el }
  if let win = el.element("AXWindow") { return win }
  return el.pid == app.processIdentifier ? nil : app.root.element("AXFocusedWindow")
}
private func dockTarget(_ el: AX) -> Dict? {
  guard el.text("AXSubrole") == "AXApplicationDockItem", let url = el.attr("AXURL") as? URL,
    let id = Bundle(url: url)?.bundleIdentifier
  else { return nil }
  let name = el.label.isEmpty ? url.deletingPathExtension().lastPathComponent : el.label
  return ["app": name, "id": id, "kind": "AXApplication", "name": name]
}
private func selection(_ app: App, _ el: AX, _ mode: String, _ filter: String) throws -> Dict {
  if el.role == "AXDockItem" {
    guard let target = dockTarget(el) else { throw Failure("请重新指向应用图标") }
    return target
  }
  if mode == "application" || el.role == "AXApplication" {
    return ["app": app.name, "id": app.id, "kind": "AXApplication", "name": app.name]
  }
  if ["window", "finderWindow", "windowTitle", "inspect"].contains(mode) {
    guard !el.secure, let win = containingWindow(app, el) else { throw Failure("请指向窗口内的元素") }
    let title = win.text("AXTitle")
    var result: Dict = [
      "app": app.name, "id": app.id, "windowTitle": title, "kind": el.kind, "name": el.label,
      "identifier": el.text("AXIdentifier"),
    ]
    if let id = windowNumber(app, win) { result["windowId"] = id }
    if mode == "window" && result["windowId"] == nil {
      throw Failure("无法唯一确定窗口 ID，请移开重叠窗口后重试")
    }
    if mode == "finderWindow" {
      let rows = try systemAction("finder.getWindows", nil) as? [Dict] ?? []
      guard let frame = win.frame else { throw Failure("无法读取访达窗口位置") }
      let bounds = [frame.minX, frame.minY, frame.maxX, frame.maxY].map { String(Int($0)) }.joined(
        separator: ", ")
      let matches = rows.filter { $0.str("bounds") == bounds }
      guard matches.count == 1 else { throw Failure("无法唯一确定访达窗口索引") }
      result["index"] = matches[0]["index"]
    }
    if mode == "windowTitle" {
      guard let target = try window(app, title), CFEqual(target, win) else {
        throw Failure("请先激活目标窗口")
      }
    }
    if mode == "inspect" {
      if let match = try? locate(
        app, win, el.kind, el.label.isEmpty ? unnamed : el.label, 1, until: el), match.0 != nil
      {
        result["index"] = match.1
      }
      if let frame = el.frame {
        result["x"] = frame.minX
        result["y"] = frame.minY
        result["width"] = frame.width
        result["height"] = frame.height
      }
    }
    return result
  }
  return try picked(app, el, mode, filter)
}
func picked(_ app: App, _ el: AX, _ mode: String, _ filter: String) throws -> Dict {
  guard owns(app, el), let focused = app.root.element("AXFocusedWindow") else {
    throw Failure("控件不属于当前活动窗口")
  }
  var result: Dict = ["app": app.name, "id": app.id, "kind": el.kind]
  if mode == "pressButton" {
    let identifier = el.buttonLabel(true)
    if !identifier.isEmpty {
      let ids = try buttons(focused, byId: true).filter { $0.1 == identifier }
      if ids.count == 1 && CFEqual(el, ids[0].0) {
        result["name"] = identifier
        result["byId"] = true
        return result
      }
    }
    let name = el.buttonLabel(false)
    let hits = try buttons(focused).filter { $0.1 == name }
    guard hits.count == 1, CFEqual(el, hits[0].0) else {
      throw Failure("按钮不在活动窗口或名称重复，请改用「自动选择」")
    }
    result["name"] = name
    return result
  }
  let win = app.processIdentifier == el.pid ? el.element("AXWindow") ?? focused : focused
  let title =
    CFEqual(focused, win) && win.text("AXSubrole") == "AXStandardWindow" ? "" : win.text("AXTitle")
  guard let scope = try window(app, title), CFEqual(scope, win) else { throw Failure("请先激活目标窗口") }
  let name = mode == "clickRow" ? filter : el.locator ?? (el.label.isEmpty ? unnamed : el.label)
  let (found, index) = try locate(
    app, win, mode == "fillInput" ? "input" : el.kind, name, 1, until: el)
  guard found != nil else {
    throw Failure(mode == "clickRow" ? "此行不符合筛选条件" : "无法按名称重新定位，请用「浏览窗口元素」确认")
  }
  result["windowTitle"] = title
  result["name"] = name
  result["index"] = index
  return result
}
func inspect(_ app: App, _ point: CGPoint, _ query: String, hovering: Bool = false) -> Dict? {
  guard let el = hit(point), owns(app, el) else { return nil }
  // 悬停时不遍历整页，容器内的输入框留到点击时解析。
  if hovering && ["AXGroup", "AXWebArea"].contains(el.role)
    && el.chain().contains(where: { $0.role == "AXWebArea" })
  {
    return nil
  }
  for mode in ["fillInput", "clickRow", "clickElement", "pressButton"] {
    guard let item = candidate(mode, el, point), item.kind != "AXStaticText" else { continue }
    // 整个网页区域不代表用户点击的具体控件，保留真实落点。
    if item.kind == "AXWebArea" { return nil }
    let filter = mode == "clickRow" && item.label.contains(query) ? query : ""
    if item.kind == "AXButton", item.text("AXDOMIdentifier").isEmpty,
      var fields = try? picked(app, item, "pressButton", "")
    {
      fields["op"] = "pressButton"
      return fields
    }
    guard var fields = try? picked(app, item, mode, filter) else { continue }
    fields["op"] = mode
    if mode == "clickRow" {
      fields["link"] = !rowURL(item.label).isEmpty
      fields["filtered"] = !filter.isEmpty
      fields.removeValue(forKey: "name")
    }
    return fields
  }
  return nil
}
private let roleNames = [
  "AXApplication": "应用", "AXDockItem": "应用图标", "AXApplicationDockItem": "应用图标",
  "AXWindow": "窗口", "AXButton": "按钮", "AXTabButton": "选项卡", "AXPopUpButton": "弹出按钮",
  "AXTextField": "输入框", "AXComboBox": "组合框", "AXTextArea": "多行输入框",
  "AXRow": "列表行", "AXGroup": "分组", "AXToolbar": "工具栏", "AXStaticText": "文本",
  "AXWebArea": "网页区域", "AXHeading": "标题", "AXLink": "链接", "AXRadioButton": "单选按钮",
  "AXCheckBox": "复选框", "AXImage": "图像", "AXScrollArea": "滚动区域", "AXList": "列表",
  "AXTable": "表格", "AXCell": "单元格", "AXSlider": "滑块",
]
private func describe(_ item: AX) -> String {
  if item.secure { return "受保护的输入框" }
  let role = roleNames[item.kind] ?? item.kind
  let name = item.label.replacingOccurrences(of: "\n", with: " ")
  return role + (name.isEmpty ? "" : "「" + String(name.prefix(32)) + "」")
}
private func preview(_ mode: String, _ point: CGPoint, _ filter: String) -> (
  String, String, AX?, App?
) {
  let expected = ["fillInput": "输入框", "clickRow": "列表行", "pressButton": "按钮"][mode] ?? "可操作控件"
  guard let raw = hit(point) else { return ("没有识别到控件", "请移到目标窗口内的" + expected, nil, nil) }
  let app = workspace.frontmostApplication
  let owner = App(processIdentifier: raw.pid)
  let dock = raw.role == "AXDockItem" || raw.text("AXSubrole") == "AXApplicationDockItem"
  let title = dock ? describe(raw) : (owner?.name ?? "当前应用") + " · " + describe(raw)
  let target = app.flatMap { owns($0, raw) ? $0 : nil } ?? owner
  if dock && (mode == "application" || mode == "inspect"), let owner = owner, dockTarget(raw) != nil
  {
    return (title, "将拾取应用。要选择控件，请移入应用窗口", raw, owner)
  }
  if let target = target, !dock {
    if mode == "application" || (mode == "inspect" && raw.role == "AXApplication") {
      return (title, "将拾取应用「" + target.name + "」", target.root, target)
    }
    if ["window", "windowTitle", "finderWindow"].contains(mode) {
      if mode == "finderWindow" && target.id != "com.apple.finder" {
        return (title, "请指向访达窗口", nil, nil)
      }
      guard let win = containingWindow(target, raw) else { return (title, "请移到目标窗口内", nil, nil) }
      return (title, "将拾取" + describe(win), win, target)
    }
    if mode == "inspect", !raw.secure {
      guard containingWindow(target, raw) != nil else { return (title, "请移到应用窗口内", nil, nil) }
      return (title, "将识别当前元素及所属窗口、应用", raw, target)
    }
  }
  if dock || raw.role == "AXApplication" {
    return (title, "当前指向应用，请打开它并指向窗口内的" + expected, nil, nil)
  }
  guard let app = app, owns(app, raw) else { return (title, "请先切换到这个应用，再指向" + expected, nil, nil) }
  if raw.secure { return (title, "受保护的输入框不能拾取，请使用密码变量", nil, nil) }
  let direct = [
    "AXRow", "AXList", "AXTable", "AXCell", "AXImage", "AXSlider", "AXScrollArea", "AXGroup",
    "AXToolbar", "AXWindow",
  ]
  let manual = ["waitElement", "clickElement"].contains(mode) && direct.contains(raw.kind)
  guard let el = manual ? raw : candidate(mode, raw, point) else {
    if raw.kind == "AXButton" && mode == "pressButton" {
      return (title, "此按钮没有名称，请改用「自动选择」", nil, nil)
    }
    return (title, "当前是" + (roleNames[raw.kind] ?? raw.kind) + "，请移到" + expected, nil, nil)
  }
  if mode == "clickRow" && !filter.isEmpty && !el.label.contains(filter) {
    return (title, "当前行不符合筛选条件，请移到匹配的列表行", nil, nil)
  }
  if mode == "clickElement", el.input {
    return (title, "当前是输入框，写入文字请用「填写输入框」", el, app)
  }
  if mode == "clickElement", el.kind == "AXButton" {
    return (title, "当前是按钮，可直接拾取", el, app)
  }
  let hint = CFEqual(el, raw) ? "可拾取" : "将拾取" + describe(el)
  return (title, hint, el, app)
}
func pick(_ mode: String, _ filter: String) throws -> Dict {
  _ = NSApplication.shared
  let width: CGFloat = 380
  let height: CGFloat = 80
  let panel = NSPanel(
    contentRect: NSRect(x: 0, y: 0, width: width, height: height),
    styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
  panel.ignoresMouseEvents = true
  panel.level = .floating
  panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
  func line(_ y: CGFloat, _ font: NSFont) -> NSTextField {
    let field = NSTextField(labelWithString: "")
    field.font = font
    field.frame = NSRect(x: 12, y: y, width: width - 24, height: 20)
    field.maximumNumberOfLines = 1
    field.lineBreakMode = .byTruncatingTail
    panel.contentView?.addSubview(field)
    return field
  }
  let title = line(51, .boldSystemFont(ofSize: 13))
  let hint = line(28, .systemFont(ofSize: 13))
  let timer = line(5, .systemFont(ofSize: 11))
  timer.textColor = .secondaryLabelColor
  defer { panel.orderOut(nil) }
  var held = CGEventSource.flagsState(.combinedSessionState).contains(.maskAlternate)
  let end = Date(timeIntervalSinceNow: 30)
  while Date() < end {
    if CGEventSource.keyState(.combinedSessionState, key: 53) { throw Failure("已取消拾取") }
    let mouse = NSEvent.mouseLocation
    let pt = CGPoint(x: mouse.x, y: (NSScreen.screens.first?.frame.maxY ?? 0) - mouse.y)
    let (current, message, el, app) = preview(mode, pt, filter)
    let down = CGEventSource.flagsState(.combinedSessionState).contains(.maskAlternate)
    if down && !held, let el = el, let app = app {
      return try selection(app, el, mode, filter)
    }
    held = down
    title.stringValue = current
    hint.textColor = el == nil ? .systemOrange : .labelColor
    hint.stringValue = message
    timer.stringValue =
      (el == nil ? "" : "⌥ 确认 · ") + "Esc 取消 · 剩余 \(Int(ceil(end.timeIntervalSinceNow))) 秒"
    if let frame = NSScreen.screens.first(where: { $0.frame.contains(mouse) })?.visibleFrame {
      panel.setFrameOrigin(
        CGPoint(
          x: min(max(mouse.x - width / 2, frame.minX), frame.maxX - width),
          y: mouse.y > frame.minY + height + 25 ? mouse.y - height - 20 : mouse.y + 20))
    }
    panel.orderFrontRegardless()
    pause(0.06)
  }
  throw Failure("拾取超时，请重试")
}
