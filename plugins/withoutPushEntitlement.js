// plugins/withoutPushEntitlement.js
// expo-notifications adds Apple's push entitlement (aps-environment) on every prebuild.
// A free Personal Team can't sign an app with it, so Xcode builds to a phone fail.
// Remove this plugin from app.json once the paid Apple Developer account is set up:
// iPhones only get push tokens with the entitlement in place.
const { withEntitlementsPlist } = require("expo/config-plugins");

module.exports = function withoutPushEntitlement(config) {
  return withEntitlementsPlist(config, (cfg) => {
    delete cfg.modResults["aps-environment"];
    return cfg;
  });
};
