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

  static func rows(from observations: [VNRecognizedTextObservation], width W: Double, height H: Double) -> [String] {
    struct Raw { let text: String; let tl: CGPoint; let tr: CGPoint; let bl: CGPoint; let br: CGPoint }
    let raws: [Raw] = observations.compactMap { o in
      guard let text = o.topCandidates(1).first?.string.trimmingCharacters(in: .whitespaces), !text.isEmpty else { return nil }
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
