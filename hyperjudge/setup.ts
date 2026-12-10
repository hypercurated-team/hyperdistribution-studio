import { Asset } from "expo-asset";
import * as Sharing from "expo-sharing";
import { Alert, Linking } from "react-native";

/** Hands the bundled shortcut to the share sheet; picking Shortcuts imports it. */
export async function addShortcut() {
  const [asset] = await Asset.loadAsync(require("./assets/HyperJudge.shortcut"));
  if (!asset.localUri) throw new Error("Couldn't open the shortcut.");
  await Sharing.shareAsync(asset.localUri, { dialogTitle: "Add to Shortcuts" });
}

/**
 * iOS has no public link into Accessibility settings, so this shows the path and offers
 * to open Settings. (Private settings links are not allowed on the App Store.)
 */
export function openAssistiveTouch() {
  return new Promise<void>((resolve) =>
    Alert.alert(
      "Put HyperJudge on AssistiveTouch",
      "In Settings, go to Accessibility › Touch › AssistiveTouch. Turn it on, then set Single-Tap to HyperJudge.\n\nPrefer Back Tap? Accessibility › Touch › Back Tap › Double Tap › HyperJudge.",
      [
        { text: "Done", style: "cancel", onPress: () => resolve() },
        { text: "Open Settings", onPress: () => Linking.openSettings().finally(() => resolve()) },
      ],
    ),
  );
}

export async function openInstagram() {
  try {
    await Linking.openURL("instagram://reels_home");
  } catch {
    await Linking.openURL("https://www.instagram.com/reels/");
  }
}
