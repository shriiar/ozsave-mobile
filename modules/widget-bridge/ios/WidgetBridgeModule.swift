// The app's native helpers outside React Native:
// - the Home Screen widget (targets/widget): the widget can't reach the server, so the app keeps one JSON
//   string in the App Group they share and asks WidgetKit to redraw;
// - Siri (plugins/siri/): what was said to "Add a cost / a bill in OzSave", waiting in UserDefaults for the
//   app to open the right card; and a cost the Siri card saved, so the app refreshes (and the widget with it)
//   right away, in the background.
import ExpoModulesCore
import UIKit
import WidgetKit

private let siriKey = "ozsave.siriRequest"
private let siriNotification = Notification.Name("OzSaveSiriRequest")
/// Posted by the Siri card after it saves (plugins/siri/OzSaveSiriCost.swift)
private let siriSavedNotification = Notification.Name("OzSaveSiriSaved")

public class WidgetBridgeModule: Module {
  private var siriObserver: NSObjectProtocol?
  private var siriSavedObserver: NSObjectProtocol?
  /// Extra time from iOS for the refresh after a Siri save: the app is usually in the background then
  private var refreshTask: UIBackgroundTaskIdentifier = .invalid

  private func endRefreshTask() {
    guard refreshTask != .invalid else { return }
    UIApplication.shared.endBackgroundTask(refreshTask)
    refreshTask = .invalid
  }

  public func definition() -> ModuleDefinition {
    Name("WidgetBridge")

    Events("onSiriRequest", "onSiriSaved")

    /// The app has refreshed after a Siri save (and written the widget's numbers): the extra time can end
    Function("siriRefreshDone") {
      DispatchQueue.main.async { self.endRefreshTask() }
    }

    // Each start, ask iOS to read the app's Siri shortcuts again (plugins/siri/OzSaveShortcuts.swift).
    OnCreate {
      if let shortcuts = NSClassFromString("OzSaveSiriShortcuts") as? NSObject.Type {
        _ = shortcuts.perform(NSSelectorFromString("refresh"))
      }
    }

    Function("setSummary") { (appGroup: String, key: String, json: String?) in
      guard let defaults = UserDefaults(suiteName: appGroup) else { return }
      if let json {
        defaults.set(json, forKey: key)
      } else {
        defaults.removeObject(forKey: key)
      }
      WidgetCenter.shared.reloadAllTimelines()
    }

    /// Where the Siri card sends a cost it saves with the app closed (plugins/siri/OzSaveSiriCost.swift).
    /// The card reads the sign-in itself, from the keychain.
    Function("setSiriServer") { (apiBase: String?) in
      if let apiBase, !apiBase.isEmpty {
        UserDefaults.standard.set(apiBase, forKey: "ozsave.siriServer")
      } else {
        UserDefaults.standard.removeObject(forKey: "ozsave.siriServer")
      }
    }

    /// When the Siri card last saved something with the app closed (seconds since 1970), removed as it's read
    Function("takeSiriSaved") { () -> Double? in
      let defaults = UserDefaults.standard
      let at = defaults.object(forKey: "ozsave.siriSaved") as? Double
      defaults.removeObject(forKey: "ozsave.siriSaved")
      return at
    }

    /// The waiting Siri request, if any, removed as it's read: { kind: "cost" | "bill", said, at }
    Function("takeSiriRequest") { () -> [String: Any]? in
      let defaults = UserDefaults.standard
      guard let request = defaults.dictionary(forKey: siriKey) else { return nil }
      defaults.removeObject(forKey: siriKey)
      return request
    }

    OnStartObserving {
      self.siriObserver = NotificationCenter.default.addObserver(
        forName: siriNotification, object: nil, queue: .main
      ) { [weak self] _ in
        self?.sendEvent("onSiriRequest", [:])
      }
      self.siriSavedObserver = NotificationCenter.default.addObserver(
        forName: siriSavedNotification, object: nil, queue: .main
      ) { [weak self] _ in
        guard let self else { return }
        self.endRefreshTask()
        self.refreshTask = UIApplication.shared.beginBackgroundTask(withName: "OzSave refresh after Siri") { [weak self] in
          self?.endRefreshTask()
        }
        // Never longer than this, even if the app doesn't say it's done
        DispatchQueue.main.asyncAfter(deadline: .now() + 25) { [weak self] in self?.endRefreshTask() }
        self.sendEvent("onSiriSaved", [:])
      }
    }

    OnStopObserving {
      if let observer = self.siriObserver { NotificationCenter.default.removeObserver(observer) }
      if let observer = self.siriSavedObserver { NotificationCenter.default.removeObserver(observer) }
      self.siriObserver = nil
      self.siriSavedObserver = nil
    }
  }
}
