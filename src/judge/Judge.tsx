/**
 * Hyperjudge on the web (judge.hypercurated.si, also /judge on this site).
 *
 * A daily deck of 10 reels that people have judged from the apps (so every creator's
 * count was really looked up), the same 13-step guess as the iPhone island, a box to
 * judge any reel link or @username, and the shared leaderboard. Rounds go to the same
 * /api/judge as the apps, with the HyperMixer / Hypercurated account when signed in.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { auth, type Provider } from "../shim/auth";
import { judgeTour } from "../tour/judge";
import { APPLE, GOOGLE, MICROSOFT } from "../shim/providerGlyphs";

const STEPS = ["1K", "2K", "5K", "10K", "20K", "50K", "100K", "200K", "500K", "1M", "2M", "5M", "10M+"];
const START = 3; // 10K, like the island
/** Set once someone picks "Play without an account", so the landing page shows once. */
const GUEST = "hj:guest";
const isGuest = () => {
  try {
    return localStorage.getItem(GUEST) === "1";
  } catch {
    return false;
  }
};
const APP_STORE = "https://apps.apple.com/app/id6839599039";

type Reel = { code?: string; handle?: string | null };
type Result = { line: string; points?: number; again?: boolean; followers?: number; handle?: string; total?: number; streak?: number; error?: string };
type Row = { id?: string; rank: number; name: string; points: number; me: boolean };

const short = (n: number) =>
  n >= 1e6 ? `${+(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M` : n >= 1e3 ? `${+(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}K` : String(n);

/** A reel link or @username typed into "Judge any creator". */
function readAny(raw: string): Reel | null {
  const s = raw.trim();
  const m = s.match(/instagram\.com\/(?:([A-Za-z0-9._]{1,30})\/)?(?:reels?|p|tv)\/([A-Za-z0-9_-]{5,40})/i);
  if (m) return { code: m[2], handle: m[1] && !/^(reels?|p|tv)$/i.test(m[1]) ? m[1].toLowerCase() : null };
  const h = s.replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/^@/, "").split(/[/?#\s]/)[0].toLowerCase();
  return /^[a-z0-9._]{1,30}$/.test(h) ? { handle: h } : null;
}

function useSession() {
  const [s, setS] = useState(auth.state.session);
  const [, tick] = useState(0);
  useEffect(() => {
    const on = () => {
      setS(auth.state.session);
      tick((n) => n + 1);
    };
    window.addEventListener("hm:auth", on);
    return () => window.removeEventListener("hm:auth", on);
  }, []);
  return s;
}

function Mark({ size = 34 }: { size?: number }) {
  return (
    <span className="hj-mark" style={{ width: size, height: size, borderRadius: size * 0.3 }} aria-hidden="true">
      <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3v18" />
        <path d="M5 7h14" />
        <path d="M5 7l-3 7a3 3 0 0 0 6 0z" />
        <path d="M19 7l-3 7a3 3 0 0 0 6 0z" />
      </svg>
    </span>
  );
}

const Chevron = ({ left }: { left?: boolean }) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={left ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} />
  </svg>
);

export default function Judge() {
  const session = useSession();
  const [deck, setDeck] = useState<Reel[] | null>(null);
  const [idx, setIdx] = useState(0);
  const [custom, setCustom] = useState<Reel | null>(null);
  const [i, setI] = useState(START);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [any, setAny] = useState("");
  const [anyNote, setAnyNote] = useState("");
  const [signIn, setSignIn] = useState(false);
  const [boardKey, setBoardKey] = useState(0);
  const [entered, setEntered] = useState(isGuest);
  const door = !session && !entered;

  useEffect(() => {
    fetch("/api/judge?deck=1")
      .then((r) => r.json())
      .then((j) => setDeck(Array.isArray(j.reels) ? j.reels : []))
      .catch(() => setDeck([]));
  }, []);

  // The tour waits for today's deck, so it knows whether there is a guess to point at.
  const uid = session?.uid;
  const ready = !door && deck !== null;
  useEffect(() => (ready ? judgeTour(uid) : undefined), [ready, uid]);

  const reel: Reel | null = custom ?? deck?.[idx] ?? null;
  const done = !custom && deck !== null && deck.length > 0 && idx >= deck.length;

  const lock = useCallback(async () => {
    if (!reel || busy) return;
    setBusy(true);
    setResult(null);
    try {
      const token = await auth.idToken();
      const r = await fetch("/api/judge", {
        method: "POST",
        headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({
          ...(reel.code ? { url: `https://www.instagram.com/reel/${reel.code}/` } : { handle: reel.handle }),
          guess: STEPS[i],
          player: session?.name ?? "",
        }),
      });
      setResult((await r.json()) as Result);
      setBoardKey((k) => k + 1);
    } catch {
      setResult({ line: "Couldn't reach Hyperjudge. Check your connection and try again.", error: "network" });
    }
    setBusy(false);
  }, [reel, busy, i, session]);

  const next = useCallback(() => {
    setResult(null);
    setI(START);
    if (custom) setCustom(null);
    else setIdx((n) => n + 1);
  }, [custom]);

  const enter = () => {
    try {
      localStorage.setItem(GUEST, "1");
    } catch {
      /* private mode: the landing page shows again next time */
    }
    setEntered(true);
  };

  // Arrow keys move the guess, Enter locks in (or moves on), unless you're typing.
  const keys = useRef({ lock, next, result });
  useEffect(() => {
    keys.current = { lock, next, result };
  });
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(t.tagName)) return;
      if (e.key === "ArrowLeft") setI((n) => Math.max(0, n - 1));
      else if (e.key === "ArrowRight") setI((n) => Math.min(STEPS.length - 1, n + 1));
      else if (e.key === "Enter") (keys.current.result ? keys.current.next : keys.current.lock)();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  // Swipe the number left or right on a phone.
  const swipe = useRef<number | null>(null);

  const playAny = (e: React.FormEvent) => {
    e.preventDefault();
    const r = readAny(any);
    if (!r) return setAnyNote("Paste a reel link from Instagram, or type a username like natgeo.");
    setAnyNote("");
    setCustom(r);
    setResult(null);
    setI(START);
    setAny("");
    document.getElementById("hj-play")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  /** Nobody has judged a reel by link yet: there is nothing to guess, so the page asks for the first one. */
  const empty = !custom && deck !== null && deck.length === 0;
  const who = reel?.handle ? `@${reel.handle}` : "this creator";
  const count = deck && !custom && deck.length ? `${Math.min(idx + 1, deck.length)} of ${deck.length}` : "";

  return (
    <div className="hj">
      <div className="hj-wrap">
        <header className="hj-head">
          <div className="hj-brand">
            <Mark />
            <span className="hj-name">Hyperjudge</span>
            {/^judge\./.test(location.host) ? <span className="hj-host">{location.host}</span> : null}
          </div>
          <div className="hj-head-actions">
            <a className="hj-quiet hj-wide" href={APP_STORE} target="_blank" rel="noreferrer">
              Get the app
            </a>
            {session ? (
              <button className="hj-pill-btn" onClick={() => setSignIn(true)}>
                {session.name || "Signed in"}
              </button>
            ) : door ? null : (
              <button className="hj-pill-btn" onClick={() => setSignIn(true)}>
                Sign in
              </button>
            )}
          </div>
        </header>

        {door ? <Landing onEnter={enter} /> : (
        <main className="hj-grid" id="hj-play">
          {empty ? null : <section className="hj-reel-col" aria-label="Reel">
            <div className="hj-reel">
              {reel?.code ? (
                <iframe
                  key={reel.code}
                  title={`Instagram reel by ${who}`}
                  src={`https://www.instagram.com/reel/${reel.code}/embed/`}
                  allow="autoplay; encrypted-media"
                  loading="lazy"
                />
              ) : reel?.handle ? (
                <div className="hj-reel-empty">
                  <Mark size={44} />
                  <div className="hj-reel-handle">@{reel.handle}</div>
                  <a href={`https://www.instagram.com/${reel.handle}/`} target="_blank" rel="noreferrer">
                    Open their profile
                  </a>
                </div>
              ) : (
                <div className="hj-reel-empty">
                  <div className="hj-reel-label">
                    {deck === null ? "Loading today's reels…" : done ? "That's today's deck. New reels tomorrow." : ""}
                  </div>
                </div>
              )}
              {count ? <div className="hj-count">{count}</div> : null}
            </div>
            <p className="hj-caption">
              {custom
                ? "Your pick. Lock in, then the deck carries on."
                : count
                  ? `Reel ${count} today. Every reel is from a creator whose count we really looked up.`
                  : "Every reel is from a creator whose count we really looked up."}
            </p>
          </section>}

          <section className="hj-main-col">
            {empty ? null : <div className="hj-card hj-guess">
              <p className="hj-q">
                <span className="hj-q-long">How many followers has </span>
                <span className="hj-q-short">How many followers?</span>
                <strong className="hj-q-long">{who}</strong>
                <span className="hj-q-long">?</span>
              </p>
              <div className="hj-wheel">
                <button className="hj-arrow" aria-label="Fewer" disabled={!reel || busy || !!result} onClick={() => setI((n) => Math.max(0, n - 1))}>
                  <Chevron left />
                </button>
                <div
                  className="hj-value"
                  aria-live="polite"
                  onPointerDown={(e) => (swipe.current = e.clientX)}
                  onPointerUp={(e) => {
                    if (swipe.current === null || result) return;
                    const dx = e.clientX - swipe.current;
                    swipe.current = null;
                    if (Math.abs(dx) > 30) setI((n) => Math.min(STEPS.length - 1, Math.max(0, n + (dx < 0 ? 1 : -1))));
                  }}
                >
                  {STEPS[i]}
                </div>
                <button className="hj-arrow" aria-label="More" disabled={!reel || busy || !!result} onClick={() => setI((n) => Math.min(STEPS.length - 1, n + 1))}>
                  <Chevron />
                </button>
              </div>
              <div className="hj-dots" aria-hidden="true">
                {STEPS.map((st, k) => (
                  <span key={st} className={k === i ? "on" : ""} />
                ))}
              </div>
              <p className="hj-hint">
                <span className="hj-wide">Arrow keys work too.</span>
                <span className="hj-narrow">Or swipe left and right on the number.</span>
              </p>
              {result ? (
                <button className="hj-primary" onClick={next}>
                  {custom ? "Back to the deck" : "Next reel"}
                </button>
              ) : (
                <button className="hj-primary" onClick={lock} disabled={!reel || busy}>
                  {busy ? "Judging…" : "Lock in"}
                </button>
              )}
              {result ? <Verdict r={result} said={STEPS[i]} /> : null}
            </div>}

            <nav className="hj-jump hj-narrow">
              <a href="#hj-any">Judge any creator</a>
              <a href="#hj-board">Leaderboard</a>
            </nav>

            <form className="hj-card hj-any" id="hj-any" onSubmit={playAny}>
              <label htmlFor="hj-any-input">{empty ? "Pick a creator to judge" : "Judge any creator"}</label>
              {empty ? <p className="hj-note">Today's deck has no reels yet. Play a reel link and yours starts it.</p> : null}
              <div className="hj-any-row">
                <input
                  id="hj-any-input"
                  value={any}
                  onChange={(e) => setAny(e.target.value)}
                  placeholder="Paste a reel link or type @username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                />
                <button type="submit" className="hj-secondary">
                  Play it
                </button>
              </div>
              {anyNote ? <p className="hj-note">{anyNote}</p> : null}
            </form>
          </section>

          <Board key={boardKey} signedIn={!!session} />
        </main>
        )}

        <footer className="hj-foot">
          Uses public follower counts. Reels and usernames you play are looked up with Anthropic's Claude. Hyperjudge is not affiliated with, endorsed or
          sponsored by Instagram or Meta. <a href="/terms">Terms</a> · <a href="/privacy">Privacy</a>
          {door ? null : <> · <button type="button" className="hj-foot-btn" onClick={() => judgeTour(uid, true)}>Replay the tour</button></>}
        </footer>
      </div>
      {signIn ? <SignInSheet onClose={() => setSignIn(false)} /> : null}
    </div>
  );
}

function Verdict({ r, said }: { r: Result; said: string }) {
  if (r.error || typeof r.points !== "number" || typeof r.followers !== "number") {
    return <div className="hj-result"><div className="hj-result-line">{r.line}</div></div>;
  }
  const right = r.again ? (/Nailed/.test(r.line) ? 3 : /Close/.test(r.line) ? 1 : 0) : r.points;
  const head = right === 3 ? "Nailed it!" : right === 1 ? "Close!" : "Miss";
  const tone = right === 3 ? "nailed" : right === 1 ? "close" : "miss";
  return (
    <div className="hj-result">
      <div className={`hj-result-head ${tone}`}>
        <span>{head}</span>
        <span>{r.again ? "Already judged today, no points" : right ? `+${right}` : "0"}</span>
      </div>
      <div className="hj-result-line">
        @{r.handle} has <strong>{short(r.followers)}</strong>. You said {said}.
      </div>
      <div className="hj-tags">
        {typeof r.total === "number" ? <span>{r.total} pts</span> : null}
        {r.streak && r.streak > 1 ? <span>{r.streak} in a row</span> : null}
      </div>
    </div>
  );
}

function Board({ signedIn }: { signedIn: boolean }) {
  const [period, setPeriod] = useState<"today" | "all">("today");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [mine, setMine] = useState<{ rank: number; points: number } | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    let live = true;
    (async () => {
      setErr("");
      const token = await auth.idToken();
      const r = await fetch(`/api/judge?board=1&period=${period}`, { headers: token ? { authorization: `Bearer ${token}` } : {} });
      const j = await r.json();
      if (!live) return;
      setRows(j.board ?? []);
      setMine(j.me ?? null);
    })().catch(() => live && setErr("Couldn't load the leaderboard."));
    return () => {
      live = false;
    };
  }, [period, signedIn]);

  return (
    <section className="hj-card hj-board" id="hj-board" aria-label="Leaderboard">
      <div className="hj-board-head">
        <h2>Leaderboard</h2>
        <div className="hj-seg" role="tablist">
          {(["today", "all"] as const).map((p) => (
            <button key={p} role="tab" aria-selected={period === p} className={period === p ? "on" : ""} onClick={() => setPeriod(p)}>
              {p === "today" ? "Today" : "All time"}
            </button>
          ))}
        </div>
      </div>
      {err ? <p className="hj-note">{err}</p> : null}
      {rows === null ? <p className="hj-note">Loading…</p> : null}
      {rows && rows.length === 0 ? <p className="hj-note">No one has scored {period === "today" ? "today" : "yet"}. Lock in a guess to be first.</p> : null}
      <ol className="hj-rows">
        {(rows ?? []).slice(0, 10).map((r) => (
          <li key={`${r.rank}-${r.id}`} className={r.me ? "me" : ""}>
            <span className="hj-rank">{r.rank}</span>
            <span className="hj-player">{r.me ? "You" : r.name}</span>
            <span className="hj-pts">{r.points} pts</span>
          </li>
        ))}
      </ol>
      {mine && !(rows ?? []).slice(0, 10).some((r) => r.me) ? (
        <div className="hj-mine">
          <span className="hj-rank">{mine.rank}</span>
          <span className="hj-player">You</span>
          <span>{mine.points} pts</span>
        </div>
      ) : null}
      <p className="hj-note">Shared with the iPhone and Android apps. {signedIn ? "Your points follow you." : "Sign in once and your points follow you."}</p>
    </section>
  );
}

const PROVIDERS: { id: Provider; label: string; glyph: React.ReactElement }[] = [
  { id: "apple", label: "Continue with Apple", glyph: APPLE },
  { id: "google", label: "Continue with Google", glyph: GOOGLE },
  { id: "microsoft", label: "Continue with Microsoft", glyph: MICROSOFT },
];

/** The ways in: whichever providers are switched on, then email. Used by the landing page and the sheet. */
function SignInForm({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  // The providers' window must open straight from the tap, so load it as soon as the sign-in config is in.
  const { enabled } = auth.state;
  useEffect(() => {
    if (enabled) auth.prepare().catch(() => {});
  }, [enabled]);
  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    setErr("");
    try {
      await f();
      onDone();
    } catch (e) {
      setErr((e as Error).message);
    }
    setBusy(false);
  };
  return (
    <>
      <h2>{mode === "in" ? "Sign in" : "Create an account"}</h2>
      <p className="hj-note">Your Hypercurated account, the same one as the Hyperjudge app and HyperMixer.</p>
      {PROVIDERS.filter((p) => auth.state.providers[p.id]).map((p) => (
        <button key={p.id} className="hj-secondary hj-provider" disabled={busy} onClick={() => run(() => auth.provider(p.id))}>
          {p.glyph}
          {p.label}
        </button>
      ))}
      <form
        className="hj-sheet-form"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => auth.email(mode, email, password));
        }}
      >
        <label htmlFor="hj-email">Email</label>
        <input id="hj-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <label htmlFor="hj-pass">Password</label>
        <input id="hj-pass" type="password" autoComplete={mode === "in" ? "current-password" : "new-password"} value={password} onChange={(e) => setPassword(e.target.value)} />
        <button className="hj-primary" disabled={busy}>
          {mode === "in" ? "Sign in" : "Create account"}
        </button>
      </form>
      {err ? <p className="hj-note hj-err" role="alert">{err}</p> : null}
      <button className="hj-link" onClick={() => setMode(mode === "in" ? "up" : "in")}>
        {mode === "in" ? "New here? Create an account" : "Have an account? Sign in"}
      </button>
    </>
  );
}

/** What a signed-out visitor sees first: what the game is, the ways in, and a way to play without an account. */
function Landing({ onEnter }: { onEnter: () => void }) {
  return (
    <main className="hj-door">
      <section className="hj-door-intro">
        <Mark size={52} />
        <h1>Guess the follower count.</h1>
        <p>Watch a reel, guess how many followers the creator has, and see how close you were. Close guesses score points.</p>
        <ul>
          <li>Up to 10 reels a day, the same for everyone</li>
          <li>Or play any creator from a link or @username</li>
          <li>One leaderboard with the iPhone and Android apps</li>
        </ul>
      </section>
      <section className="hj-sheet" aria-label="Sign in">
        <SignInForm onDone={onEnter} />
        <button className="hj-secondary hj-guest" onClick={onEnter}>
          Play without an account
        </button>
      </section>
    </main>
  );
}

function SignInSheet({ onClose }: { onClose: () => void }) {
  const session = auth.state.session;
  return (
    <div className="hj-sheet-bg" onClick={onClose}>
      <div className="hj-sheet" role="dialog" aria-modal="true" aria-label="Sign in" onClick={(e) => e.stopPropagation()}>
        {session ? (
          <>
            <h2>{session.name || session.email}</h2>
            <p className="hj-note">Signed in with your Hypercurated account. Your rounds count on the leaderboard.</p>
            <button className="hj-secondary" onClick={() => (auth.signOut(), onClose())}>
              Sign out
            </button>
          </>
        ) : (
          <SignInForm onDone={onClose} />
        )}
        <button className="hj-link" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
