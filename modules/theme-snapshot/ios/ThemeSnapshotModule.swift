// A picture of the whole window laid over it, then faded away: the way iOS crossfades its own
// appearance changes. Drawing the view hierarchy straight into an image takes a few milliseconds
// (no JPEG encoding) and, unlike snapshotView, keeps blur and Liquid Glass in the picture.
import ExpoModulesCore
import UIKit

public class ThemeSnapshotModule: Module {
  private var cover: UIView?

  public func definition() -> ModuleDefinition {
    Name("ThemeSnapshot")

    // The iPhone's own Light/Dark setting. The window's style can be forced by the app, but the
    // screen's isn't, so this stays true while the app is pinned to Light or Dark.
    AsyncFunction("systemScheme") { () -> String in
      let style = Self.keyWindow()?.windowScene?.screen.traitCollection.userInterfaceStyle
        ?? UIScreen.main.traitCollection.userInterfaceStyle
      return style == .dark ? "dark" : "light"
    }.runOnQueue(.main)

    // Lays the picture over the window. Returns false if there's no window to draw.
    AsyncFunction("cover") { () -> Bool in
      self.cover?.removeFromSuperview()
      self.cover = nil
      guard let window = Self.keyWindow() else { return false }
      let renderer = UIGraphicsImageRenderer(bounds: window.bounds)
      let image = renderer.image { _ in
        window.drawHierarchy(in: window.bounds, afterScreenUpdates: false)
      }
      let view = UIImageView(image: image)
      view.frame = window.bounds
      view.isUserInteractionEnabled = false
      window.addSubview(view)
      self.cover = view
      return true
    }.runOnQueue(.main)

    // Fades the picture away, showing the new colours underneath.
    AsyncFunction("reveal") { (duration: Double) in
      guard let view = self.cover else { return }
      self.cover = nil
      UIView.animate(
        withDuration: duration,
        delay: 0,
        options: [.curveEaseInOut, .allowUserInteraction],
        animations: { view.alpha = 0 },
        completion: { _ in view.removeFromSuperview() }
      )
    }.runOnQueue(.main)
  }

  private static func keyWindow() -> UIWindow? {
    UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .flatMap { $0.windows }
      .first { $0.isKeyWindow }
  }
}
