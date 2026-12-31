import AppKit
import ApplicationServices

func control(_ action: String, _ data: Dict) throws -> Any {
  let name = data.str("app")
  let target = data.str("target")
  guard let app = try lookup(name) else { throw Failure("应用未运行，请先启动：" + name) }
  let previous = workspace.frontmostApplication
  defer {
    if action == "elements", previous?.processIdentifier != app.processIdentifier, app.isActive {
      _ = previous?.activate(options: [])
    }
  }
  if !["menus", "buttons", "waitElement", "readPage"].contains(action) { try app.bringForward() }
  if ["typeText", "wheel", "drag"].contains(action) { return try gesture(app, action, data) }
  if action == "readPage" { return try readPage(app, data.str("expected")) }
  if action == "menus" || action == "clickMenu" {
    let parts =
      target.isEmpty
      ? [] : target.components(separatedBy: CharacterSet(charactersIn: ">›→")).map { $0.clean }
    if parts.contains("") || (action == "clickMenu" && parts.count < 2) {
      throw Failure("请输入完整路径，例如 文件 > 新建")
    }
    var menu = try wait("无法读取菜单栏") { app.root.element("AXMenuBar") }
    for (i, part) in parts.enumerated() {
      let hits = menu.elements().filter { $0.text("AXTitle") == part }
      guard hits.count == 1 else { throw Failure("菜单不存在或不唯一：" + part) }
      if i == parts.count - 1 && action == "clickMenu" {
        try app.ensureFront()
        try hits[0].press()
        return target
      }
      guard let next = hits[0].elements().first(where: { $0.role == "AXMenu" }) else {
        throw Failure("没有子菜单：" + part)
      }
      menu = next
    }
    return menu.elements().map { $0.text("AXTitle") }.filter { !$0.isEmpty }
  }
  let title = action == "elements" ? target : data.str("windowTitle")
  if action == "waitElement" && data.yes("disappear") {
    let query = data.str("name")
    return try wait("元素仍然存在：" + query) {
      guard let win = try window(app, title) else { return query }
      return try locate(app, win, data.str("kind"), query, data["index"] as? Int ?? 1).0 == nil
        ? query : nil
    }
  }
  let win = try wait("找不到目标窗口：" + title) { try window(app, title) }
  let index = data["index"] as? Int ?? 1
  let query = data.str("name")
  switch action {
  case "elements": return try listElements(app, win)
  case "buttons": return try buttons(win).map { $0.1 }
  case "pressButton":
    if !data.yes("byId") && data.yes("reuse") && win.text("AXTitle") == target
      && win.text("AXSubrole") != "AXStandardWindow"
    {
      return target
    }
    let el: AX = try wait("未找到按钮：" + target) {
      let hits = try buttons(win, byId: data.yes("byId")).filter { $0.1 == target }
      if hits.count > 1 { throw Failure("窗口内匹配到多个按钮，已停止") }
      return hits.first?.0
    }
    try app.ensureFront()
    try el.press()
    return target
  case "clickText": return try clickText(app, win, query, index)
  default: break
  }
  var last: String?
  var since = Date()
  let el: AX = try wait("未找到第 \(index) 个匹配控件：" + query) {
    guard let item = try locate(app, win, data.str("kind"), query, index).0 else {
      last = nil
      return nil
    }
    if action == "row" {
      if last != item.label {
        since = Date()
        last = item.label
      }
      if Date().timeIntervalSince(since) < 0.5 { return nil }
    }
    return item
  }
  let label = el.label
  switch action {
  case "row":
    try click(app, el)
    return ["name": label, "index": index, "url": rowURL(label)] as Dict
  case "fill":
    let field =
      el.role == "AXComboBox"
      ? try walk(el) { item, _, _ in ["AXTextArea", "AXTextField"].contains(item.role) } : el
    guard let input = field, input.input else { throw Failure("未找到安全可写的文本框") }
    try app.ensureFront()
    if !input.flag("AXFocused") { try input.set("AXFocused", kCFBooleanTrue) }
    try app.ensureFront()
    let value = data.str("value")
    if data.yes("keyboard") {
      _ = try wait("输入框未获得焦点") { input.flag("AXFocused") ? true : nil }
      try typeInApp(app, value, replacing: input)
    } else {
      try input.set("AXValue", value as CFString)
    }
    return try wait("输入后内容不匹配") { input.text("AXValue") == value ? true : nil }
  case "clickElement": try click(app, el, mouse: data.yes("mouse"), move: data.yes("moveOnly"))
  case "waitElement": break
  default: throw Failure("未知控件操作")
  }
  return label
}
func rowURL(_ name: String) -> String {
  guard let range = name.range(of: "https?://[^\\s]+$", options: .regularExpression) else {
    return ""
  }
  return String(name[range])
}
