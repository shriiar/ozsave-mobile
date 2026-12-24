// Siri shortcut: "Add a cost in OzSave", also the "Add a cost" action people pick in the Shortcuts app.
// Siri asks what it was, then shows the cost card (OzSaveSiriCost.swift) or opens OzSave with it filled in.
// Bills are left out on purpose: they're added rarely and have too many options for Siri.
// Copied into the app target by plugins/withSiriShortcuts.js at prebuild: edit this file, not ios/.
import AppIntents
import Foundation
import UIKit

/// Hands Siri's answer to the app: kept in UserDefaults (the app may still be starting) and announced for
/// when it's already running. modules/widget-bridge (takeSiriRequest / onSiriRequest) reads it.
enum SiriRequest {
  static let key = "ozsave.siriRequest"
  static let notification = Notification.Name("OzSaveSiriRequest")

  /// `split`: who pays, as picked on the Siri card ("solo" for just yours), so the app's card keeps it
  static func post(kind: String, said: String, split: String? = nil) {
    var request: [String: Any] = ["kind": kind, "said": String(said.prefix(300)), "at": Date().timeIntervalSince1970]
    if let split { request["split"] = split }
    UserDefaults.standard.set(request, forKey: key)
    NotificationCenter.default.post(name: notification, object: nil)
  }
}

@available(iOS 16.0, *)
struct AddCostIntent: AppIntent {
  static var title: LocalizedStringResource = "Add a cost"
  static var description = IntentDescription("Say what you spent. OzSave shows it in a card to add, without opening.")
  /// Before iOS 26: OzSave opens with it filled in. iOS 26 and later go by `supportedModes`: the card, with OzSave
  /// closed, opening only when asked or when the card can't do it.
  static var openAppWhenRun: Bool = true

  @available(iOS 26.0, *)
  static var supportedModes: IntentModes { [.background, .foreground(.dynamic)] }

  @Parameter(title: "What you spent", requestValueDialog: IntentDialog("What did you spend?"))
  var said: String

  /// Asked only when the sentence had no amount
  @Parameter(title: "Amount")
  var amount: Double?

  @MainActor
  func perform() async throws -> some IntentResult & ProvidesDialog {
    if #available(iOS 26.0, *) {
      SiriLog.note("cost: start, app \(UIApplication.shared.applicationState == .active ? "on screen" : "in background")")
      return .result(dialog: try await addWithCard())
    }
    SiriRequest.post(kind: "cost", said: said)
    return .result(dialog: "Check it, then tap Save.")
  }

  @available(iOS 26.0, *)
  @MainActor
  /// What Siri says at the end
  private func addWithCard() async throws -> IntentDialog {
    let sentence = said.trimmingCharacters(in: .whitespacesAndNewlines)
    let draft: CostDraft
    do {
      draft = try await CostDraft.prepare(said: sentence) {
        try await $amount.requestValue(IntentDialog("How much was it?"))
      }
    } catch let problem as CostDraft.Problem {
      let why: IntentDialog
      switch problem {
      case .signedOut: why = "Sign in to OzSave first."
      case .unreachable: why = "I can't reach OzSave right now. Opening it so you can add it."
      case .unclear: why = "Opening OzSave so you can finish it."
      }
      return try await openApp(sentence, why)
    }
    CostDraft.current = draft
    defer { CostDraft.current = nil }
    SiriLog.note("cost: showing the card")

    do {
      try await requestConfirmation(
        actionName: .add,
        dialog: IntentDialog("Add \(draft.name), \(draft.money)?"),
        snippetIntent: CostCardSnippetIntent()
      )
    } catch {
      SiriLog.note("cost: card closed without Add (\(error))")
      throw error
    }
    SiriLog.note("cost: Add tapped")
    do {
      try await draft.save()
      SiriLog.note("cost: saved")
    } catch {
      SiriLog.note("cost: save failed \(error)")
      return try await openApp(sentence, "That didn't save. Opening OzSave so you can try again.")
    }
    return "Added \(draft.name), \(draft.money)."
  }

  /// The app's Add cost card, filled in from the sentence
  @available(iOS 26.0, *)
  @MainActor
  private func openApp(_ sentence: String, _ why: IntentDialog) async throws -> IntentDialog {
    SiriLog.note("cost: opening the app instead")
    SiriRequest.post(kind: "cost", said: sentence)
    try await continueInForeground(why, alwaysConfirm: false)
    return "Check it, then tap Save."
  }
}

@available(iOS 16.0, *)
struct OzSaveShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: AddCostIntent(),
      phrases: [
        "Add a cost in \(.applicationName)",
        "Add a cost to \(.applicationName)",
        "Add a cost with \(.applicationName)",
        "Add a cost using \(.applicationName)",
        "Add cost in \(.applicationName)",
        "Add cost to \(.applicationName)",
        "Add an expense in \(.applicationName)",
        "Add an expense to \(.applicationName)",
        "Add a spend in \(.applicationName)",
        "Log a cost in \(.applicationName)",
        "Log a cost to \(.applicationName)",
        "Log an expense in \(.applicationName)",
        "Use \(.applicationName) to add a cost",
        "\(.applicationName) add a cost",
        "\(.applicationName) add an expense",
        "\(.applicationName) new cost",
      ]
    )
  }
}

/// Asks iOS to read the shortcuts above again. Without it, after an install or update Siri can say it
/// can't find anything to do in OzSave until iOS gets round to it. modules/widget-bridge calls this at
/// every start; it lives in a pod and can't see this type, so it finds it by this name.
@objc(OzSaveSiriShortcuts)
final class OzSaveSiriShortcuts: NSObject {
  @objc static func refresh() {
    if #available(iOS 16.0, *) {
      OzSaveShortcuts.updateAppShortcutParameters()
    }
  }
}
