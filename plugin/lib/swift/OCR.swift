import AppKit
import CoreGraphics
import Vision

#if canImport(ScreenCaptureKit)
  import ScreenCaptureKit
#endif

// Resolve the legacy capture symbol at runtime for older SDKs and systems.
func capture(_ rect: CGRect) throws -> CGImage {
  guard CGPreflightScreenCaptureAccess() else { throw Failure("请在系统设置中为 uTools 开启屏幕录制权限") }
  #if compiler(>=6.0.3) && canImport(ScreenCaptureKit)
    if #available(macOS 15.2, *) {
      let result = DispatchGroup()
      result.enter()
      var captured: CGImage?
      SCScreenshotManager.captureImage(in: rect) { image, _ in
        captured = image
        result.leave()
      }
      guard result.wait(timeout: .now() + 5) == .success, let image = captured else {
        throw Failure("无法读取窗口图像")
      }
      return image
    }
  #endif
  typealias Capture = @convention(c) (CGRect, UInt32, UInt32, UInt32) -> Unmanaged<CGImage>?
  guard let symbol = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "CGWindowListCreateImage"),
    let image = unsafeBitCast(symbol, to: Capture.self)(rect, 1, 0, 0)?.takeRetainedValue()
  else { throw Failure("无法读取窗口图像") }
  return image
}
func clickText(_ app: App, _ win: AX, _ query: String, _ index: Int) throws -> String {
  guard let frame = win.frame, !frame.isEmpty else { throw Failure("无法获取窗口位置") }
  try app.ensureFront()
  let request = VNRecognizeTextRequest()
  request.recognitionLanguages = ["zh-Hans", "en-US"]
  request.usesLanguageCorrection = false
  try VNImageRequestHandler(cgImage: capture(frame), options: [:]).perform([request])
  var points = [CGPoint]()
  for item in request.results ?? [] {
    guard let text = item.topCandidates(1).first else { continue }
    var start = text.string.startIndex
    while let range = text.string.range(of: query, range: start..<text.string.endIndex) {
      if let box = try text.boundingBox(for: range)?.boundingBox {
        points.append(
          CGPoint(
            x: frame.minX + box.midX * frame.width, y: frame.minY + (1 - box.midY) * frame.height))
      }
      start = range.upperBound
    }
  }
  points.sort { abs($0.y - $1.y) < 5 ? $0.x < $1.x : $0.y < $1.y }
  guard points.count >= index else { throw Failure("未识别到第 \(index) 个「\(query)」") }
  guard let current = app.root.element("AXFocusedWindow"), CFEqual(current, win), win.frame == frame
  else { throw Failure("识别期间窗口已变动") }
  try post(app, win, points[index - 1])
  return query
}
