import AppKit
import ApplicationServices

extension NSRunningApplication {
  var id: String { bundleIdentifier ?? "" }
  var name: String { localizedName ?? id }
  var root: AX { AXUIElementCreateApplication(processIdentifier) }
  func bringForward() throws {
    if !isActive {
      if !activate(options: []), let url = bundleURL { _ = workspace.open(url) }
    }
    _ = try wait("目标应用未能切到前台") { self.isActive ? true : nil }
  }
  func ensureFront() throws {
    guard workspace.frontmostApplication?.processIdentifier == processIdentifier else {
      throw Failure("应用已失去焦点，停止操作")
    }
  }
}
func running() -> [App] { workspace.runningApplications.filter { $0.activationPolicy == .regular } }
func lookup(_ name: String) throws -> App? {
  guard !name.clean.isEmpty else { throw Failure("请填写应用名称或 Bundle ID") }
  var apps = App.runningApplications(withBundleIdentifier: name)
  if apps.isEmpty {
    apps = running().filter {
      $0.name == name || $0.bundleURL?.path == name
        || $0.bundleURL?.deletingPathExtension().lastPathComponent == name
    }
  }
  if apps.count > 1 {
    if let active = apps.first(where: { $0.isActive }) { return active }
    let visible = apps.filter { !$0.isHidden && $0.activationPolicy == .regular }
    guard visible.count == 1 else { throw Failure("同一应用有多个实例，请先将目标窗口切到前台") }
    return visible[0]
  }
  return apps.first
}
func appURL(_ name: String) throws -> URL {
  if let url = try lookup(name)?.bundleURL
    ?? workspace.urlForApplication(withBundleIdentifier: name)
  {
    return url
  }
  if name.hasPrefix("/") && name.hasSuffix(".app") && FileManager.default.fileExists(atPath: name) {
    return URL(fileURLWithPath: name)
  }
  if let path = workspace.fullPath(forApplication: name) { return URL(fileURLWithPath: path) }
  if let item = applications().first(where: { $0.str("name") == name }),
    let url = workspace.urlForApplication(withBundleIdentifier: item.str("id"))
  {
    return url
  }
  throw Failure("找不到应用：" + name)
}
func applications() -> [Dict] {
  var seen = Set<String>()
  var result = [Dict]()
  func add(_ name: String, _ id: String, _ active: Bool) {
    guard !name.isEmpty, seen.insert(id.isEmpty ? name : id).inserted else { return }
    result.append(["name": name, "id": id, "running": active])
  }
  for app in running() { add(app.name, app.id, true) }
  for dir in [
    "/Applications", "/System/Applications", "/System/Library/CoreServices",
    NSHomeDirectory() + "/Applications",
  ] {
    guard
      let entries = FileManager.default.enumerator(
        at: URL(fileURLWithPath: dir), includingPropertiesForKeys: [.isDirectoryKey],
        options: [.skipsHiddenFiles, .skipsPackageDescendants])
    else { continue }
    for case let url as URL in entries {
      if entries.level > 3 {
        entries.skipDescendants()
        continue
      }
      if url.pathExtension == "app", let bundle = Bundle(url: url), let id = bundle.bundleIdentifier
      {
        let name =
          bundle.object(forInfoDictionaryKey: "CFBundleDisplayName") as? String
          ?? url.deletingPathExtension().lastPathComponent
        add(name, id, false)
      }
    }
  }
  return result
}
func visibleWindows(_ pid: pid_t) -> [Dict] {
  let list =
    CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID)
    as? [Dict] ?? []
  return list.filter {
    ($0["kCGWindowOwnerPID"] as? Int32) == pid && ($0["kCGWindowLayer"] as? Int) == 0
  }
}
func focusWindow(_ app: App, _ id: Int) throws {
  try app.bringForward()
  pause(0.2)
  let windows = visibleWindows(app.processIdentifier)
  if id == 0 || windows.first?["kCGWindowNumber"] as? Int == id { return }
  guard let target = windows.first(where: { $0["kCGWindowNumber"] as? Int == id }) else {
    throw Failure("目标窗口已关闭")
  }
  try requireAX()
  let matches = app.root.elements("AXWindows").filter { win in
    if let bounds = target["kCGWindowBounds"] as? Dict, let frame = win.frame {
      return bounds["X"] as? Double == frame.minX && bounds["Y"] as? Double == frame.minY
        && bounds["Width"] as? Double == frame.width && bounds["Height"] as? Double == frame.height
    }
    return !target.str("kCGWindowName").isEmpty
      && win.text("AXTitle") == target.str("kCGWindowName")
  }
  guard matches.count == 1, AXUIElementPerformAction(matches[0], "AXRaise" as CFString) == .success
  else { throw Failure("无法唯一定位目标窗口") }
  pause(0.15)
  guard let focused = app.root.element("AXFocusedWindow"), CFEqual(focused, matches[0]) else {
    throw Failure("未能激活指定窗口")
  }
}
func info(_ app: App, _ window: AX?, _ index: Int = 1) -> Dict {
  let title = window?.text("AXTitle") ?? ""
  let frame = window?.frame ?? .zero
  let details: Dict = [
    "name": title, "title": title, "index": index, "position": [frame.minX, frame.minY],
    "size": [frame.width, frame.height], "minimized": window?.flag("AXMinimized") ?? false,
    "fullscreen": window?.flag("AXFullScreen") ?? false,
  ]
  let bundle = app.bundleURL.flatMap { Bundle(url: $0) }
  return [
    "name": app.name, "displayedName": app.name, "path": app.bundleURL?.path ?? "",
    "version": bundle?.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "",
    "pid": app.processIdentifier, "backgroundOnly": app.activationPolicy == .prohibited,
    "visible": !app.isHidden, "frontmost": app.isActive, "window": details,
  ]
}
func application(_ action: String, _ args: [Any]) throws -> Any {
  let name = (args.first as? String ?? "").clean
  if action == "app.getFrontmost" {
    guard let app = workspace.frontmostApplication else { throw Failure("找不到前台应用") }
    return info(app, app.root.element("AXFocusedWindow"))
  }
  if action == "app.getRunningApps" {
    return running().map { info($0, $0.root.element("AXFocusedWindow")) }
  }
  if action == "app.dictionary" { return try runProgram("/usr/bin/sdef", [appURL(name).path]) }
  let current = try lookup(name)
  if action == "app.launch" {
    let id = args.count > 1 ? Int(String(describing: args[1])) : nil
    if let app = current {
      if let id = id {
        try focusWindow(app, id)
      } else if !app.isActive, let url = app.bundleURL {
        guard workspace.open(url) else { throw Failure("无法激活应用：" + name) }
        try app.bringForward()
      } else {
        try app.bringForward()
      }
    } else {
      if let id = id, id > 0 { throw Failure("目标应用已关闭，请清空窗口 ID 后重试") }
      let url = try appURL(name)
      guard workspace.open(url) else { throw Failure("启动应用失败：" + name) }
      let launched = try wait("应用未能启动") { try lookup(Bundle(url: url)?.bundleIdentifier ?? name) }
      try launched.bringForward()
    }
    return true
  }
  guard let app = current else { throw Failure("应用未运行：" + name) }
  switch action {
  case "app.quit": return app.terminate()
  case "app.hide": return app.hide()
  case "app.show":
    app.unhide()
    try app.bringForward()
    return true
  default: break
  }
  try requireAX()
  let windows = app.root.elements("AXWindows")
  if action == "app.getWindows" {
    return windows.enumerated().map { info(app, $0.element, $0.offset + 1) }
  }
  if args.count > 1, let id = Int(String(describing: args[1])), id > 0 {
    try focusWindow(app, id)
  }
  guard let win = app.root.element("AXFocusedWindow") ?? windows.first else {
    throw Failure("没有可用窗口")
  }
  switch action {
  case "app.minimize": try win.set("AXMinimized", kCFBooleanTrue)
  case "app.maximize":
    guard let screen = NSScreen.main, let first = NSScreen.screens.first else {
      throw Failure("没有可用屏幕")
    }
    var p = CGPoint(x: screen.visibleFrame.minX, y: first.frame.maxY - screen.visibleFrame.maxY)
    var s = screen.visibleFrame.size
    try win.set("AXPosition", AXValueCreate(.cgPoint, &p)!)
    try win.set("AXSize", AXValueCreate(.cgSize, &s)!)
  default: throw Failure("未知应用操作")
  }
  return true
}
