import ExpoModulesCore
import UIKit
import os
#if canImport(FoundationModels)
import FoundationModels
#endif

/// Which reader ran and why, for diagnosing scans on a phone or in the Simulator. Numbers and reasons only,
/// never receipt text. Read it in Console.app, or:
///   xcrun simctl spawn booted log stream --level info --predicate 'subsystem == "com.shriiar.ozsave"'
let receiptLog = Logger(subsystem: "com.shriiar.ozsave", category: "ReceiptAI")

/// Reads a receipt's OCR text into items with Apple's on-device model (Apple Intelligence, iOS 26+).
/// Nothing leaves the phone. On phones without Apple Intelligence, JS falls back to its own parser.
public class ReceiptAiModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ReceiptAi")

    /// Text recognition on the photo (Apple Vision, iOS 16+), as the receipt's rows in reading order.
    AsyncFunction("readReceiptRows") { (uri: String) throws -> [String] in
      let path = uri.hasPrefix("file://") ? (URL(string: uri)?.path ?? uri) : uri
      guard let image = UIImage(contentsOfFile: path), let cg = image.cgImage else {
        throw ReceiptPhotoException()
      }
      return try ReceiptOcr.recognizeRows(
        cg,
        orientation: CGImagePropertyOrientation(image.imageOrientation),
        width: Double(image.size.width),
        height: Double(image.size.height)
      )
    }

    /// The rows plus measurements of the photo (brightness, blur, size...) for plain-words photo tips.
    AsyncFunction("readReceipt") { (uri: String) throws -> [String: Any] in
      let path = uri.hasPrefix("file://") ? (URL(string: uri)?.path ?? uri) : uri
      guard let image = UIImage(contentsOfFile: path), let cg = image.cgImage else {
        throw ReceiptPhotoException()
      }
      let started = Date()
      let result = try ReceiptOcr.recognize(
        cg,
        orientation: CGImagePropertyOrientation(image.imageOrientation),
        width: Double(image.size.width),
        height: Double(image.size.height)
      )
      let rows = (result["rows"] as? [String])?.count ?? 0
      receiptLog.info("read photo: \(rows) rows in \(String(format: "%.1f", Date().timeIntervalSince(started)))s")
      return result
    }

    /// "available", or why not: "deviceNotEligible", "appleIntelligenceNotEnabled", "modelNotReady",
    /// "unavailable" (another reason) or "unsupportedOS" (older than iOS 26).
    Function("availability") { () -> String in
      #if canImport(FoundationModels)
      if #available(iOS 26.0, *) {
        return ReceiptAiParser.availability()
      }
      #endif
      return "unsupportedOS"
    }

    /// The app's own notes on which reader it used and why (no receipt text), into the same log.
    Function("log") { (message: String) in
      receiptLog.notice("\(message, privacy: .public)")
    }

    /// Loads the model ahead of time, so the first scan is quicker. Safe to call when unavailable.
    Function("prewarm") {
      #if canImport(FoundationModels)
      if #available(iOS 26.0, *) {
        ReceiptAiParser.prewarm()
      }
      #endif
    }

    /// OCR text (one line per row) -> JSON string: { store, date, items[{name, amount, category}], adjustments[{label, amount}], total }.
    /// Untrusted until JS checks it, same as before with DeepSeek.
    AsyncFunction("parseReceipt") { (text: String) async throws -> String in
      #if canImport(FoundationModels)
      if #available(iOS 26.0, *) {
        return try await ReceiptAiParser.parse(text)
      }
      #endif
      receiptLog.notice("Apple Intelligence: not on this iOS version")
      throw ReceiptAiUnavailableException()
    }

    /// A spoken sentence -> JSON string: { name, amount, category, paidBy, sharedWith[], everyone, when }.
    /// Untrusted until JS checks it.
    AsyncFunction("parseSpokenCost") { (sentence: String, housemates: [String], today: String) async throws -> String in
      #if canImport(FoundationModels)
      if #available(iOS 26.0, *) {
        return try await SpokenCostAi.parse(sentence: sentence, housemates: housemates, today: today)
      }
      #endif
      throw ReceiptAiUnavailableException()
    }

    /// Loads the model for voice ahead of time (when the mic opens). Safe to call when unavailable.
    Function("prewarmVoice") {
      #if canImport(FoundationModels)
      if #available(iOS 26.0, *) {
        SpokenCostAi.prewarm()
      }
      #endif
    }
  }
}

final class ReceiptAiUnavailableException: Exception, @unchecked Sendable {
  override var reason: String {
    "Apple Intelligence isn't available on this device."
  }
}

/// The message starts with a code in brackets ("[assetsMissing] ...") so the app can tell a problem
/// that will last (no model on this device) from a one-off (took too long).
final class ReceiptAiFailedException: GenericException<String>, @unchecked Sendable {
  override var reason: String {
    "Apple Intelligence couldn't read the receipt: \(param)"
  }
}

#if canImport(FoundationModels)

/// Must match CostCategory on the server.
let costCategories = [
  "groceries", "rent", "utilities", "transport", "private_transport", "eating_out", "shopping", "health",
  "entertainment", "education", "subscriptions", "personal_care", "insurance", "travel", "other",
]

@available(iOS 26.0, *)
@Generable
struct AIReceiptItem {
  @Guide(description: "Short, clear product name in title case, at most 20 characters, e.g. \"Milk 2L\" or \"Basmati Rice 5kg\". Fix obvious OCR typos.")
  var name: String

  @Guide(description: "Line total in dollars for this product, e.g. 5.50 for \"2 @ 2.75\"")
  var amount: Double

  @Guide(.anyOf(costCategories))
  var category: String
}

@available(iOS 26.0, *)
@Generable
struct AIReceiptAdjustment {
  @Guide(description: "Short label, e.g. \"Discount\", \"Card surcharge\", \"Delivery\"")
  var label: String

  @Guide(description: "Dollars. Negative for discounts and savings, positive for surcharges, delivery or tips.")
  var amount: Double
}

@available(iOS 26.0, *)
@Generable
struct AIReceipt {
  @Guide(description: "Store or business name as printed, or an empty string if unknown")
  var store: String

  @Guide(description: "Purchase date as YYYY-MM-DD, or an empty string if not printed. Australian receipts write dates as DD/MM/YYYY.")
  var date: String

  @Guide(description: "Every purchased product, in receipt order, each one once", .maximumCount(60))
  var items: [AIReceiptItem]

  @Guide(description: "Discounts, surcharges, delivery or tips. Not products.", .maximumCount(10))
  var adjustments: [AIReceiptAdjustment]

  @Guide(description: "Final amount paid as printed (TOTAL / AMOUNT DUE), not the subtotal. 0 if not printed.")
  var total: Double
}

@available(iOS 26.0, *)
enum ReceiptAiParser {
  static let instructions = """
  You turn OCR text from a shopping receipt into structured data for a shared-expenses app in Australia.

  The text is one row per product, top to bottom, usually "NAME (QUANTITY @ UNIT PRICE)   LINE TOTAL". \
  The price at the end of the row is that product's line total; the price inside the brackets is \
  only the unit price. Each row is one product: list it once, with the line total.

  The text may not be a receipt at all (a screenshot, a note, a menu). If it has no purchased \
  products with prices, return no items. Only list products whose names are in the text.

  Rules:
  - One item per product row. The amount is the line total at the end of the row, never the unit price.
  - If a row has no price at the end, the amount is quantity × unit price ("2 @ 2.75" is 5.50).
  - Weighed items: the amount is the line total, not the price per kg.
  - Ignore subtotal, GST, payment method, card, EFTPOS, change, cash, rounding and loyalty points lines.
  - Discounts, price reductions, multi-buy and loyalty savings are adjustments with negative amounts, not items.
  - Card surcharges, delivery fees and tips are adjustments with positive amounts, not items.
  - A voided or cancelled product is not an item.
  - Never invent items or prices that are not in the text. List each product once.
  """

  /// The model can get stuck repeating itself; never let a scan wait longer than this. Longer receipts
  /// get longer: about 15 s plus half a second a row, at most 60 s.
  static func timeoutSeconds(rows: Int) -> UInt64 {
    UInt64(min(60, 15 + rows / 2))
  }

  /// Receipts list wine, cigarettes and medicines; the default filter can refuse those. Turning text into
  /// a list is what this setting is for.
  static var model: SystemLanguageModel {
    SystemLanguageModel(guardrails: .permissiveContentTransformations)
  }

  static func availability() -> String {
    let value: String
    switch model.availability {
    case .available:
      value = "available"
    case .unavailable(.deviceNotEligible):
      value = "deviceNotEligible"
    case .unavailable(.appleIntelligenceNotEnabled):
      value = "appleIntelligenceNotEnabled"
    case .unavailable(.modelNotReady):
      value = "modelNotReady"
    case .unavailable:
      value = "unavailable"
    }
    receiptLog.info("Apple Intelligence availability: \(value, privacy: .public)")
    return value
  }

  static func prewarm() {
    guard case .available = model.availability else { return }
    LanguageModelSession(model: model, instructions: instructions).prewarm()
  }

  /// A short code for why it failed, then the error chain (domains and codes only, no receipt text).
  /// "assetsMissing": the model says it's available but its files aren't on the device. This is what
  /// the Simulator does when the Mac's own Apple Intelligence model isn't downloaded.
  static func describe(_ error: Error) -> String {
    var chain: [String] = []
    var next: NSError? = error as NSError
    while let e = next, chain.count < 6 {
      chain.append("\(e.domain) \(e.code)")
      next = (e.userInfo[NSUnderlyingErrorKey] as? NSError) ?? (e.userInfo[NSMultipleUnderlyingErrorsKey] as? [NSError])?.first
    }
    let trail = chain.joined(separator: " > ")
    if let g = error as? LanguageModelSession.GenerationError {
      let code: String
      switch g {
      case .exceededContextWindowSize: code = "contextTooLong"
      case .assetsUnavailable: code = "assetsUnavailable"
      case .guardrailViolation: code = "guardrail"
      case .unsupportedGuide: code = "unsupportedGuide"
      case .unsupportedLanguageOrLocale: code = "unsupportedLanguage"
      case .decodingFailure: code = "decodingFailure"
      case .rateLimited: code = "rateLimited"
      case .concurrentRequests: code = "busy"
      case .refusal: code = "refusal"
      @unknown default: code = "generationError"
      }
      return "[\(code)] \(trail)"
    }
    if trail.contains("ModelManager") || trail.contains("OnDeviceInferenceAssetRepository") || trail.contains("SensitiveContentAnalysisML") {
      return "[assetsMissing] \(trail)"
    }
    return "[failed] \(trail)"
  }

  static func parse(_ text: String) async throws -> String {
    guard case .available = model.availability else {
      receiptLog.notice("Apple Intelligence: not available, \(availability(), privacy: .public)")
      throw ReceiptAiUnavailableException()
    }

    let rows = text.split(separator: "\n").count
    let limit = timeoutSeconds(rows: rows)
    let started = Date()
    receiptLog.notice("Apple Intelligence: reading \(rows) rows (limit \(limit)s)")
    let prompt = "Receipt text:\n\(text)"
    let receipt: AIReceipt
    do {
      receipt = try await withThrowingTaskGroup(of: AIReceipt.self) { group in
        group.addTask {
          let session = LanguageModelSession(model: model, instructions: instructions)
          return try await session.respond(
            to: prompt,
            generating: AIReceipt.self,
            options: GenerationOptions(sampling: .greedy, maximumResponseTokens: 1800)
          ).content
        }
        group.addTask {
          try await Task.sleep(nanoseconds: limit * 1_000_000_000)
          throw ReceiptAiTimeoutError()
        }
        defer { group.cancelAll() }
        guard let first = try await group.next() else { throw ReceiptAiTimeoutError() }
        return first
      }
    } catch is ReceiptAiTimeoutError {
      receiptLog.error("Apple Intelligence: [timeout] after \(limit)s")
      throw ReceiptAiFailedException("[timeout] took longer than \(limit)s")
    } catch {
      let why = describe(error)
      receiptLog.error("Apple Intelligence failed: \(why, privacy: .public)")
      throw ReceiptAiFailedException(why)
    }
    let secs = String(format: "%.1f", Date().timeIntervalSince(started))
    receiptLog.notice("Apple Intelligence: \(receipt.items.count) items in \(secs, privacy: .public)s")

    let json: [String: Any] = [
      "store": receipt.store,
      "date": receipt.date,
      "items": receipt.items.map { ["name": $0.name, "amount": $0.amount, "category": $0.category] },
      "adjustments": receipt.adjustments.map { ["label": $0.label, "amount": $0.amount] },
      "total": receipt.total,
    ]
    let data = try JSONSerialization.data(withJSONObject: json)
    return String(decoding: data, as: UTF8.self)
  }
}

struct ReceiptAiTimeoutError: Error {}

#endif

final class ReceiptPhotoException: Exception, @unchecked Sendable {
  override var reason: String { "Couldn't open that photo." }
}

extension CGImagePropertyOrientation {
  init(_ o: UIImage.Orientation) {
    switch o {
    case .up: self = .up
    case .down: self = .down
    case .left: self = .left
    case .right: self = .right
    case .upMirrored: self = .upMirrored
    case .downMirrored: self = .downMirrored
    case .leftMirrored: self = .leftMirrored
    case .rightMirrored: self = .rightMirrored
    @unknown default: self = .up
    }
  }
}
