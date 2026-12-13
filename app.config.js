// app.config.js: app.json plus settings that depend on .env.
// Google sign-in's native setup needs the iOS client ID's URL scheme, so it's only added once
// EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID is set; until then the app builds without it.
module.exports = ({ config }) => {
    const iosClientId = (process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || "").trim();
    const plugins = [...(config.plugins || [])];
    if (iosClientId) {
        const id = iosClientId.replace(/\.apps\.googleusercontent\.com$/, "");
        plugins.push(["@react-native-google-signin/google-signin", { iosUrlScheme: `com.googleusercontent.apps.${id}` }]);
    }
    return { ...config, plugins };
};
