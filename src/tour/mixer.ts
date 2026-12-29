/** HyperMixer's product tour: the path along the tab bar, once per person. A claim here must be true in the code. */
import { startTour, type TourStep } from "./tour";

const STEPS: TourStep[] = [
  { title: "Welcome to HyperMixer", body: "A quick look at where things are. It takes under a minute, and you can skip it any time.", cta: "Show me" },
  { target: '.nav a[href="#/brands"]', title: "Start with a brand", body: "Add its links or a few screenshots, and Claude works out how it looks and sounds." },
  { target: '.nav a[href="#/swipe"]', title: "Swipe through drafts", body: "Claude drafts posts for each brand and channel. Swipe right to approve, left to skip." },
  { target: '.nav a[href="#/edit"]', title: "Make the post", body: "Approved drafts wait here. Pick your clips and a style, then choose the day and time." },
  { target: '.nav a[href="#/publish"]', title: "You post it", body: "Finished posts line up here. Nothing goes out by itself: you share each one from your own account." },
];
const THEME = {
  card: "var(--raised)", ink: "var(--ink)", mut: "var(--muted)", line: "var(--line)", fill: "var(--fill)",
  accent: "var(--accent)", accentInk: "var(--accent-ink)", font: "var(--f-body)", titleFont: "var(--f-display)",
};

export const mixerTour = (who?: string, replay = false) => startTour({ app: "hypermixer", who, steps: STEPS, theme: THEME, replay });
