/**
 * Android: lets Hyperjudge float over Instagram.
 *
 * A reel shared to Hyperjudge opens the app's one activity on top of Instagram. That
 * activity is see-through, so the reel stays visible and the app draws only the small
 * black pill at the top (App.tsx, <Pill>). Opened from the launcher, the app paints its
 * own full background, so it looks like any other app.
 *
 * - AppTheme (and the splash theme, if the template has one) get a transparent window.
 * - MainActivity uses AppTheme directly, so no splash screen flashes over the reel.
 * - screenOrientation is dropped on MainActivity: Android 8.0 crashes a translucent
 *   activity that fixes its orientation. The JS keeps portrait anyway.
 */
const { withAndroidStyles, withAndroidManifest } = require("@expo/config-plugins");

const TRANSLUCENT = {
  "android:windowIsTranslucent": "true",
  "android:windowBackground": "@android:color/transparent",
  "android:windowNoTitle": "true",
  "android:backgroundDimEnabled": "false",
};

function setItems(style) {
  style.item = (style.item ?? []).filter((i) => !(i.$.name in TRANSLUCENT));
  for (const [name, value] of Object.entries(TRANSLUCENT)) style.item.push({ $: { name }, _: value });
}

module.exports = function withFloatingPill(config) {
  config = withAndroidStyles(config, (c) => {
    const styles = c.modResults.resources.style ?? [];
    for (const s of styles) if (s.$.name === "AppTheme" || s.$.name === "Theme.App.SplashScreen") setItems(s);
    return c;
  });
  config = withAndroidManifest(config, (c) => {
    const app = c.modResults.manifest.application?.[0];
    const main = app?.activity?.find((a) => a.$["android:name"] === ".MainActivity");
    if (main) {
      main.$["android:theme"] = "@style/AppTheme";
      delete main.$["android:screenOrientation"];
    }
    return c;
  });
  return config;
};
