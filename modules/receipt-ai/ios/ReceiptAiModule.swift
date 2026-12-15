import ExpoModulesCore
import UIKit
#if canImport(FoundationModels)
import FoundationModels
#endif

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
      throw ReceiptAiUnavailableException()
    }
  }
}

final class ReceiptAiUnavailableException: Exception, @unchecked Sendable {
  override var reason: String {
    "Apple Intelligence isn't available on this device."
  }
}

final class ReceiptAiFailedException: GenericException<String>, @unchecked Sendable {
  override var reason: String {
    "Apple Intelligence couldn't read the receipt: \(param)"
  }
}

#if canImport(FoundationModels)

/// Must match CostCategory on the server.
private let costCategories = [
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
  - Ignore subtotal, GST, payment method, card, EFTPOS, change, cash, rounding and loyalty lines.
  - Discounts and savings are adjustments with negative amounts, not items.
  - Never invent items or prices that are not in the text. List each product once.
  """

  /// The model can get stuck repeating itself; never let a scan wait longer than this.
  static let timeoutSeconds: UInt64 = 20

  static func availability() -> String {
    switch SystemLanguageModel.default.availability {
    case .available:
      return "available"
    case .unavailable(.deviceNotEligible):
      return "deviceNotEligible"
    case .unavailable(.appleIntelligenceNotEnabled):
      return "appleIntelligenceNotEnabled"
    case .unavailable(.modelNotReady):
      return "modelNotReady"
    case .unavailable:
      return "unavailable"
    }
  }

  static func prewarm() {
    guard case .available = SystemLanguageModel.default.availability else { return }
    LanguageModelSession(instructions: instructions).prewarm()
  }

  static func parse(_ text: String) async throws -> String {
    guard case .available = SystemLanguageModel.default.availability else {
      throw ReceiptAiUnavailableException()
    }

    let prompt = "Receipt text:\n\(text)"
    let receipt: AIReceipt
    do {
      receipt = try await withThrowingTaskGroup(of: AIReceipt.self) { group in
        group.addTask {
          let session = LanguageModelSession(instructions: instructions)
          return try await session.respond(
            to: prompt,
            generating: AIReceipt.self,
            options: GenerationOptions(sampling: .greedy, maximumResponseTokens: 1800)
          ).content
        }
        group.addTask {
          try await Task.sleep(nanoseconds: timeoutSeconds * 1_000_000_000)
          throw ReceiptAiTimeoutError()
        }
        defer { group.cancelAll() }
        guard let first = try await group.next() else { throw ReceiptAiTimeoutError() }
        return first
      }
    } catch is ReceiptAiTimeoutError {
      throw ReceiptAiFailedException("took longer than \(timeoutSeconds)s")
    } catch {
      throw ReceiptAiFailedException(String(describing: error))
    }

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
