import AppKit

let app = NSApplication.shared
app.setActivationPolicy(.regular)
let window = NSWindow(
  contentRect: NSRect(x: 90, y: 130, width: 370, height: 156), styleMask: [.titled, .closable],
  backing: .buffered, defer: false)
window.title = "快捷命令 · 本机自动化测试"
let field = NSTextField(frame: NSRect(x: 20, y: 95, width: 320, height: 26))
field.placeholderString = "测试输入"
field.setAccessibilityIdentifier("test-field")
let secret = NSSecureTextField(frame: NSRect(x: 20, y: 55, width: 320, height: 26))
let result = NSTextField(labelWithString: "等待测试")
result.frame = NSRect(x: 170, y: 18, width: 160, height: 24)
// An editor that handles typing without exposing a readable AX text value.
class CustomEditor: NSView {
  override var acceptsFirstResponder: Bool { true }
  override func keyDown(with event: NSEvent) {}
}
let editor = CustomEditor(frame: .zero)
window.contentView!.addSubview(editor)
class Handler: NSObject {
  @objc func click(_ sender: Any) {
    window.makeFirstResponder(editor)
    field.placeholderString = "提示已变化"
    button.title = "重新验证"
    result.stringValue = field.stringValue == "中文 Swift Test" ? "验证通过" : "验证失败"
  }
}
let handler = Handler()
let button = NSButton(title: "验证", target: handler, action: #selector(Handler.click(_:)))
button.setAccessibilityIdentifier("verify")
button.frame = NSRect(x: 20, y: 12, width: 125, height: 34)
for view in [field, secret, result, button] { window.contentView!.addSubview(view) }
window.makeKeyAndOrderFront(nil)
app.activate(ignoringOtherApps: true)
DispatchQueue.main.asyncAfter(deadline: .now() + 30) { app.terminate(nil) }
app.run()
