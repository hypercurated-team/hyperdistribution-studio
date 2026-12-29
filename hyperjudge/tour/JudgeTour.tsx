/* HyperJudge's product tour, once per person. Every line says what the app does today. */
import { useMemo } from "react";
import { Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { TourOverlay, type TourStep } from "./Tour";

const GUESS: TourStep = { id: "guess", target: "tour.guess", title: "Guess the followers", body: "Type a creator's username and pick a step. The right one scores 3 points, and one step off scores 1." };
const STEPS: TourStep[] = [
  { id: "welcome", title: "Welcome to HyperJudge", body: "Guess how many followers a creator has. Here is how to play.", cta: "Show me" },
  ...(Platform.OS === "android"
    ? [{ id: "scroll", target: "tour.scroll", title: "Play while you scroll", body: "On a reel in Instagram, tap Share, then HyperJudge. You stay on the reel." }, GUESS]
    : [GUESS, { id: "setup", target: "tour.setup", title: "Play while you scroll", body: "Set up the shortcut here once. Then you can judge any reel without leaving it." }]),
  { id: "board", target: "tour.board", title: "Climb the leaderboard", body: "One board for the web, iPhone and Android." },
  { id: "account", target: "tour.account", title: "Keep your points", body: "Signing in is optional. It puts your rounds on the leaderboard." },
];

export function JudgeTour({ who, dark, c, ready }: { who: string; dark: boolean; c: { card: string; text: string; dim: string; line: string; bg: string }; ready: boolean }) {
  const insets = useSafeAreaInsets();
  const theme = useMemo(() => ({ card: c.card, edge: c.line, ink: c.text, mut: c.dim, quiet: c.bg, accent: "#4C5BFF", accentInk: "#fff", dim: dark ? "rgba(0,0,0,0.74)" : "rgba(0,0,0,0.6)" }), [c, dark]);
  return <TourOverlay app="hyperjudge" who={who} steps={STEPS} theme={theme} insets={insets} ready={ready} />;
}
