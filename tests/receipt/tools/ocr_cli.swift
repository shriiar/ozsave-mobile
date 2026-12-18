// Runs the app's own receipt reader (modules/receipt-ai/ios/ReceiptOcr.swift) on photos, on the Mac.
// Apple Vision is the same on macOS and iOS, so this makes the OCR fixtures the tests use.
//   swiftc -O ../../../modules/receipt-ai/ios/ReceiptOcr.swift ocr_cli.swift -o /tmp/ocr_cli
//   /tmp/ocr_cli photo.jpg [more.jpg ...]   -> one JSON object per photo: { file, rows, quality }
import CoreGraphics
import Foundation
import ImageIO
import Vision

@main
struct OcrCli {
  static func main() throws {
    for path in CommandLine.arguments.dropFirst() {
      let url = URL(fileURLWithPath: path)
      guard let src = CGImageSourceCreateWithURL(url as CFURL, nil),
            let cg = CGImageSourceCreateImageAtIndex(src, 0, nil) else {
        FileHandle.standardError.write("can't open \(path)\n".data(using: .utf8)!)
        continue
      }
      let props = CGImageSourceCopyPropertiesAtIndex(src, 0, nil) as? [CFString: Any]
      let raw = (props?[kCGImagePropertyOrientation] as? UInt32) ?? 1
      let orientation = CGImagePropertyOrientation(rawValue: raw) ?? .up
      let turned = [5, 6, 7, 8].contains(Int(raw))
      let w = Double(turned ? cg.height : cg.width), h = Double(turned ? cg.width : cg.height)
      var out = try ReceiptOcr.recognize(cg, orientation: orientation, width: w, height: h)
      out["file"] = url.lastPathComponent
      let data = try JSONSerialization.data(withJSONObject: out, options: [.sortedKeys])
      print(String(decoding: data, as: UTF8.self))
    }
  }
}
