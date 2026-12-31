import AppKit
import ApplicationServices

typealias Dict = [String: Any]
typealias AX = AXUIElement
typealias App = NSRunningApplication
let workspace = NSWorkspace.shared
struct Failure: LocalizedError {
  let message: String
  init(_ message: String) { self.message = message }
  var errorDescription: String? { message }
}
extension Dictionary where Key == String, Value == Any {
  func str(_ k: String) -> String { self[k] as? String ?? "" }
  func yes(_ k: String) -> Bool { self[k] as? Bool == true }
}
extension String {
  var clean: String { trimmingCharacters(in: .whitespacesAndNewlines) }
  var compact: String { filter { !$0.isWhitespace } }
}
func emit(_ value: Any) throws {
  var data = try JSONSerialization.data(withJSONObject: value, options: [.fragmentsAllowed])
  data.append(10)
  FileHandle.standardOutput.write(data)
}
func pause(_ seconds: Double) { RunLoop.current.run(until: Date(timeIntervalSinceNow: seconds)) }
func wait<T>(_ message: String, seconds: Double = 5, _ body: () throws -> T?) throws -> T {
  let end = Date(timeIntervalSinceNow: seconds)
  repeat {
    if let result = try body() { return result }
    pause(0.09)
  } while Date() < end
  throw Failure(message)
}
func requireAX() throws {
  if !AXIsProcessTrusted() { throw Failure("请在系统设置 → 隐私与安全性 → 辅助功能中允许 uTools") }
}
func runProgram(_ file: String, _ args: [String]) throws -> String {
  let p = Process()
  let pipe = Pipe()
  p.executableURL = URL(fileURLWithPath: file)
  p.arguments = args
  p.standardOutput = pipe
  try p.run()
  let data = pipe.fileHandleForReading.readDataToEndOfFile()
  p.waitUntilExit()
  guard p.terminationStatus == 0 else {
    throw Failure("系统命令执行失败：" + p.executableURL!.lastPathComponent)
  }
  return String(decoding: data, as: UTF8.self)
}
func perform(_ action: String, _ data: Dict) throws -> Any {
  let args = data["args"] as? [Any] ?? []
  if action.hasPrefix("app.") { return try application(action, args) }
  if action.hasPrefix("browser.") { return try browser(action, data) }
  if action.hasPrefix("system.") || action.hasPrefix("finder.") {
    return try systemAction(action, args.first)
  }
  if action == "apps" { return applications() }
  if action == "spotlight" {
    let folder = data.str("folder")
    let args = folder.isEmpty ? ["-0"] : ["-0", "-onlyin", folder]
    return try runProgram("/usr/bin/mdfind", args + [data.str("name")]).split(separator: "\0").map(
      String.init)
  }
  if action == "permissions" {
    return [
      "accessibility": AXIsProcessTrusted(), "input": CGPreflightListenEventAccess(),
      "screen": CGPreflightScreenCaptureAccess(),
    ]
  }
  try requireAX()
  if action == "pick" { return try pick(data.str("app"), data.str("target")) }
  return try control(action, data)
}
do {
  let args = CommandLine.arguments
  guard args.count >= 2 else { throw Failure("缺少操作") }
  if args[1] == "record" {
    try record(args)
  } else {
    let input = FileHandle.standardInput.readDataToEndOfFile()
    guard let data = try JSONSerialization.jsonObject(with: input) as? Dict else {
      throw Failure("参数无效")
    }
    try emit(perform(args[1], data))
  }
} catch {
  FileHandle.standardError.write(Data((error.localizedDescription + "\n").utf8))
  exit(1)
}
