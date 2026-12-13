// plugins/withPodsDeploymentTarget.js
// Expo config plugin: after react_native_post_install, raise every Pods target
// (including *_resources bundle targets) to the app's iOS deployment target.
//
// Why: pods compile with their own podspec minimum (e.g. expo-router declares
// 15.1). Newer Xcode SDKs reject iOS-16-only APIs used inside those pods
// (expo-router's UIAction.subtitle), so building them at 16.0 is required.
// Lives here (not in ios/Podfile) because ios/ is generated and gitignored.
const { withPodfile } = require("expo/config-plugins");
const { mergeContents } = require("@expo/config-plugins/build/utils/generateCode");

module.exports = function withPodsDeploymentTarget(config, { target = "16.0" } = {}) {
  return withPodfile(config, (cfg) => {
    const result = mergeContents({
      tag: "ozsave-pods-deployment-target",
      src: cfg.modResults.contents,
      newSrc: [
        "    installer.pods_project.targets.each do |t|",
        "      t.build_configurations.each do |c|",
        "        current = c.build_settings['IPHONEOS_DEPLOYMENT_TARGET']",
        `        if current.nil? || current.to_f < ${parseFloat(target)}`,
        `          c.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '${target}'`,
        "        end",
        "      end",
        "    end",
      ].join("\n"),
      // Insert right after the closing ")" of react_native_post_install(...),
      // so RN's own deployment-target handling runs first.
      anchor: /:ccache_enabled => ccache_enabled\?\(podfile_properties\),/,
      offset: 2,
      comment: "#",
    });
    // Nothing merged and our block already in the Podfile = an earlier prebuild added it: fine
    const alreadyThere = cfg.modResults.contents.includes("@generated begin ozsave-pods-deployment-target");
    if (!result.didMerge && !result.didClear && !alreadyThere) {
      throw new Error(
        "withPodsDeploymentTarget: couldn't find react_native_post_install in the Podfile to anchor on."
      );
    }
    cfg.modResults.contents = result.contents;
    return cfg;
  });
};
