export type TourStep = { target?: string; title: string; body: string; cta?: string };
export type TourTheme = { card: string; ink: string; mut: string; line: string; fill: string; accent: string; accentInk: string; font?: string; titleFont?: string };
/** Shows the tour once per person on this device; the returned function takes it away. */
export function startTour(o: { app: string; who?: string | null; steps: TourStep[]; theme: TourTheme; delay?: number; replay?: boolean }): () => void;
