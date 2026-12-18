import CoreGraphics
import Foundation
import Vision

/// On-device text recognition (Apple Vision) that gives back the receipt's rows in reading order.
/// Vision reports a receipt's names column and prices column as separate blocks; this puts each
/// price back on the row of the name next to it, even when the photo is tilted.
enum ReceiptOcr {
  struct Piece {
    let text: String
    let x0: Double
    let x1: Double
    let cy: Double
    let h: Double
  }

  static func recognizeRows(_ image: CGImage, orientation: CGImagePropertyOrientation, width: Double, height: Double) throws -> [String] {
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = true
    try VNImageRequestHandler(cgImage: image, orientation: orientation, options: [:]).perform([request])
    return rows(from: request.results ?? [], width: width, height: height)
  }

  /// The rows, plus measurements of the photo that the app turns into plain-words tips
  /// ("too dark", "blurry", "take a closer picture"...). Nothing here leaves the phone.
  static func recognize(_ image: CGImage, orientation: CGImagePropertyOrientation, width: Double, height: Double) throws -> [String: Any] {
    let text = VNRecognizeTextRequest()
    text.recognitionLevel = .accurate
    text.usesLanguageCorrection = true
    let document = VNDetectDocumentSegmentationRequest()
    try VNImageRequestHandler(cgImage: image, orientation: orientation, options: [:]).perform([text, document])
    let observations = text.results ?? []
    let fixes = rereadDamagedNumbers(image, orientation: orientation, observations: observations)
    let rows = rows(from: observations, width: width, height: height, fixes: fixes)
    let quality = PhotoQuality.measure(
      image: image,
      orientation: orientation,
      text: observations,
      document: document.results?.first,
      width: width,
      height: height
    )
    return ["rows": rows, "quality": quality]
  }

  /// Vision sometimes garbles one number on an otherwise clean photo ("292.65" read as "292.6šśŚę").
  /// Reading just that line again almost always gets it right. At most 12 lines, so a scan stays quick.
  static func rereadDamagedNumbers(_ image: CGImage, orientation: CGImagePropertyOrientation, observations: [VNRecognizedTextObservation]) -> [Int: String] {
    var fixes: [Int: String] = [:]
    for (i, o) in observations.enumerated() where fixes.count < 12 {
      guard let text = o.topCandidates(1).first?.string, looksDamaged(text) else { continue }
      let again = VNRecognizeTextRequest()
      again.recognitionLevel = .accurate
      again.usesLanguageCorrection = false
      again.regionOfInterest = o.boundingBox.insetBy(dx: -0.01, dy: -0.004).intersection(CGRect(x: 0, y: 0, width: 1, height: 1))
      guard (try? VNImageRequestHandler(cgImage: image, orientation: orientation, options: [:]).perform([again])) != nil else { continue }
      let read = (again.results ?? []).compactMap { $0.topCandidates(1).first?.string }.joined(separator: " ")
      if !read.isEmpty, !looksDamaged(read) { fixes[i] = read }
    }
    return fixes
  }

  /// A number with stray letters or symbols stuck to it, or a price with one decimal digit ("5.5e", "1.-";
  /// not sizes like "2.5L" or "1.5kg")
  static func looksDamaged(_ text: String) -> Bool {
    guard text.rangeOfCharacter(from: .decimalDigits) != nil else { return false }
    let odd = text.unicodeScalars.contains { $0.value > 0x7E && !"’‘“”–—€£$".unicodeScalars.contains($0) }
    if odd { return true }
    return text.range(of: #"\d[.,]\d(?:(?![Ll]\b|[Kk]?[Gg]\b|[Mm][Ll]\b)[A-Za-z]|[.,\-]|$)"#, options: .regularExpression) != nil
  }

  static func rows(from observations: [VNRecognizedTextObservation], width W: Double, height H: Double, fixes: [Int: String] = [:]) -> [String] {
    struct Raw { let text: String; let tl: CGPoint; let tr: CGPoint; let bl: CGPoint; let br: CGPoint }
    let raws: [Raw] = observations.enumerated().compactMap { (i, o) in
      guard let text = (fixes[i] ?? o.topCandidates(1).first?.string)?.trimmingCharacters(in: .whitespaces), !text.isEmpty else { return nil }
      func px(_ p: CGPoint) -> CGPoint { CGPoint(x: Double(p.x) * W, y: Double(p.y) * H) }  // y grows upwards
      return Raw(text: text, tl: px(o.topLeft), tr: px(o.topRight), bl: px(o.bottomLeft), br: px(o.bottomRight))
    }
    if raws.isEmpty { return [] }

    // How much the receipt is tilted: the median slope of the longer text lines.
    var slopes: [Double] = []
    for r in raws {
      let dx = Double(r.br.x - r.bl.x), dy = Double(r.br.y - r.bl.y)
      let w = hypot(dx, dy), h = hypot(Double(r.tl.x - r.bl.x), Double(r.tl.y - r.bl.y))
      if dx > 0, w > 2.5 * h { slopes.append(atan2(dy, dx)) }
    }
    var angle = median(slopes) ?? 0
    angle = max(-0.45, min(0.45, angle))  // ±25°
    let c = cos(angle), s = sin(angle)
    func level(_ p: CGPoint) -> (Double, Double) {  // rotate by -angle
      let x = Double(p.x), y = Double(p.y)
      return (x * c + y * s, -x * s + y * c)
    }

    let pieces: [Piece] = raws.map { r in
      let pts = [r.tl, r.tr, r.bl, r.br].map(level)
      let xs = pts.map { $0.0 }, ys = pts.map { $0.1 }
      let top = (pts[0].1 + pts[1].1) / 2, bottom = (pts[2].1 + pts[3].1) / 2
      return Piece(text: r.text, x0: xs.min()!, x1: xs.max()!, cy: (ys.min()! + ys.max()!) / 2, h: max(1, top - bottom))
    }
    let lineH = median(pieces.map { $0.h }) ?? 10

    // Top to bottom; a piece joins a row when it sits at the same height and doesn't overlap it sideways.
    var rows: [[Piece]] = []
    for p in pieces.sorted(by: { $0.cy > $1.cy }) {
      var best: Int? = nil
      var bestDist = Double.infinity
      for (i, row) in rows.enumerated() {
        let d = abs(meanY(row) - p.cy)
        let overlaps = row.contains { min($0.x1, p.x1) - max($0.x0, p.x0) > 0.3 * lineH }
        if d < 0.55 * lineH, !overlaps, d < bestDist { best = i; bestDist = d }
      }
      if let i = best { rows[i].append(p) } else { rows.append([p]) }
    }

    let ordered = rows.sorted { meanY($0) > meanY($1) }
    return ordered.map { row in joinRow(row.sorted { $0.x0 < $1.x0 }) }
  }

  private static func meanY(_ row: [Piece]) -> Double {
    let sum: Double = row.reduce(0.0) { $0 + $1.cy }
    return sum / Double(row.count)
  }

  /// Pieces far apart (a name and its price) get a wide gap, like on the paper.
  private static func joinRow(_ row: [Piece]) -> String {
    var line = ""
    var prev: Piece? = nil
    for p in row {
      if let q = prev {
        let chars = Double(max(1, q.text.count))
        let charW: Double = (q.x1 - q.x0) / chars
        let gap: Double = p.x0 - q.x1
        line += gap > 2 * charW ? "   " : " "
      }
      line += p.text
      prev = p
    }
    return line
  }

  private static func median(_ values: [Double]) -> Double? {
    if values.isEmpty { return nil }
    let v = values.sorted()
    return v.count % 2 == 1 ? v[v.count / 2] : (v[v.count / 2 - 1] + v[v.count / 2]) / 2
  }
}

/// Measurements of a receipt photo, for plain-words tips in the app. Numbers only: no text, no pixels
/// leave this function. The app decides what counts as "too dark" or "blurry" (photoCheck.ts), so the
/// limits can be tuned and tested without rebuilding.
///
/// Coordinates from Vision are 0...1 in the upright photo, origin bottom-left.
enum PhotoQuality {
  static func measure(
    image: CGImage,
    orientation: CGImagePropertyOrientation,
    text: [VNRecognizedTextObservation],
    document: VNRectangleObservation?,
    width W: Double,
    height H: Double
  ) -> [String: Any] {
    var q: [String: Any] = ["width": W, "height": H, "textCount": text.count]

    // Text: how big, how sure, how straight
    var heights: [Double] = []
    var angles: [Double] = []
    var confidences: [Double] = []
    var top = 0.0, bottom = 1.0, left = 1.0, right = 0.0
    for o in text {
      let tl = o.topLeft, bl = o.bottomLeft, br = o.bottomRight
      let h = hypot(Double(tl.x - bl.x) * W, Double(tl.y - bl.y) * H)
      let dx = Double(br.x - bl.x) * W, dy = Double(br.y - bl.y) * H
      heights.append(h / H)
      if dx > 0, hypot(dx, dy) > 2.5 * h { angles.append(atan2(dy, dx) * 180 / .pi) }
      confidences.append(Double(o.topCandidates(1).first?.confidence ?? 0))
      let b = o.boundingBox
      top = max(top, Double(b.maxY)); bottom = min(bottom, Double(b.minY))
      left = min(left, Double(b.minX)); right = max(right, Double(b.maxX))
    }
    if !text.isEmpty {
      let medianH = median(heights) ?? 0
      q["textHeight"] = medianH  // share of the photo's height
      q["textHeightPx"] = medianH * H
      q["meanConfidence"] = confidences.reduce(0, +) / Double(confidences.count)
      q["lowConfidenceShare"] = Double(confidences.filter { $0 < 0.5 }.count) / Double(confidences.count)
      q["textTop"] = top; q["textBottom"] = bottom; q["textLeft"] = left; q["textRight"] = right
      if let a = median(angles) {
        q["tiltDegrees"] = a
        // Spread of line angles: a crumpled or curled receipt has lines going every which way
        q["angleSpread"] = median(angles.map { abs($0 - a) }) ?? 0
      }
    }

    // The receipt's outline: how much of the photo it fills, whether it runs off an edge, how angled
    if let d = document, d.confidence > 0.5 {
      let pts = [d.topLeft, d.topRight, d.bottomRight, d.bottomLeft].map { CGPoint(x: Double($0.x) * W, y: Double($0.y) * H) }
      func len(_ a: CGPoint, _ b: CGPoint) -> Double { hypot(Double(a.x - b.x), Double(a.y - b.y)) }
      let topLen = len(pts[0], pts[1]), bottomLen = len(pts[3], pts[2])
      let leftLen = len(pts[0], pts[3]), rightLen = len(pts[1], pts[2])
      var area = 0.0
      for i in 0..<4 { let a = pts[i], b = pts[(i + 1) % 4]; area += Double(a.x * b.y - b.x * a.y) }
      q["documentArea"] = abs(area) / 2 / (W * H)
      q["documentAspect"] = ((leftLen + rightLen) / 2) / max(1, (topLen + bottomLen) / 2)
      q["documentSkew"] = max(1 - min(topLen, bottomLen) / max(1, max(topLen, bottomLen)),
                              1 - min(leftLen, rightLen) / max(1, max(leftLen, rightLen)))
      let edge = 0.015
      let ys = [d.topLeft, d.topRight, d.bottomLeft, d.bottomRight].map { Double($0.y) }
      let xs = [d.topLeft, d.topRight, d.bottomLeft, d.bottomRight].map { Double($0.x) }
      q["documentTouches"] = [
        "top": ys.max()! > 1 - edge, "bottom": ys.min()! < edge,
        "left": xs.min()! < edge, "right": xs.max()! > 1 - edge,
      ]
    }

    // Pixels: brightness, glare, faded print, blur. Sampled so a line of text is about 24 pixels tall,
    // because what matters for reading is blur compared with the size of the letters.
    let medianH = (q["textHeight"] as? Double) ?? 0
    let fullMax = max(W, H)
    var scale = medianH > 0 ? 24 / (medianH * H) : 1200 / fullMax
    scale = min(1, max(scale, 600 / fullMax), 2400 / fullMax)
    guard let g = Gray(image, orientation: orientation, width: W, height: H, scale: scale) else { return q }

    let region: CGRect = {
      if let d = document, d.confidence > 0.5 { return d.boundingBox }
      if !text.isEmpty { return CGRect(x: left, y: bottom, width: right - left, height: top - bottom) }
      return CGRect(x: 0, y: 0, width: 1, height: 1)
    }()
    q["brightness"] = g.mean(nil) / 255
    let paper = g.stats(region)
    q["regionBrightness"] = paper.mean / 255
    q["clippedShare"] = paper.clipped
    q["regionDarkShare"] = paper.dark

    // Inside the words: ink against paper, and how sharp the edges of the letters are
    var contrasts: [Double] = []
    var sharpness: [Double] = []
    for o in text.sorted(by: { $0.boundingBox.width > $1.boundingBox.width }).prefix(40) {
      if let s = g.letters(o.boundingBox) {
        contrasts.append(s.contrast / 255)
        if s.contrast > 25 { sharpness.append(s.edge) }
      }
    }
    if let c = median(contrasts) { q["inkContrast"] = c }
    if let s = median(sharpness) { q["sharpness"] = s }
    return q
  }

  static func median(_ values: [Double]) -> Double? {
    if values.isEmpty { return nil }
    let v = values.sorted()
    return v.count % 2 == 1 ? v[v.count / 2] : (v[v.count / 2 - 1] + v[v.count / 2]) / 2
  }

  /// The photo in grey, upright, scaled down. Row 0 is the top.
  struct Gray {
    let px: [UInt8]
    let w: Int
    let h: Int

    init?(_ image: CGImage, orientation: CGImagePropertyOrientation, width W: Double, height H: Double, scale: Double) {
      let w = max(1, Int((W * scale).rounded())), h = max(1, Int((H * scale).rounded()))
      var buffer = [UInt8](repeating: 0, count: w * h)
      let ok: Bool = buffer.withUnsafeMutableBytes { raw in
        guard let ctx = CGContext(
          data: raw.baseAddress, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w,
          space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue
        ) else { return false }
        ctx.interpolationQuality = .medium
        let gw = CGFloat(w), gh = CGFloat(h)
        switch orientation {
        case .down, .downMirrored:
          ctx.translateBy(x: gw, y: gh); ctx.rotate(by: .pi)
          ctx.draw(image, in: CGRect(x: 0, y: 0, width: gw, height: gh))
        case .right, .rightMirrored:  // shown turned 90° clockwise
          ctx.translateBy(x: 0, y: gh); ctx.rotate(by: -.pi / 2)
          ctx.draw(image, in: CGRect(x: 0, y: 0, width: gh, height: gw))
        case .left, .leftMirrored:  // shown turned 90° anticlockwise
          ctx.translateBy(x: gw, y: 0); ctx.rotate(by: .pi / 2)
          ctx.draw(image, in: CGRect(x: 0, y: 0, width: gh, height: gw))
        default:
          ctx.draw(image, in: CGRect(x: 0, y: 0, width: gw, height: gh))
        }
        return true
      }
      if !ok { return nil }
      self.px = buffer; self.w = w; self.h = h
    }

    /// Vision box (0...1, origin bottom-left) -> pixel rows and columns
    func pixels(_ r: CGRect, pad: Double = 0) -> (x0: Int, x1: Int, y0: Int, y1: Int)? {
      let x0 = max(0, Int((Double(r.minX) - pad) * Double(w))), x1 = min(w, Int((Double(r.maxX) + pad) * Double(w)))
      let y0 = max(0, Int((1 - Double(r.maxY) - pad) * Double(h))), y1 = min(h, Int((1 - Double(r.minY) + pad) * Double(h)))
      return x1 - x0 >= 3 && y1 - y0 >= 3 ? (x0, x1, y0, y1) : nil
    }

    func mean(_ r: CGRect?) -> Double {
      var sum = 0, n = 0
      let b = r.flatMap { pixels($0) } ?? (0, w, 0, h)
      var y = b.y0
      while y < b.y1 { var x = b.x0; while x < b.x1 { sum += Int(px[y * w + x]); n += 1; x += 2 }; y += 2 }
      return n > 0 ? Double(sum) / Double(n) : 0
    }

    /// Mean, share blown out to white (glare), share nearly black
    func stats(_ r: CGRect) -> (mean: Double, clipped: Double, dark: Double) {
      guard let b = pixels(r) else { return (0, 0, 0) }
      var sum = 0, n = 0, clipped = 0, dark = 0
      var y = b.y0
      while y < b.y1 {
        var x = b.x0
        while x < b.x1 { let v = Int(px[y * w + x]); sum += v; n += 1; if v >= 250 { clipped += 1 }; if v < 40 { dark += 1 }; x += 2 }
        y += 2
      }
      return n > 0 ? (Double(sum) / Double(n), Double(clipped) / Double(n), Double(dark) / Double(n)) : (0, 0, 0)
    }

    /// Inside one line of text: paper minus ink brightness, and the steepest edges compared with that
    /// difference (about 0.5 for crisp letters, under 0.15 for a blurry photo).
    func letters(_ r: CGRect) -> (contrast: Double, edge: Double)? {
      guard let b = pixels(r, pad: 0.002), b.y1 - b.y0 >= 6 else { return nil }
      var values: [UInt8] = []
      var grads: [Int] = []
      values.reserveCapacity((b.x1 - b.x0) * (b.y1 - b.y0))
      for y in b.y0..<b.y1 {
        for x in b.x0..<b.x1 {
          values.append(px[y * w + x])
          if x > b.x0, x < b.x1 - 1, y > b.y0, y < b.y1 - 1 {
            let gx = abs(Int(px[y * w + x + 1]) - Int(px[y * w + x - 1]))
            let gy = abs(Int(px[(y + 1) * w + x]) - Int(px[(y - 1) * w + x]))
            grads.append(max(gx, gy))
          }
        }
      }
      if values.count < 20 || grads.isEmpty { return nil }
      values.sort(); grads.sort()
      let ink = Double(values[values.count * 5 / 100]), paper = Double(values[values.count * 90 / 100])
      let contrast = paper - ink
      let steep = Double(grads[min(grads.count - 1, grads.count * 97 / 100)]) / 2
      return (contrast, contrast > 0 ? min(1, steep / contrast) : 0)
    }
  }
}
