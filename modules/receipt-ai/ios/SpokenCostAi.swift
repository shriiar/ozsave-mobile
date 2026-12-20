import Foundation
#if canImport(FoundationModels)
import FoundationModels

/// One spoken (or typed) sentence about a cost -> the Add cost form's fields, with Apple's on-device model.
/// "milk for Nirob and Anfal, eight dollars, paid by Nirob, share with both of them"
/// Nothing leaves the phone. The app checks every field afterwards (amounts must have been said, names are
/// matched to real housemates, dates are worked out by the app), so this only has to understand the words.

/// The 15 categories, plus "unsure" so the model never has to force a guess
let spokenCategories = costCategories + ["unsure"]

@available(iOS 26.0, *)
@Generable
struct AISpokenCost {
  @Guide(description: "What was bought, in the speaker's own words, title case, at most 20 characters, e.g. \"Milk\" or \"Coles Groceries\". Never add sizes, brands or details that weren't said. Empty if nothing was named.")
  var name: String

  @Guide(description: "Total amount in dollars exactly as said, e.g. 8.5 for \"eight fifty\" or \"$8.50\". 0 if no amount was said.")
  var amount: Double

  @Guide(description: "The category that fits what was bought, or \"unsure\" if it isn't clear", .anyOf(spokenCategories))
  var category: String

  @Guide(description: "Who paid: one of the housemate names from the list as the speaker said it, or \"me\" if the speaker paid or nobody is said")
  var paidBy: String

  @Guide(description: "Everyone who shares the cost, as names from the list, plus \"me\" if the speaker shares it too. Empty if it isn't shared.", .maximumCount(12))
  var sharedWith: [String]

  @Guide(description: "True when it's shared with the whole house (\"everyone\", \"all of us\", \"the house\")")
  var everyone: Bool

  @Guide(description: "The words saying when, copied from the sentence, e.g. \"yesterday\", \"last friday\", \"on the 12th\". Empty if not said.")
  var when: String
}

@available(iOS 26.0, *)
enum SpokenCostAi {
  static let instructions = """
  You read one short sentence a person said into a shared-expenses app in Australia, and fill in a cost.
  The speaker is "me". Their housemates are listed with the sentence.

  Rules:
  - Only use what the sentence says. Never invent an item, amount, person or date.
  - Speech-to-text often misspells names: match a misheard name to the housemate it sounds most like, \
  and write that housemate's name exactly as listed. If it sounds like nobody in the list, write it as heard.
  - "for X and Y" or "split with X" means it is shared with them. "share with both" means both people named.
  - Include "me" in sharedWith only if the speaker shares it ("split with me", "us", "between me and X", \
  or "split with X" when the speaker paid).
  - "X paid", "paid by X", "X bought it" means X paid. Otherwise the speaker paid ("me").
  - The amount is the money, not a count or a size ("2 litres", "3 apples" are not the amount).
  - Keep the item name short: the thing bought, in the speaker's words.
  """

  static func parse(sentence: String, housemates: [String], today: String) async throws -> String {
    let model = ReceiptAiParser.model
    guard case .available = model.availability else {
      throw ReceiptAiUnavailableException()
    }
    let list = housemates.isEmpty ? "(none: the speaker lives alone)" : housemates.joined(separator: ", ")
    let prompt = "Today is \(today). Housemates: \(list).\nSentence: \(sentence)"
    let started = Date()
    let result: AISpokenCost
    do {
      result = try await withThrowingTaskGroup(of: AISpokenCost.self) { group in
        group.addTask {
          let session = LanguageModelSession(model: model, instructions: instructions)
          return try await session.respond(
            to: prompt,
            generating: AISpokenCost.self,
            options: GenerationOptions(sampling: .greedy, maximumResponseTokens: 300)
          ).content
        }
        group.addTask {
          try await Task.sleep(nanoseconds: 10 * 1_000_000_000)
          throw ReceiptAiTimeoutError()
        }
        defer { group.cancelAll() }
        guard let first = try await group.next() else { throw ReceiptAiTimeoutError() }
        return first
      }
    } catch is ReceiptAiTimeoutError {
      receiptLog.error("Voice: Apple Intelligence [timeout]")
      throw ReceiptAiFailedException("[timeout] took longer than 10s")
    } catch {
      let why = ReceiptAiParser.describe(error)
      receiptLog.error("Voice: Apple Intelligence failed: \(why, privacy: .public)")
      throw ReceiptAiFailedException(why)
    }
    let secs = String(format: "%.1f", Date().timeIntervalSince(started))
    receiptLog.notice("Voice: Apple Intelligence read a sentence in \(secs, privacy: .public)s")

    let json: [String: Any] = [
      "name": result.name,
      "amount": result.amount,
      "category": result.category,
      "paidBy": result.paidBy,
      "sharedWith": result.sharedWith,
      "everyone": result.everyone,
      "when": result.when,
    ]
    let data = try JSONSerialization.data(withJSONObject: json)
    return String(decoding: data, as: UTF8.self)
  }

  static func prewarm() {
    let model = ReceiptAiParser.model
    guard case .available = model.availability else { return }
    LanguageModelSession(model: model, instructions: instructions).prewarm()
  }
}

#endif
