/**
 * Android: the floating pill.
 *
 * Sharing a reel (or a screenshot) to HyperJudge opens the app's see-through activity
 * over Instagram (plugins/withFloatingPill.js). This draws only a black pill at the top:
 * "How many followers has @x?", < 10K >, Lock in. Then "Judging…", then the answer in the
 * same words as the iPhone island. It closes itself 8 seconds later and you're back on the reel.
 */
import * as Haptics from "expo-haptics";
import * as ImageManipulator from "expo-image-manipulator";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as auth from "./auth";

const STEPS = ["1K", "2K", "5K", "10K", "20K", "50K", "100K", "200K", "500K", "1M", "2M", "5M", "10M+"];
const BLUE = "#4C5BFF";
const GOLD = "#E0A100";
const GREEN = "#34C759";
const RED = "#FF6B61";

export type Shared = { url: string | null; image: string | null };
type Result = { line: string; points?: number; again?: boolean; followers?: number; handle?: string; total?: number; streak?: number; error?: string };

const short = (n: number) =>
  n >= 1e6 ? `${+(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M` : n >= 1e3 ? `${+(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}K` : String(n);

/** The screenshot, shrunk to a small JPEG so it fits in one request. */
async function shrink(uri: string): Promise<string | null> {
  try {
    const ctx = ImageManipulator.ImageManipulator.manipulate(uri).resize({ width: 1080 });
    const img = await ctx.renderAsync();
    const out = await img.saveAsync({ compress: 0.6, format: ImageManipulator.SaveFormat.JPEG, base64: true });
    return out.base64 ?? null;
  } catch {
    return null;
  }
}

export default function Pill({ shared, onClose }: { shared: Shared; onClose: () => void }) {
  const top = useSafeAreaInsets().top;
  const [phase, setPhase] = useState<"consent" | "guess" | "judging" | "result">(auth.get("aiOk") === "1" ? "guess" : "consent");
  const [i, setI] = useState(3); // 10K, like the island
  const [handle, setHandle] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const closing = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Name the creator in the question as soon as we can (links only; screenshots are read when you lock in).
  useEffect(() => {
    if (phase === "consent" || !shared.url) return;
    let live = true;
    fetch(`${auth.WEB}/api/judge?who=1`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: shared.url }) })
      .then((r) => r.text())
      .then((h) => live && /^[a-z0-9._]{1,30}$/.test(h.trim()) && setHandle(h.trim()))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [phase === "consent", shared.url]);

  useEffect(() => () => void (closing.current && clearTimeout(closing.current)), []);

  const lock = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setPhase("judging");
    let out: Result;
    try {
      const image = shared.url ? null : shared.image ? await shrink(shared.image) : null;
      if (!shared.url && !image) throw new Error("Couldn't read that screenshot. Try sharing the reel's link instead.");
      const token = await auth.idToken();
      const r = await fetch(`${auth.WEB}/api/judge`, {
        method: "POST",
        headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ ...(shared.url ? { url: shared.url } : { image }), guess: STEPS[i], player: auth.get("player") ?? "" }),
      });
      out = (await r.json()) as Result;
    } catch (e) {
      out = { line: e instanceof Error && e.message.startsWith("Couldn't") ? e.message : "Couldn't reach HyperJudge. Check your connection and try again.", error: "network" };
    }
    setResult(out);
    setPhase("result");
    if (typeof out.points === "number") Haptics.notificationAsync(out.points > 0 ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error).catch(() => {});
    closing.current = setTimeout(onClose, 8000);
  };

  const right = result && typeof result.points === "number" ? (result.again ? (/Nailed/.test(result.line) ? 3 : /Close/.test(result.line) ? 1 : 0) : result.points) : null;
  const tone = right === 3 ? GREEN : right === 1 ? GOLD : RED;

  return (
    <Pressable style={st.backdrop} onPress={onClose} accessibilityLabel="Close HyperJudge">
      <Pressable style={[st.pill, { marginTop: top + 8 }]} onPress={() => {}}>
        {phase === "consent" ? (
          <View style={{ gap: 12 }}>
            <Text style={st.title}>Before your first round</Text>
            <Text style={st.body}>
              HyperJudge sends the reel's link (or your screenshot) to its server and to Anthropic's Claude to find the creator and their public follower count.
            </Text>
            <View style={st.row}>
              <Pressable style={[st.btn, st.btnDark]} onPress={onClose}>
                <Text style={st.btnText}>Not now</Text>
              </Pressable>
              <Pressable
                style={[st.btn, { backgroundColor: BLUE }]}
                onPress={() => {
                  auth.set("aiOk", "1");
                  setPhase("guess");
                }}
              >
                <Text style={st.btnText}>OK</Text>
              </Pressable>
            </View>
          </View>
        ) : phase === "guess" ? (
          <View style={{ gap: 12 }}>
            <View style={st.headRow}>
              <Image source={require("./assets/icon.png")} style={st.mark} accessibilityIgnoresInvertColors />
              <Text style={st.q} numberOfLines={2}>
                How many followers has <Text style={st.qStrong}>{handle ? `@${handle}` : "this creator"}</Text>?
              </Text>
              <Pressable onPress={onClose} hitSlop={12} accessibilityLabel="Close" style={st.close}>
                <View style={[st.bar, { transform: [{ rotate: "45deg" }] }]} />
                <View style={[st.bar, { transform: [{ rotate: "-45deg" }] }]} />
              </Pressable>
            </View>
            <View style={st.wheel}>
              <Pressable accessibilityLabel="Fewer" style={st.arrow} onPress={() => (setI((n) => Math.max(0, n - 1)), Haptics.selectionAsync().catch(() => {}))}>
                <View style={[st.chev, { transform: [{ rotate: "45deg" }], marginLeft: 6 }]} />
              </Pressable>
              <Text style={st.value} accessibilityLiveRegion="polite">
                {STEPS[i]}
              </Text>
              <Pressable accessibilityLabel="More" style={st.arrow} onPress={() => (setI((n) => Math.min(STEPS.length - 1, n + 1)), Haptics.selectionAsync().catch(() => {}))}>
                <View style={[st.chev, { transform: [{ rotate: "-135deg" }], marginRight: 6 }]} />
              </Pressable>
            </View>
            <View style={st.dots}>
              {STEPS.map((x, k) => (
                <View key={x} style={[st.dot, k === i && { backgroundColor: BLUE }]} />
              ))}
            </View>
            <Pressable style={st.lock} onPress={lock}>
              <Text style={[st.btnText, { fontSize: 17 }]}>Lock in</Text>
            </Pressable>
          </View>
        ) : phase === "judging" ? (
          <View style={[st.row, { alignItems: "center" }]}>
            <ActivityIndicator color={BLUE} />
            <Text style={st.title}>Judging…</Text>
          </View>
        ) : result && right !== null && typeof result.followers === "number" ? (
          <View style={{ gap: 8 }}>
            <View style={st.verdictRow}>
              <Text style={[st.verdict, { color: tone }]}>{right === 3 ? "Nailed it!" : right === 1 ? "Close!" : "Miss"}</Text>
              <Text style={[st.verdictPts, { color: tone }]}>{result.again ? "Judged today, no points" : right ? `+${right}` : "0"}</Text>
            </View>
            <Text style={st.body}>
              @{result.handle} has <Text style={st.qStrong}>{short(result.followers)}</Text>. You said {STEPS[i]}.
            </Text>
            <View style={st.row}>
              {typeof result.total === "number" ? <Text style={st.tag}>{result.total} pts</Text> : null}
              {result.streak && result.streak > 1 ? <Text style={st.tag}>{result.streak} in a row</Text> : null}
            </View>
          </View>
        ) : (
          <Text style={st.body}>{result?.line ?? "Something went wrong."}</Text>
        )}
      </Pressable>
    </Pressable>
  );
}

const st = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "transparent", paddingHorizontal: 12 },
  pill: { backgroundColor: "#000", borderRadius: 30, padding: 16, paddingBottom: 14, elevation: 12, shadowColor: "#000", shadowOpacity: 0.5, shadowRadius: 15 },
  headRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  mark: { width: 26, height: 26, borderRadius: 13 },
  q: { flex: 1, color: "#c9c9d1", fontSize: 14 },
  qStrong: { color: "#fff", fontWeight: "600" },
  close: { width: 36, height: 36, alignItems: "center", justifyContent: "center", marginRight: -6 },
  bar: { position: "absolute", width: 16, height: 2.4, borderRadius: 1.2, backgroundColor: "#8d8d99" },
  wheel: { flexDirection: "row", alignItems: "center", gap: 10 },
  arrow: { width: 52, height: 52, borderRadius: 26, backgroundColor: "#1e1e26", alignItems: "center", justifyContent: "center" },
  chev: { width: 12, height: 12, borderLeftWidth: 2.6, borderBottomWidth: 2.6, borderColor: "#fff", borderRadius: 1 },
  value: { flex: 1, textAlign: "center", color: "#fff", fontSize: 40, fontWeight: "700", letterSpacing: -0.8 },
  dots: { flexDirection: "row", gap: 4, justifyContent: "center" },
  dot: { width: 14, height: 4, borderRadius: 2, backgroundColor: "#33333d" },
  row: { flexDirection: "row", gap: 8 },
  btn: { flex: 1, height: 50, borderRadius: 25, alignItems: "center", justifyContent: "center" },
  btnDark: { backgroundColor: "#1e1e26" },
  lock: { height: 50, borderRadius: 25, alignItems: "center", justifyContent: "center", backgroundColor: BLUE },
  btnText: { color: "#fff", fontSize: 16, fontWeight: "600" },
  title: { color: "#fff", fontSize: 16, fontWeight: "600" },
  body: { color: "#e6e6ec", fontSize: 15, lineHeight: 21 },
  verdictRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: 12 },
  verdict: { fontSize: 22, fontWeight: "700" },
  verdictPts: { fontSize: 15, fontWeight: "600", flexShrink: 1, textAlign: "right" },
  tag: { color: "#a9a9b5", fontSize: 13, backgroundColor: "#1e1e26", borderRadius: 10, paddingHorizontal: 10, paddingVertical: 5, overflow: "hidden" },
});
