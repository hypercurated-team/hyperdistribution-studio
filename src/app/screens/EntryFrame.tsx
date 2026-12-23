import type { ReactNode } from "react";

const POINTS = ["Brand brains built from your links", "One idea, blasted in every brand's voice", "Video edits rendered in your browser"];

/**
 * The web entry page: what HyperMixer is, beside the sign-in on a wide window and
 * around it on a phone browser, so there is one page and not two. The iOS and
 * Android apps show the sign-in alone (App.tsx).
 */
export default function EntryFrame({ children }: { children: ReactNode }) {
  return (
    <div className="entry">
      <header className="entry-top">
        <strong>HyperMixer</strong>
        <a href="https://hypercurated.si/suite">All products</a>
      </header>
      <div className="entry-row">
        <section className="entry-about" aria-label="About HyperMixer">
          <img src="/entry.jpg" alt="A white photo studio with two softbox lights and a photographer at work" />
          <div className="entry-words">
            <h2>The content engine for businesses.</h2>
            <p>Describe your brands, connect your photos, clips and music, and plan every channel from one place. Free and open source, and your media stays on your device.</p>
            <ul>{POINTS.map((p) => <li key={p}>{p}</li>)}</ul>
          </div>
        </section>
        <div className="entry-panel">{children}</div>
      </div>
    </div>
  );
}
