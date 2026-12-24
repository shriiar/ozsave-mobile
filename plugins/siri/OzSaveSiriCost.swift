// The Siri card for "Add a cost in OzSave" (iOS 26 and later): OzSave stays closed. Siri asks what you spent,
// the card shows it (name, amount, category, day) with a switch for each housemate, and Add saves it.
// "Open in OzSave", or anything the card can't do (not signed in, no connection, no amount or name heard),
// opens the app's Add cost card filled in from the same sentence instead.
// Copied into the app target by plugins/withSiriShortcuts.js at prebuild: edit this file, not ios/.
import AppIntents
import Foundation
import JavaScriptCore
import Security
import SwiftUI

// MARK: - A short log

/// The last few steps the card took, kept in the app's settings, so a problem on a phone can be read
/// afterwards (Xcode: Devices > OzSave > Download Container, or `devicectl device copy from`). Never the
/// sentence, amounts or anything from the account: only which step and why.
enum SiriLog {
  private static let key = "ozsave.siriLog"

  static func note(_ line: String) {
    let stamp = ISO8601DateFormatter().string(from: Date())
    var lines = UserDefaults.standard.stringArray(forKey: key) ?? []
    lines.append("\(stamp) \(line)")
    UserDefaults.standard.set(Array(lines.suffix(30)), forKey: key)
  }
}

// MARK: - Reading the sentence

/// The app's own sentence rules (src/modules/voice/parseSpokenCost.ts), built into siri-reader.js
/// (`npm run build:siri-reader`), so the card reads it the same way "Say it" does.
enum SiriReader {
  struct Cost: Decodable {
    let name: String?
    let amount: Double?
    let category: String?
    let categoryChoices: [String]
    let date: String?
    let split: [String]?
    let paidBy: String?
  }

  private static let context: JSContext? = {
    guard
      let url = Bundle.main.url(forResource: "siri-reader", withExtension: "js"),
      let source = try? String(contentsOf: url, encoding: .utf8),
      let context = JSContext()
    else { return nil }
    context.evaluateScript(source)
    return context
  }()

  static func readCost(_ sentence: String, meId: String, members: [Person], history: [[String: Any]]) -> Cost? {
    guard let context, let read = context.objectForKeyedSubscript("ozsaveReadCost"), !read.isUndefined else { return nil }
    let ctx: [String: Any] = [
      "meId": meId,
      "members": members.map { ["id": $0.id, "name": $0.name] },
      "history": history,
    ]
    guard
      let ctxData = try? JSONSerialization.data(withJSONObject: ctx),
      let ctxJson = String(data: ctxData, encoding: .utf8),
      let out = read.call(withArguments: [sentence, ctxJson])?.toString(),
      let data = out.data(using: .utf8)
    else { return nil }
    return try? JSONDecoder().decode(Cost.self, from: data)
  }
}

// MARK: - The server

struct Person: Hashable {
  let id: String
  let name: String
}

enum SiriServerError: Error {
  /// The app hasn't said which server, or there's no sign-in on this phone
  case signedOut
  case unreachable
  case refused(String?)
}

/// Talks to the OzSave server the way the app does: the server the app last used (the app tells it, see
/// useSiriRequests.ts) and the sign-in the app saved in the keychain.
enum SiriServer {
  private static let tokenKey = "ozsave_access_token"

  /// expo-secure-store's keychain item (AuthContext.tsx saves it, readable after the first unlock)
  static func token() -> String? {
    let key = Data(tokenKey.utf8)
    for service in ["app:no-auth", "app"] {
      let query: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: service,
        kSecAttrGeneric as String: key,
        kSecAttrAccount as String: key,
        kSecMatchLimit as String: kSecMatchLimitOne,
        kSecReturnData as String: true,
      ]
      var item: CFTypeRef?
      if SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess,
        let data = item as? Data, let token = String(data: data, encoding: .utf8), !token.isEmpty
      {
        return token
      }
    }
    return nil
  }

  static func request(_ method: String, _ path: String, body: [String: Any]? = nil, timeout: TimeInterval = 10) async throws -> Any? {
    guard
      let base = UserDefaults.standard.string(forKey: "ozsave.siriServer"),
      let url = URL(string: base + path),
      let token = token()
    else { throw SiriServerError.signedOut }
    var request = URLRequest(url: url, timeoutInterval: timeout)
    request.httpMethod = method
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
    if let body { request.httpBody = try JSONSerialization.data(withJSONObject: body) }
    let data: Data
    let response: URLResponse
    do {
      (data, response) = try await URLSession.shared.data(for: request)
    } catch {
      throw SiriServerError.unreachable
    }
    let json = try? JSONSerialization.jsonObject(with: data)
    let status = (response as? HTTPURLResponse)?.statusCode ?? 0
    if status == 401 || status == 403 { throw SiriServerError.signedOut }
    guard (200..<300).contains(status) else {
      throw SiriServerError.refused((json as? [String: Any])?["message"] as? String)
    }
    return json
  }
}

// MARK: - The cost on the card

/// The cost the card is showing. One at a time; the switches change it while the card is up (the system
/// keeps the app running in the background until the card goes away).
@MainActor
final class CostDraft {
  static var current: CostDraft?

  let said: String
  let name: String
  let amount: Double
  let category: String
  /// YYYY-MM-DD
  let date: String
  let meId: String
  /// Everyone in the house who hasn't left, you first
  let people: [Person]
  private(set) var paidBy: String
  private(set) var sharedBy: Set<String>

  init(said: String, name: String, amount: Double, category: String, date: String, meId: String, people: [Person], paidBy: String, sharedBy: Set<String>) {
    self.said = said
    self.name = name
    self.amount = amount
    self.category = category
    self.date = date
    self.meId = meId
    self.people = people
    self.paidBy = paidBy
    self.sharedBy = sharedBy
  }

  var canSplit: Bool { people.count > 1 }

  /// Saved as your own cost, as the app does when "Split with housemates" is off
  var justYours: Bool { !canSplit || (paidBy == meId && (sharedBy == [meId] || sharedBy.isEmpty)) }

  /// Tapping someone in or out of "Shared by". The last one can't be taken out: someone has to share it.
  func toggle(_ id: String) {
    if sharedBy.contains(id) {
      if sharedBy.count > 1 { sharedBy.remove(id) }
    } else {
      sharedBy.insert(id)
    }
  }

  func setPayer(_ id: String) {
    if people.contains(where: { $0.id == id }) { paidBy = id }
  }

  func shareWithEveryone() { sharedBy = Set(people.map(\.id)) }

  var sharedByEveryone: Bool { people.allSatisfy { sharedBy.contains($0.id) } }

  /// Who pays, for the app's Add cost card: "solo", or "paidById:sharedId,sharedId"
  var splitForApp: String {
    justYours ? "solo" : "\(paidBy):" + people.map(\.id).filter { sharedBy.contains($0) }.joined(separator: ",")
  }

  enum Problem: Error {
    case signedOut, unreachable
    /// What was said has no amount or nothing to call it
    case unclear
  }

  /// Reads the sentence with the house's names. Asks for the amount if none was said.
  static func prepare(said: String, askAmount: () async throws -> Double) async throws -> CostDraft {
    let profile: [String: Any]
    SiriLog.note("prepare: server \(UserDefaults.standard.string(forKey: "ozsave.siriServer") != nil ? "known" : "missing"), sign-in \(SiriServer.token() != nil ? "found" : "missing")")
    do {
      profile = ((try await SiriServer.request("GET", "/user/profile", timeout: 20)) as? [String: Any])?["data"] as? [String: Any] ?? [:]
    } catch SiriServerError.signedOut {
      SiriLog.note("prepare: profile says signed out")
      throw Problem.signedOut
    } catch {
      SiriLog.note("prepare: profile failed \(error)")
      throw Problem.unreachable
    }
    guard let meId = profile["_id"] as? String else {
      SiriLog.note("prepare: profile has no id")
      throw Problem.signedOut
    }
    let members = ((profile["house"] as? [String: Any])?["members"] as? [[String: Any]]) ?? []
    var people = members.compactMap { m -> Person? in
      guard let id = m["_id"] as? String, (m["left"] as? Bool) != true else { return nil }
      return Person(id: id, name: (m["name"] as? String) ?? "")
    }
    if !people.contains(where: { $0.id == meId }) {
      people.insert(Person(id: meId, name: (profile["name"] as? String) ?? ""), at: 0)
    }
    people.sort { a, b in a.id == meId ? true : b.id == meId ? false : a.name < b.name }

    // Names used before help pick the category ("Uber" -> private transport). Not needed, so not waited on long.
    let history = ((try? await SiriServer.request("GET", "/spending-pattern/names", timeout: 4)) as? [String: Any])?["data"] as? [[String: Any]] ?? []

    guard let read = SiriReader.readCost(said, meId: meId, members: people, history: history) else {
      SiriLog.note("prepare: reader didn't run")
      throw Problem.unclear
    }
    let category = read.category ?? read.categoryChoices.first ?? "other"
    // No name heard: call it after its category ("Eating out"), as names need 3 to 20 letters.
    // "Open in OzSave" is there to give it a better one.
    let heardName = (read.name ?? "").trimmingCharacters(in: .whitespaces)
    let name = heardName.count >= 3 ? heardName : CostDraft.label(forCategory: category)
    SiriLog.note("prepare: read ok, name \(heardName.count >= 3 ? "heard" : "from category"), amount \(read.amount != nil ? "said" : "not said"), category \(read.category != nil ? "sure" : "guessed"), \(people.count) people")
    var amount = read.amount ?? 0
    var sentence = said
    if amount <= 0 {
      amount = try await askAmount()
      guard amount > 0 else { throw Problem.unclear }
      // so "Open in OzSave" fills in the amount too
      sentence = "\(said) \(CostDraft.money(amount))"
    }
    let known = Set(people.map(\.id))
    let paidBy = read.paidBy.flatMap { known.contains($0) ? $0 : nil } ?? meId
    let split = (read.split ?? []).filter { known.contains($0) }
    return CostDraft(
      said: sentence,
      name: name,
      amount: (amount * 100).rounded() / 100,
      category: category,
      date: read.date ?? CostDraft.ymd(Date()),
      meId: meId,
      people: people,
      paidBy: paidBy,
      sharedBy: split.isEmpty ? [meId] : Set(split)
    )
  }

  func save() async throws {
    var cost: [String: Any] = [
      "name": name,
      "amount": amount,
      "category": category,
      // as the app sends it: the day at midnight UTC
      "date": "\(date)T00:00:00.000Z",
    ]
    if !justYours {
      cost["paidBy"] = paidBy
      // Nobody ticked: it's whoever paid's
      cost["sharedBy"] = sharedBy.isEmpty ? [paidBy] : people.map(\.id).filter { sharedBy.contains($0) }
    }
    _ = try await SiriServer.request("POST", "/cost/add", body: ["categorized": false, "costs": [cost]], timeout: 15)
    // The app refreshes now, in the background, and the widget with it (useSiriRequests.ts). If the app's
    // JavaScript isn't listening yet, it sees this flag when it starts.
    UserDefaults.standard.set(Date().timeIntervalSince1970, forKey: "ozsave.siriSaved")
    NotificationCenter.default.post(name: Notification.Name("OzSaveSiriSaved"), object: nil)
  }

  // MARK: words

  func label(for id: String) -> String {
    if id == meId { return "You" }
    let full = people.first { $0.id == id }?.name ?? ""
    return full.split(separator: " ").first.map(String.init) ?? "Someone"
  }

  var money: String { CostDraft.money(amount) }

  var categoryLabel: String { CostDraft.label(forCategory: category) }

  static func label(forCategory category: String) -> String {
    let labels = [
      "eating_out": "Eating out", "private_transport": "Private transport", "personal_care": "Personal care",
    ]
    if let label = labels[category] { return label }
    let words = category.replacingOccurrences(of: "_", with: " ")
    return words.prefix(1).uppercased() + words.dropFirst()
  }

  var dayLabel: String {
    let today = CostDraft.ymd(Date())
    if date == today { return "Today" }
    if let yesterday = Calendar.current.date(byAdding: .day, value: -1, to: Date()), date == CostDraft.ymd(yesterday) {
      return "Yesterday"
    }
    let parse = DateFormatter()
    parse.dateFormat = "yyyy-MM-dd"
    guard let day = parse.date(from: date) else { return date }
    let show = DateFormatter()
    show.setLocalizedDateFormatFromTemplate("EEE d MMM")
    return show.string(from: day)
  }

  /// What the choices mean, in one line under them
  var splitLine: String {
    if justYours { return "Just yours. Housemates won't see it." }
    let sharers = people.map(\.id).filter { sharedBy.contains($0) }
    if sharers.count == 1, let only = sharers.first {
      if only == paidBy { return "All \(possessive(paidBy)) own cost" }
      return "\(label(for: only)) \(only == meId ? "owe" : "owes") \(paidBy == meId ? "you" : label(for: paidBy)) \(money)"
    }
    let share = amount / Double(sharers.count)
    let ways = "Split \(sharers.count) ways"
    if paidBy == meId {
      let others = sharers.filter { $0 != meId }
      if others.count == 1, let other = others.first { return "\(ways) · \(label(for: other)) owes you \(CostDraft.money(share))" }
      return "\(ways) · you're owed \(CostDraft.money(share * Double(others.count)))"
    }
    if sharers.contains(meId) { return "\(ways) · you owe \(label(for: paidBy)) \(CostDraft.money(share))" }
    return "\(ways) · \(CostDraft.money(share)) each"
  }

  private func possessive(_ id: String) -> String { id == meId ? "your" : "\(label(for: id))'s" }

  /// "Ava Tester" -> "AT", as the app's person chips show
  func initials(for id: String) -> String {
    let full = people.first { $0.id == id }?.name ?? ""
    let letters = full.split(separator: " ").prefix(2).compactMap(\.first)
    return letters.isEmpty ? "?" : String(letters).uppercased()
  }

  static func ymd(_ date: Date) -> String {
    let f = DateFormatter()
    f.calendar = Calendar(identifier: .gregorian)
    f.dateFormat = "yyyy-MM-dd"
    return f.string(from: date)
  }

  static func money(_ amount: Double) -> String {
    let f = NumberFormatter()
    f.numberStyle = .decimal
    f.locale = Locale(identifier: "en_AU")
    f.minimumFractionDigits = 2
    f.maximumFractionDigits = 2
    return "$" + (f.string(from: NSNumber(value: amount)) ?? String(format: "%.2f", amount))
  }
}

// MARK: - The card

private let ozAccent = Color(red: 1, green: 0.584, blue: 0)

@available(iOS 26.0, *)
struct CostCardView: View {
  let draft: CostDraft

  var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      HStack(alignment: .firstTextBaseline, spacing: 12) {
        VStack(alignment: .leading, spacing: 2) {
          Text(draft.name)
            .font(.headline)
            .lineLimit(2)
          Text("\(draft.categoryLabel) · \(draft.dayLabel)")
            .font(.subheadline)
            .foregroundStyle(.secondary)
        }
        Spacer(minLength: 8)
        Text(draft.money)
          .font(.title2.weight(.semibold))
          .monospacedDigit()
      }

      if draft.canSplit {
        Divider()

        VStack(alignment: .leading, spacing: 6) {
          Text("Paid by")
            .font(.subheadline.weight(.semibold))
          chips { person in
            Button(intent: SetCostPayerIntent(memberId: person.id)) {
              PersonChip(initials: draft.initials(for: person.id), name: draft.label(for: person.id), on: draft.paidBy == person.id)
            }
            .buttonStyle(.plain)
            .accessibilityLabel("\(draft.label(for: person.id)) paid")
            .accessibilityAddTraits(draft.paidBy == person.id ? .isSelected : [])
          }
        }

        VStack(alignment: .leading, spacing: 6) {
          HStack {
            Text("Shared by")
              .font(.subheadline.weight(.semibold))
            Spacer()
            if !draft.sharedByEveryone {
              Button(intent: ShareCostWithEveryoneIntent()) {
                Text("Everyone")
                  .font(.subheadline.weight(.semibold))
                  .foregroundStyle(ozAccent)
              }
              .buttonStyle(.plain)
            }
          }
          chips { person in
            Button(intent: ToggleCostPersonIntent(memberId: person.id)) {
              PersonChip(initials: draft.initials(for: person.id), name: draft.label(for: person.id), on: draft.sharedBy.contains(person.id))
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Shared by \(draft.label(for: person.id))")
            .accessibilityAddTraits(draft.sharedBy.contains(person.id) ? .isSelected : [])
          }
        }

        Text(draft.splitLine)
          .font(.footnote)
          .foregroundStyle(.secondary)
      }

      Button(intent: OpenCostInOzSaveIntent(said: draft.said, split: draft.canSplit ? draft.splitForApp : "")) {
        Label("Change more in OzSave", systemImage: "arrow.up.forward.app")
          .font(.subheadline.weight(.medium))
          .foregroundStyle(ozAccent)
      }
      .buttonStyle(.plain)
    }
    .padding(.horizontal)
    .padding(.vertical, 12)
  }

  /// People side by side, three to a row (a card is drawn like a widget: no custom layouts)
  @ViewBuilder
  private func chips<Chip: View>(@ViewBuilder _ chip: @escaping (Person) -> Chip) -> some View {
    VStack(alignment: .leading, spacing: 6) {
      ForEach(Array(stride(from: 0, to: draft.people.count, by: 3)), id: \.self) { start in
        HStack(spacing: 8) {
          ForEach(draft.people[start..<min(start + 3, draft.people.count)], id: \.id) { person in
            chip(person)
          }
        }
      }
    }
  }
}

/// The app's person chip (AddCostModal MemberChip): initials in a circle and a first name; soft orange when picked
@available(iOS 26.0, *)
private struct PersonChip: View {
  let initials: String
  let name: String
  let on: Bool

  var body: some View {
    HStack(spacing: 6) {
      Text(initials)
        .font(.system(size: 10, weight: .bold))
        .foregroundStyle(on ? ozAccent : .primary)
        .frame(width: 22, height: 22)
        .background(Circle().fill(on ? ozAccent.opacity(0.22) : Color.primary.opacity(0.10)))
      Text(name)
        .font(.subheadline.weight(.semibold))
        .foregroundStyle(on ? ozAccent : .primary)
        .lineLimit(1)
        .minimumScaleFactor(0.8)
    }
    .padding(.leading, 4)
    .padding(.trailing, 11)
    .padding(.vertical, 4)
    .background(Capsule().fill(on ? ozAccent.opacity(0.14) : Color.primary.opacity(0.06)))
    .contentShape(Capsule())
  }
}

@available(iOS 26.0, *)
struct CostCardSnippetIntent: SnippetIntent {
  static let title: LocalizedStringResource = "OzSave cost"
  static let isDiscoverable = false

  init() {}

  @MainActor
  func perform() async throws -> some IntentResult & ShowsSnippetView {
    guard let draft = CostDraft.current else {
      SiriLog.note("card: drawn with nothing to show")
      return .result(view: AnyView(Text("Nothing to add.")))
    }
    SiriLog.note("card: drawn")
    return .result(view: AnyView(CostCardView(draft: draft)))
  }
}

/// A housemate's switch on the card
@available(iOS 26.0, *)
struct ToggleCostPersonIntent: AppIntent {
  static let title: LocalizedStringResource = "Change who shares a cost"
  static let isDiscoverable = false
  static let supportedModes: IntentModes = .background

  @Parameter(title: "Person") var memberId: String

  init() {}
  init(memberId: String) { self.memberId = memberId }

  @MainActor
  func perform() async throws -> some IntentResult {
    CostDraft.current?.toggle(memberId)
    return .result()
  }
}

/// Tapping who paid on the card
@available(iOS 26.0, *)
struct SetCostPayerIntent: AppIntent {
  static let title: LocalizedStringResource = "Change who paid a cost"
  static let isDiscoverable = false
  static let supportedModes: IntentModes = .background

  @Parameter(title: "Person") var memberId: String

  init() {}
  init(memberId: String) { self.memberId = memberId }

  @MainActor
  func perform() async throws -> some IntentResult {
    CostDraft.current?.setPayer(memberId)
    return .result()
  }
}

/// "Everyone" on the card
@available(iOS 26.0, *)
struct ShareCostWithEveryoneIntent: AppIntent {
  static let title: LocalizedStringResource = "Share a cost with everyone"
  static let isDiscoverable = false
  static let supportedModes: IntentModes = .background

  init() {}

  @MainActor
  func perform() async throws -> some IntentResult {
    CostDraft.current?.shareWithEveryone()
    return .result()
  }
}

/// "Open in OzSave": the app's Add cost card, filled in from the same sentence
@available(iOS 26.0, *)
struct OpenCostInOzSaveIntent: AppIntent {
  static let title: LocalizedStringResource = "Open a cost in OzSave"
  static let isDiscoverable = false
  static let supportedModes: IntentModes = .foreground(.immediate)

  @Parameter(title: "What you spent") var said: String
  /// Who pays as picked on the card ("" if the house has nobody to split with)
  @Parameter(title: "Who pays") var split: String

  init() {}
  init(said: String, split: String) {
    self.said = said
    self.split = split
  }

  @MainActor
  func perform() async throws -> some IntentResult {
    SiriLog.note("card: Open in OzSave tapped")
    // Read now, as the card is about to go: the latest picks are on the draft
    let picked = CostDraft.current?.canSplit == true ? CostDraft.current?.splitForApp : (split.isEmpty ? nil : split)
    SiriRequest.post(kind: "cost", said: said, split: picked)
    return .result()
  }
}
