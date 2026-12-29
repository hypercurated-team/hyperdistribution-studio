/** Hyperjudge's product tour on the web, once per person. The guess card is left out while there is no reel to judge. */
import { startTour, type TourStep } from "./tour";

const STEPS: TourStep[] = [
  { title: "Welcome to Hyperjudge", body: "A quick look at how it works. It takes under a minute, and you can skip it any time.", cta: "Show me" },
  { target: ".hj-guess", title: "Guess, then lock in", body: "Move the number to your guess. The right step scores 3 points, and one step off scores 1." },
  { target: "#hj-any", title: "Judge any creator", body: "Paste a reel link or type a username to play someone who isn't in today's deck." },
  { target: "#hj-board", title: "Climb the leaderboard", body: "One board for the web, iPhone and Android. Sign in once and your points follow you." },
];
const THEME = { card: "#191922", ink: "#fff", mut: "#b4b4c2", line: "#2c2c3a", fill: "#2a2a36", accent: "#4C5BFF", accentInk: "#fff" };

export const judgeTour = (who?: string, replay = false) => startTour({ app: "hyperjudge", who, steps: STEPS, theme: THEME, replay });
