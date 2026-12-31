import AppKit

// Finder, System Events and browser scripting dictionaries expose Apple Events.
// Keep them in process, quote data and decode descriptors instead of concatenating JSON.
func quoted(_ s: String) -> String {
  "\"" + s.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "\"", with: "\\\"")
    + "\""
}
func apple(_ script: String) throws -> NSAppleEventDescriptor {
  var error: NSDictionary?
  guard let source = NSAppleScript(source: script) else { throw Failure("无法创建系统脚本") }
  let result = source.executeAndReturnError(&error)
  if let error = error {
    throw Failure(error[NSAppleScript.errorMessage] as? String ?? "Apple Events 操作失败")
  }
  return result
}
extension NSAppleEventDescriptor {
  var items: [NSAppleEventDescriptor] { (0..<numberOfItems).compactMap { atIndex($0 + 1) } }
  var string: String { stringValue ?? "" }
}
func number(_ value: Any?, _ range: ClosedRange<Int>) throws -> Int {
  guard let n = Int(String(describing: value ?? "")), range.contains(n) else {
    throw Failure("数值超出范围")
  }
  return n
}
func systemAction(_ action: String, _ value: Any?) throws -> Any {
  let flag = (value as? Bool ?? (value as? String == "true")) ? "true" : "false"
  var script: String
  switch action {
  case "system.setVolume": script = "set volume output volume \(try number(value,0...100))"
  case "system.lockScreen":
    script =
      "tell application \"System Events\" to keystroke \"q\" using {command down, control down}"
  case "system.sleep": script = "tell application \"System Events\" to sleep"
  case "system.toggleDarkMode":
    script =
      "tell application \"System Events\" to tell appearance preferences to set dark mode to "
      + flag
  case "system.toggleMenuBarAutohide":
    script =
      "tell application \"System Events\" to tell dock preferences to set autohide menu bar to "
      + flag
  case "system.setDockSize", "system.setDockPosition", "system.toggleDockAutohide",
    "finder.setShowHiddenFiles":
    let finder = action.hasPrefix("finder.")
    var options = [finder ? "AppleShowAllFiles" : "autohide", "-bool", flag]
    if action == "system.setDockPosition" {
      guard let position = value as? String, ["bottom", "left", "right"].contains(position) else {
        throw Failure("Dock 位置无效")
      }
      options = ["orientation", "-string", position]
    } else if action == "system.setDockSize" {
      options = ["tilesize", "-int", String(try number(value, 1...256))]
    }
    _ = try runProgram(
      "/usr/bin/defaults", ["write", finder ? "com.apple.finder" : "com.apple.dock"] + options)
    _ = try runProgram("/usr/bin/killall", [finder ? "Finder" : "Dock"])
    return true
  case "finder.activateWindow":
    script =
      "tell application \"Finder\"\nactivate\nset index of Finder window \(try number(value,1...Int.max)) to 1\nend tell"
  case "finder.getWindows":
    let rows = try apple(
      """
      tell application "Finder"
      set rows to {}
      repeat with w in Finder windows
      set p to ""
      try
      set p to POSIX path of (target of w as alias)
      end try
      set end of rows to {name of w, index of w, bounds of w, p}
      end repeat
      return rows
      end tell
      """)
    return rows.items.compactMap { row -> Dict? in
      let f = row.items
      guard f.count == 4 else { return nil }
      return [
        "name": f[0].string, "index": f[1].int32Value,
        "bounds": f[2].items.map { $0.string }.joined(separator: ", "), "target": f[3].string,
      ]
    }
  case "finder.getCurrentFolder", "finder.getSelection":
    let folder = action == "finder.getCurrentFolder"
    let rows = try apple(
      """
      tell application "Finder"
      set rows to {}
      set filesToRead to \(folder ? "{target of front Finder window}":"selection")
      repeat with f in filesToRead
      set end of rows to {name of f, POSIX path of (f as alias), kind of f, creation date of f as text, modification date of f as text, size of f}
      end repeat
      return rows
      end tell
      """)
    let items = rows.items.compactMap { row -> Dict? in
      let f = row.items
      guard f.count == 6 else { return nil }
      var info: Dict = [
        "name": f[0].string, "path": f[1].string, "kind": f[2].string, "created": f[3].string,
        "modified": f[4].string,
      ]
      if !folder { info["size"] = Int64(f[5].string) ?? 0 }
      return info
    }
    if folder {
      guard let first = items.first else { throw Failure("找不到当前文件夹") }
      return first
    }
    return items
  default: throw Failure("未知系统操作")
  }
  _ = try apple(script)
  return true
}
func browser(_ action: String, _ data: Dict) throws -> Any {
  let url = try appURL(data.str("app"))
  guard let id = Bundle(url: url)?.bundleIdentifier else { throw Failure("找不到浏览器") }
  let prefix = "tell application id " + quoted(id) + "\n"
  var script: String
  switch action {
  case "browser.getUrl": script = "return URL of active tab of front window"
  case "browser.setUrl":
    script = "set URL of active tab of front window to " + quoted(data.str("value"))
  case "browser.activateTab":
    script =
      "activate\nset active tab index of front window to \(try number(data["value"],1...Int.max))"
  case "browser.executeScript":
    script = "tell active tab of front window to execute javascript " + quoted(data.str("value"))
  case "browser.getTabs":
    let result = try apple(
      prefix + """
        set rows to {}
        repeat with t in tabs of front window
        set end of rows to {title of t, URL of t, loading of t}
        end repeat
        return rows
        end tell
        """)
    return result.items.enumerated().compactMap { i, row -> Dict? in
      let f = row.items
      guard f.count == 3 else { return nil }
      return [
        "title": f[0].string, "url": f[1].string, "index": i + 1, "loading": f[2].booleanValue,
      ]
    }
  default: throw Failure("未知浏览器操作")
  }
  return try apple(prefix + script + "\nend tell").string
}
func readPage(_ app: App, _ expected: String) throws -> Dict {
  guard ["com.microsoft.edgemac", "com.google.Chrome"].contains(app.id) else {
    throw Failure("支持 Microsoft Edge 和 Google Chrome")
  }
  func current() throws -> [NSAppleEventDescriptor] {
    let f = try apple(
      "tell application id " + quoted(app.id)
        + " to tell active tab of front window to return {id, title, URL, loading}"
    ).items
    guard f.count == 4 else { throw Failure("浏览器没有打开的标签页") }
    return f
  }
  let tab: [NSAppleEventDescriptor] = try wait("未等到目标页面加载完成，请检查网址与当前标签页", seconds: 20) {
    let t = try current()
    return !t[3].booleanValue && !t[1].string.isEmpty
      && (expected.isEmpty || expected == t[2].string) ? t : nil
  }
  let title = tab[1].string
  let web: AX = try wait("未找到对应页面的辅助功能内容") {
    guard let win = app.root.element("AXFocusedWindow") else { return nil }
    return try locate(app, win, "AXWebArea", title, 1).0
  }
  var headings = [String]()
  try walk(web) { el, _, _ in
    if el.role == "AXHeading" {
      let text = String((el.label.isEmpty ? el.text("AXValue") : el.label).prefix(160))
      if !text.isEmpty && !headings.contains(text) { headings.append(text) }
    }
    return headings.count >= 30
  }
  let after = try current()
  guard after[0].string == tab[0].string, after[2].string == tab[2].string else {
    throw Failure("标签页或网址已变化")
  }
  return ["title": title, "url": tab[2].string, "tabId": tab[0].int32Value, "headings": headings]
}
