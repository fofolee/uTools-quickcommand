import AppKit
import Carbon

// Local receiver only. Exercise the input method with fixed virtual keys.
// Select a Chinese pinyin input source that commits Latin text with Return.
// Run with swift tests/fixtures/macKeyReplay.swift
func sourceID() -> String {
  let source = TISCopyCurrentKeyboardInputSource().takeRetainedValue()
  guard let p = TISGetInputSourceProperty(source, kTISPropertyInputSourceID) else { return "unknown" }
  return Unmanaged<CFString>.fromOpaque(p).takeUnretainedValue() as String
}

final class Receiver: NSTextView {
  var downs: [UInt16] = []
  var ups: [UInt16] = []
  var returns = 0
  var compositions = 0
  override func keyDown(with event: NSEvent) {
    downs.append(event.keyCode)
    super.keyDown(with: event)
  }
  override func keyUp(with event: NSEvent) {
    ups.append(event.keyCode)
    super.keyUp(with: event)
  }
  override func setMarkedText(_ string: Any, selectedRange: NSRange, replacementRange: NSRange) {
    compositions += 1
    super.setMarkedText(string, selectedRange: selectedRange, replacementRange: replacementRange)
  }
  override func insertNewline(_ sender: Any?) { returns += 1 }
}
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 460, height: 120),
  styleMask: [.titled], backing: .buffered, defer: false)
window.title = "键码回放测试 · 仅本窗口接收"
let field = Receiver(frame: window.contentView!.bounds)
field.font = .systemFont(ofSize: 22)
field.isAutomaticSpellingCorrectionEnabled = false
window.contentView = field
window.center()
app.finishLaunching()
app.activate(ignoringOtherApps: true)
window.makeKeyAndOrderFront(nil)
window.makeFirstResponder(field)
let trials: [[CGKeyCode]] = [
  [kVK_ANSI_B, kVK_ANSI_I, kVK_ANSI_L, kVK_ANSI_I, kVK_Return].map { CGKeyCode($0) },
  [kVK_ANSI_B, kVK_ANSI_I, kVK_Return, kVK_ANSI_L, kVK_ANSI_I, kVK_Return].map { CGKeyCode($0) },
  [kVK_ANSI_B, kVK_ANSI_I, kVK_ANSI_L, kVK_ANSI_I, kVK_Return, kVK_Return].map { CGKeyCode($0) }
]
var success = true
func play(_ index: Int, _ edge: Int) {
  guard app.isActive, window.isKeyWindow, window.firstResponder === field else {
    print("Receiver not focused, stopping")
    exit(2)
  }
  let keys = trials[index]
  if edge == 0 {
    print("trial", index + 1, "source", sourceID())
    field.string = ""
    field.downs = []
    field.ups = []
    field.returns = 0
    field.compositions = 0
  }
  if edge == keys.count * 2 {
    print("result", field.string == "bili", "marked updates", field.compositions,
          "still marked", field.hasMarkedText(), "extra returns", field.returns)
    print("down", field.downs, "up", field.ups)
    let expectedReturns = index == 2 ? 1 : 0
    success = success && field.downs == keys && field.ups == keys && field.string == "bili"
      && field.compositions > 0 && !field.hasMarkedText() && field.returns == expectedReturns
    if index + 1 == trials.count { exit(success ? 0 : 1) }
    play(index + 1, 0)
    return
  }
  let down = edge % 2 == 0
  guard let event = CGEvent(keyboardEventSource: nil, virtualKey: keys[edge / 2], keyDown: down)
    else { exit(3) }
  event.flags = []
  event.postToPid(getpid())
  let delay = edge + 1 == keys.count * 2 ? 0.6 : down ? 0.065 : 0.14
  DispatchQueue.main.asyncAfter(deadline: .now() + delay) { play(index, edge + 1) }
}
DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { play(0, 0) }
DispatchQueue.main.asyncAfter(deadline: .now() + 10) { exit(4) }
app.run()
