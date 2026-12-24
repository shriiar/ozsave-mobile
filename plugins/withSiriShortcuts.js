// plugins/withSiriShortcuts.js
// Siri: "Add a cost in OzSave" (plugins/siri/). App Shortcuts have to live in the
// app target itself, so the Swift files are copied in and added to it at prebuild, with siri-reader.js (the
// app's sentence rules, for the Siri card) as a resource. Also tells Siri that "Oz Save" (two words) is this app.
const fs = require("fs");
const path = require("path");
const { withXcodeProject, withInfoPlist, IOSConfig } = require("expo/config-plugins");

const ALTERNATIVE_NAMES = [
  { INAlternativeAppName: "Oz Save", INAlternativeAppNamePronunciationHint: "oz save" },
  { INAlternativeAppName: "OS Save", INAlternativeAppNamePronunciationHint: "oh ess save" },
  { INAlternativeAppName: "Aussie Save", INAlternativeAppNamePronunciationHint: "ozzie save" },
];

const SOURCES = ["OzSaveShortcuts.swift", "OzSaveSiriCost.swift"];
const RESOURCES = ["siri-reader.js"];

module.exports = function withSiriShortcuts(config) {
  config = withInfoPlist(config, (cfg) => {
    // What Siri tends to hear for "OzSave" (Apple allows three; not the app's own name). Profile > Siri tells
    // people what to say.
    cfg.modResults.INAlternativeAppNames = ALTERNATIVE_NAMES;
    return cfg;
  });

  return withXcodeProject(config, (cfg) => {
    const project = cfg.modResults;
    const appName = IOSConfig.XcodeUtils.getProjectName(cfg.modRequest.projectRoot);
    const copy = (file) => {
      fs.copyFileSync(
        path.join(cfg.modRequest.projectRoot, "plugins", "siri", file),
        path.join(cfg.modRequest.platformProjectRoot, appName, file)
      );
      return `${appName}/${file}`;
    };
    for (const file of SOURCES) {
      const filepath = copy(file);
      if (!project.hasFile(filepath)) {
        IOSConfig.XcodeUtils.addBuildSourceFileToGroup({ filepath, groupName: appName, project });
      }
    }
    for (const file of RESOURCES) {
      const filepath = copy(file);
      if (!project.hasFile(filepath)) {
        IOSConfig.XcodeUtils.addResourceFileToGroup({ filepath, groupName: appName, project, isBuildFile: true });
      }
    }
    return cfg;
  });
};
