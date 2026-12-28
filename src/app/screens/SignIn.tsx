import React, { useEffect, useState } from "react";
import { auth, sealForApp, type Provider } from "../../shim/auth";
import { isNative, platform } from "../../shim/platform";
import { errText, toast } from "../ui";
import { APPLE, GOOGLE, MICROSOFT } from "../../shim/providerGlyphs";


const PROVIDERS: { id: Provider; label: string; glyph: React.ReactElement }[] = [
  { id: "apple", label: "Continue with Apple", glyph: APPLE },
  { id: "google", label: "Continue with Google", glyph: GOOGLE },
  { id: "microsoft", label: "Continue with Microsoft", glyph: MICROSOFT },
];

/** First-run sign-in: Apple, Google, Microsoft or email. "Not now" keeps the app usable without an account. */
export default function SignIn({ onDone }: { onDone?: () => void }) {
  const [busy, setBusy] = useState<string>("");
  const [mode, setMode] = useState<"" | "in" | "up">("");
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");

  // In a browser the providers' sign-in window must open straight from the tap: load it now.
  useEffect(() => { if (!isNative) auth.prepare().catch(() => {}); }, []);
  useEffect(() => {
    const ok = () => { setBusy(""); onDone?.(); };
    const bad = (e: Event) => { setBusy(""); setErr(String((e as CustomEvent).detail)); };
    addEventListener("hm:signed-in", ok);
    addEventListener("hm:auth-error", bad);
    // Back from the phone's browser without finishing: stop the spinner.
    const back = () => { if (document.visibilityState === "visible") setTimeout(() => setBusy((b) => (auth.state.session ? b : "")), 1500); };
    document.addEventListener("visibilitychange", back);
    return () => { removeEventListener("hm:signed-in", ok); removeEventListener("hm:auth-error", bad); document.removeEventListener("visibilitychange", back); };
  }, [onDone]);

  const run = async (key: string, fn: () => Promise<void>) => {
    setErr(""); setBusy(key);
    try { await fn(); if (auth.state.session) { setBusy(""); onDone?.(); } }
    catch (e) { setBusy(""); setErr(errText(e)); }
  };

  return (
    <main className="screen" style={{ justifyContent: "center", maxWidth: 420, margin: "0 auto", width: "100%", paddingBottom: 40 }}>
      <div className="stack" style={{ gap: 6, textAlign: "center", marginBottom: 12 }}>
        <span className="hc-mark" aria-hidden="true" style={{ width: 64, alignSelf: "center", marginBottom: 6 }} />
        <span className="hc-word muted" style={{ alignSelf: "center" }}>Hypercurated</span>
        <h1 style={{ margin: "6px 0 0", fontSize: 34 }}>HyperMixer</h1>
        <p className="muted" style={{ margin: 0 }}>Sign in to keep your brands and free AI actions with you.</p>
      </div>

      {!mode && (
        <div className="stack" style={{ gap: 10 }}>
          {PROVIDERS.filter((p) => auth.state.providers[p.id]).map((p) => (
            <button key={p.id} type="button" className={`btn block ${p.id === "apple" ? "apple" : ""}`} disabled={!!busy}
              onClick={() => run(p.id, () => auth.provider(p.id))} style={{ gap: 10, justifyContent: "center" }}>
              {p.glyph}{busy === p.id ? "Waiting for sign-in…" : p.label}
            </button>
          ))}
          <button type="button" className="btn block" disabled={!!busy} onClick={() => setMode("in")}>Continue with email</button>
        </div>
      )}

      {mode && (
        <form className="stack" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); run("email", () => auth.email(mode, email, pw)); }}>
          <div className="field">
            <label htmlFor="em">Email</label>
            <input id="em" type="email" autoComplete="email" inputMode="email" autoCapitalize="none" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="pw">Password</label>
            <input id="pw" type="password" autoComplete={mode === "up" ? "new-password" : "current-password"} minLength={6} required value={pw} onChange={(e) => setPw(e.target.value)} />
          </div>
          <button type="submit" className="btn block primary" disabled={!!busy}>{busy ? "One moment…" : mode === "up" ? "Create account" : "Sign in"}</button>
          <div className="row small" style={{ justifyContent: "space-between" }}>
            <button type="button" className="btn pill" onClick={() => { setMode(mode === "in" ? "up" : "in"); setErr(""); }}>{mode === "in" ? "New here? Create an account" : "Have an account? Sign in"}</button>
            {mode === "in" && (
              <button type="button" className="btn pill" onClick={() => (email ? auth.resetPassword(email).then(() => toast("Check your email for a reset link")).catch((e) => setErr(errText(e))) : setErr("Enter your email first."))}>Forgot password?</button>
            )}
          </div>
          <button type="button" className="btn pill" style={{ alignSelf: "center" }} onClick={() => { setMode(""); setErr(""); }}>Other ways to sign in</button>
        </form>
      )}

      {err && <p role="alert" className="small" style={{ color: "var(--bad)", textAlign: "center", margin: 0 }}>{err}</p>}

      {!auth.state.required && (
        <button type="button" className="btn pill" style={{ alignSelf: "center", border: 0, background: "none" }} onClick={() => { auth.skip(); onDone?.(); }}>Not now</button>
      )}
    </main>
  );
}

/**
 * Runs in the phone's browser (?signin=google#k=…&n=…), opened by the app.
 * Signs in with Firebase's popup, then hands the session back to the app,
 * encrypted with the key from the link's #fragment.
 */
export function SignInRelay() {
  const p = new URLSearchParams(location.search).get("signin") as Provider;
  // HyperJudge opens this page in a sign-in sheet that only hands the result back to itself.
  const judge = new URLSearchParams(location.search).get("app") === "hyperjudge";
  const appName = judge ? "HyperJudge" : "HyperMixer";
  const h = new URLSearchParams(location.hash.slice(1));
  const [k, n] = [h.get("k") || "", h.get("n") || ""];
  const [link, setLink] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => { auth.setup().then(() => auth.prepare()).then(() => setReady(true), (e) => setErr(errText(e))); }, []);
  const label = PROVIDERS.find((x) => x.id === p);
  if (!label || !k || !n) return <main className="screen" style={{ justifyContent: "center", textAlign: "center" }}><p>Open {appName} and start sign-in from there.</p></main>;

  const go = async () => {
    setErr(""); setBusy(true);
    try {
      const s = await auth.popup(p); // first thing in the tap, so Safari opens the window
      const url = judge
        ? `hyperjudge://auth?r=${encodeURIComponent(s.refresh)}&n=${n}`
        : `hypermixer://auth?c=${await sealForApp(s, k)}&n=${n}`;
      setLink(url);
      location.href = url;
    } catch (e) { setErr(errText(e)); }
    setBusy(false);
  };

  return (
    <main className="screen" style={{ justifyContent: "center", maxWidth: 420, margin: "0 auto", width: "100%", textAlign: "center" }}>
      <span className="hc-mark" aria-hidden="true" style={{ width: 56, alignSelf: "center" }} />
      <h1 style={{ margin: 0, fontSize: 28 }}>{appName}</h1>
      {!link ? (
        <>
          <p className="muted" style={{ margin: 0 }}>Sign in, then you'll go straight back to the app.</p>
          <button type="button" className={`btn block ${p === "apple" ? "apple" : ""}`} disabled={busy || !ready} onClick={go} style={{ gap: 10, justifyContent: "center" }}>
            {label.glyph}{busy ? "Waiting for sign-in…" : label.label}
          </button>
        </>
      ) : (
        <>
          <p style={{ margin: 0 }}>You're signed in.</p>
          <a className="btn block primary" href={link} style={{ display: "grid", placeItems: "center", textDecoration: "none" }}>Open {appName}</a>
        </>
      )}
      {err && <p role="alert" className="small" style={{ color: "var(--bad)", margin: 0 }}>{err}</p>}
      {platform === "web" && <p className="small muted" style={{ margin: 0 }}>You can close this page afterwards.</p>}
    </main>
  );
}
