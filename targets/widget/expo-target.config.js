// The OzSave Home Screen widget ("This week": spent, income, left over, bills, house and goals).
// @bacons/apple-targets turns this folder into a WidgetKit extension at prebuild. The app writes the
// summary into the shared App Group (src/modules/widget/sync.ts) and the widget only reads it.
/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = (config) => ({
  type: "widget",
  name: "OzSaveWidget",
  displayName: "OzSave",
  bundleIdentifier: ".widget",
  deploymentTarget: "17.0",
  frameworks: ["SwiftUI", "WidgetKit"],
  colors: {
    // Tint while editing the widget: the app's orange
    $accent: { light: "#FF9500", dark: "#E0861C" },
  },
  entitlements: {
    "com.apple.security.application-groups":
      config.ios.entitlements["com.apple.security.application-groups"],
  },
});
