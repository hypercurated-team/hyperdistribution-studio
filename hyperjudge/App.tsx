import * as Haptics from "expo-haptics";
import * as Updates from "expo-updates";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useRef, useState, type ComponentRef } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  BackHandler,
  Linking,
  Modal,
  Pressable,
  RefreshControl,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
} from "react-native";
import { useShareIntent } from "expo-share-intent";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import * as auth from "./auth";
import Pill from "./Pill";
import { JudgeTour } from "./tour/JudgeTour";
import { replayTour, tourTarget } from "./tour/Tour";
import { addShortcut, openAssistiveTouch, openInstagram } from "./setup";

/** Same steps as the shortcut and the server (api/judge.ts STEPS). */
const STEPS = ["1K", "2K", "5K", "10K", "20K", "50K", "100K", "200K", "500K", "1M", "2M", "5M", "10M+"];
const BLUE = "#4C5BFF";
const GOLD = "#E0A100";
const GREEN = "#34C759";
const RED = "#FF453A";
const ANDROID = Platform.OS === "android";

type Row = { id?: string; rank: number; name: string; points: number; me: boolean };

export default function App() {
  const dark = useColorScheme() === "dark";
  const c = dark ? colors.dark : colors.light;
  const [tab, setTab] = useState<Tab>("play");
  const [me, setMe] = useState(auth.account);
  const [signIn, setSignIn] = useState(false);
  // Rounds send screen text or a username to our server and Anthropic's Claude: ask first (App Review 5.1.2).
  const [asking, setAsking] = useState<null | (() => void)>(null);
  const consent = useCallback((then: () => void) => {
    if (auth.get("aiOk") === "1") then();
    else setAsking(() => then);
  }, []);

  // Android: a reel or screenshot shared from Instagram opens the floating pill instead of the app.
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntent({ disabled: !ANDROID });

  // Apply a new over-the-air update right away instead of on the next launch.
  useEffect(() => {
    const check = async () => {
      if (__DEV__ || !Updates.isEnabled) return;
      try {
        const r = await Updates.checkForUpdateAsync();
        if (!r.isAvailable) return;
        await Updates.fetchUpdateAsync();
        await Updates.reloadAsync();
      } catch {}
    };
    check();
    const sub = AppState.addEventListener("change", (st) => {
      if (st === "active") check();
    });
    return () => sub.remove();
  }, []);

  if (ANDROID && hasShareIntent) {
    const file = shareIntent.files?.find((f) => f.mimeType?.startsWith("image/"))?.path ?? null;
    const url = shareIntent.webUrl ?? (/instagram\.com\//i.test(shareIntent.text ?? "") ? shareIntent.text ?? null : null);
    return (
      <SafeAreaProvider>
        <StatusBar style="light" />
        <Pill
          shared={{ url, image: url ? null : file && !file.startsWith("file:") && !file.startsWith("content:") ? `file://${file}` : file }}
          onClose={() => {
            resetShareIntent();
            BackHandler.exitApp();
          }}
        />
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={[s.screen, { backgroundColor: c.bg }]}>
        <StatusBar style={dark ? "light" : "dark"} />
        <View style={s.header}>
          <Text style={[s.title, { color: c.text }]}>HyperJudge</Text>
          <Pressable ref={tourTarget("tour.account")} onPress={() => setSignIn(true)} hitSlop={8}>
            <Text style={[s.link, { color: BLUE }]}>{me ? me.name || me.email.split("@")[0] : "Sign in"}</Text>
          </Pressable>
        </View>
        <View style={[s.segment, { backgroundColor: c.seg }]}>
          {TABS.filter(([t]) => !(ANDROID && t === "setup")).map(([t, label]) => (
            <Pressable
              key={t}
              ref={tourTarget(`tour.${t}`)}
              onPress={() => setTab(t)}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === t }}
              style={[s.segItem, tab === t && { backgroundColor: c.segOn }]}
            >
              <Text style={[s.segText, { color: c.text, fontWeight: tab === t ? "600" : "500" }]}>{label}</Text>
            </Pressable>
          ))}
        </View>
        {tab === "play" ? (
          <Play c={c} onSetup={() => setTab("setup")} consent={consent} />
        ) : tab === "board" ? (
          <Board c={c} me={me} onSignIn={() => setSignIn(true)} />
        ) : (
          <Setup c={c} me={me} onSignIn={() => setSignIn(true)} onDone={() => setTab("play")} consent={consent} />
        )}
        <ConsentSheet
          c={c}
          open={!!asking}
          onAnswer={(ok) => {
            const then = asking;
            setAsking(null);
            if (ok) {
              auth.set("aiOk", "1");
              then?.();
            }
          }}
        />
        <SignInSheet c={c} open={signIn} me={me} onClose={() => setSignIn(false)} onChange={() => setMe(auth.account())} />
        <JudgeTour who={me?.uid ?? "guest"} dark={dark} c={c} ready={tab === "play" && !signIn && !asking} />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

type C = typeof colors.light;
type Tab = "play" | "board" | "setup";
const TABS: [Tab, string][] = [
  ["play", "Play"],
  ["board", "Leaderboard"],
  ["setup", "Setup"],
];

/** Normalises "@Some.Creator", "instagram.com/some.creator/?hl=en" → "some.creator". */
const cleanHandle = (raw: string) =>
  raw
    .trim()
    .replace(/^https?:\/\/(www\.)?instagram\.com\//i, "")
    .replace(/^@/, "")
    .split(/[/?#\s]/)[0]
    .toLowerCase();

type Played = { line: string; points?: number; followers?: number; handle?: string };

function Play({ c, onSetup, consent }: { c: C; onSetup: () => void; consent: (then: () => void) => void }) {
  const [handle, setHandle] = useState("");
  const [guess, setGuess] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [played, setPlayed] = useState<Played | null>(null);
  const [note, setNote] = useState("");

  // A full round inside the app: the same server round the shortcut uses, with a typed username.
  const check = () =>
    consent(async () => {
      const h = cleanHandle(handle);
      if (!/^[a-z0-9._]{1,30}$/.test(h)) return setNote("Type a creator's username, like natgeo.");
      if (guess === null) return setNote("Pick your guess first.");
      setNote("");
      setBusy(true);
      setPlayed(null);
      try {
        const token = await auth.idToken();
        const r = await fetch(`${auth.WEB}/api/judge`, {
          method: "POST",
          headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
          body: JSON.stringify({ handle: h, guess: STEPS[guess], player: auth.get("player") ?? "" }),
        });
        const j = (await r.json()) as Played;
        setPlayed(j);
        if (typeof j.points === "number") Haptics.notificationAsync(j.points > 0 ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error).catch(() => {});
      } catch {
        setNote("Couldn't reach HyperJudge. Check your connection and try again.");
      }
      setBusy(false);
    });

  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [head, ...rest] = (played?.line ?? "").split("\n");
  const scrollCard = (
    <View ref={tourTarget("tour.scroll")} collapsable={false} style={[s.card, { backgroundColor: c.card }]}>
      <Text style={[s.cardTitle, { color: c.text }]}>Play while you scroll</Text>
      {(ANDROID
        ? ["On a reel in Instagram, tap Share, then HyperJudge.", "Guess the creator's followers in the pill. You stay on the reel."]
        : [
            "Set up the HyperJudge shortcut once (Setup tab).",
            "On any reel, tap your HyperJudge button and pick a guess.",
            "Keep watching. Your score drops in as a banner.",
          ]
      ).map((t, i) => (
        <View key={t} style={s.howRow}>
          <Text style={[s.howNum, { color: BLUE }]}>{i + 1}</Text>
          <Text style={[s.body, { color: c.text, flex: 1 }]}>{t}</Text>
        </View>
      ))}
      <Pressable onPress={ANDROID ? openInstagram : onSetup} style={({ pressed }) => [s.button, { opacity: pressed ? 0.6 : 1, backgroundColor: c.bg }]}>
        <Text style={[s.buttonText, { color: BLUE }]}>{ANDROID ? "Open Instagram" : "Set up the shortcut"}</Text>
      </Pressable>
    </View>
  );
  return (
    <ScrollView ref={scroll} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      {ANDROID ? scrollCard : null}
      <View style={[s.card, { backgroundColor: c.card }]}>
        <Text style={[s.cardTitle, { color: c.text }]}>Play a round</Text>
        <Text style={[s.small, { color: c.dim }]}>Type any public creator's username, guess their followers, and see how close you are.</Text>
        <TextInput
          value={handle}
          onChangeText={setHandle}
          placeholder="Creator's username, e.g. natgeo"
          placeholderTextColor={c.dim}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="done"
          style={[s.input, s.field, { color: c.text, backgroundColor: c.bg }]}
        />
        <View ref={tourTarget("tour.guess")} collapsable={false} style={s.chips}>
          {STEPS.map((st, i) => (
            <Pressable
              key={st}
              onPress={() => {
                setGuess(i);
                Haptics.selectionAsync().catch(() => {});
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: guess === i }}
              style={[s.chip, { backgroundColor: guess === i ? BLUE : c.bg }]}
            >
              <Text style={[s.chipText, { color: guess === i ? "#fff" : c.text }]}>{st}</Text>
            </Pressable>
          ))}
        </View>
        <Pressable disabled={busy} onPress={check} style={({ pressed }) => [s.button, { opacity: pressed || busy ? 0.6 : 1 }]}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.buttonText}>Check my guess</Text>}
        </Pressable>
        {note ? <Text style={[s.small, { color: c.dim, textAlign: "center" }]}>{note}</Text> : null}
        {played ? (
          <View style={{ gap: 4, alignItems: "center", paddingTop: 4 }}>
            <Text style={[s.resultTitle, { color: verdictColor(head, c) }]}>{head}</Text>
            {rest.map((t) => (
              <Text key={t} style={[s.body, { color: c.text, textAlign: "center" }]}>
                {t}
              </Text>
            ))}
          </View>
        ) : null}
      </View>

      {ANDROID ? null : scrollCard}
      {ANDROID ? null : (
        <View style={[s.card, { backgroundColor: c.card }]}>
          <Text style={[s.small, { color: c.dim }]}>SCORING</Text>
          <Text style={[s.body, { color: c.text }]}>
            Same step: <Text style={{ fontWeight: "700" }}>3 points</Text>
            {"\n"}One step off: <Text style={{ fontWeight: "700" }}>1 point</Text>
            {"\n"}Further: 0
          </Text>
          <Text style={[s.small, { color: c.dim }]}>Steps: {STEPS.join(" · ")}</Text>
        </View>
      )}
      {ANDROID ? (
        <Text style={[s.small, { color: c.dim, textAlign: "center" }]}>
          Same account and leaderboard as HyperJudge on iPhone and on the web. Nailed it is 3 points, close is 1.
        </Text>
      ) : null}
      <Pressable
        onPress={() => {
          scroll.current?.scrollTo({ y: 0, animated: false });
          replayTour();
        }}
        accessibilityRole="button"
        style={{ minHeight: 44, justifyContent: "center" }}
      >
        <Text style={[s.small, { color: BLUE, textAlign: "center" }]}>Replay the tour</Text>
      </Pressable>
      <Text style={[s.small, { color: c.dim, textAlign: "center" }]}>
        Uses public follower counts. HyperJudge is not affiliated with, endorsed or sponsored by Instagram or Meta.
      </Text>
    </ScrollView>
  );
}

const verdictColor = (title: string, c: C) => (/Nailed/.test(title) ? GOLD : /Close/.test(title) ? BLUE : /Miss/.test(title) ? RED : c.text);

/** The three things to do once. Each row is the button; a tick shows what's done. */
function Setup({ c, me, onSignIn, onDone, consent }: { c: C; me: auth.Account | null; onSignIn: () => void; onDone: () => void; consent: (then: () => void) => void }) {
  const [done, setDone] = useState(() => (auth.get("setupSteps") ?? "").split(",").filter((id) => id && id !== "shortcut" && id !== "shortcut2"));
  const [note, setNote] = useState("");
  // Your leaderboard code: the shortcut can't sign in, so it sends this instead.
  const [code, setCode] = useState(() => (me ? auth.get("code") ?? "" : ""));
  useEffect(() => {
    if (!me) return setCode("");
    let live = true;
    (async () => {
      const token = await auth.idToken();
      if (!token) return;
      const r = await fetch(`${auth.WEB}/api/judge?code=1`, { headers: { authorization: `Bearer ${token}` } });
      const j = await r.json();
      if (live && j.code) {
        auth.set("code", j.code);
        setCode(j.code);
      }
    })().catch(() => {});
    return () => {
      live = false;
    };
  }, [me?.uid]);
  const steps: { id: string; title: string; detail: string; action: string; run: () => Promise<void> }[] = [
    // "shortcut3": the shortcut now asks for your leaderboard code, so everyone adds it once more.
    {
      id: "shortcut3",
      title: "Add the shortcut",
      detail: code
        ? "Pick Shortcuts in the share sheet. When it asks, paste your code from above. Have an older one? Replace it."
        : "Pick Shortcuts in the share sheet, then Add Shortcut. Have an older one? Replace it.",
      action: "Add",
      run: addShortcut,
    },
    { id: "touch", title: "Put it on AssistiveTouch", detail: "Turn on AssistiveTouch, then set Single-Tap to HyperJudge. Back Tap works too.", action: "Open", run: openAssistiveTouch },
    { id: "insta", title: "Play on a reel", detail: "Tap the button on any reel, pick a guess, and the answer shows up as a banner.", action: "Open", run: openInstagram },
  ];
  const mark = (id: string) => {
    const next = Array.from(new Set([...done, id]));
    setDone(next);
    auth.set("setupSteps", next.join(","));
    if (next.length === steps.length) auth.set("setupDone", "1");
  };
  const allDone = done.length >= steps.length;

  return (
    <ScrollView contentContainerStyle={s.content}>
      <Text style={[s.lede, { color: c.dim }]}>Three taps, once. After that, HyperJudge is one tap away on any reel.</Text>
      {me ? (
        <View style={[s.card, { backgroundColor: c.card, alignItems: "center", gap: 6 }]}>
          <Text style={[s.small, { color: c.dim }]}>Your leaderboard code</Text>
          <Text selectable style={[s.code, { color: c.text }]}>{code || "…"}</Text>
          <Text style={[s.small, { color: c.dim, textAlign: "center" }]}>Press and hold to copy it. Rounds then count for {me.name || me.email.split("@")[0]}.</Text>
        </View>
      ) : (
        <Pressable onPress={onSignIn} style={({ pressed }) => [s.banner, { backgroundColor: c.band, opacity: pressed ? 0.7 : 1 }]}>
          <Text style={[s.body, { color: c.text, flex: 1 }]}>Sign in first to get a code, so your rounds count on the leaderboard.</Text>
          <Text style={[s.body, { color: BLUE, fontWeight: "600" }]}>Sign in</Text>
        </Pressable>
      )}
      <View style={[s.group, { backgroundColor: c.card }]}>
        {steps.map((st, i) => {
          const ok = done.includes(st.id);
          return (
            <Pressable
              key={st.id}
              onPress={() => {
                const go = () =>
                  st
                    .run()
                    .then(() => mark(st.id))
                    .catch((e) => setNote(String(e?.message ?? e)));
                if (st.id === "shortcut3") consent(go);
                else go();
              }}
              style={({ pressed }) => [s.setupRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }, { opacity: pressed ? 0.6 : 1 }]}
            >
              <View style={[s.badge, { backgroundColor: ok ? GREEN : BLUE }]}>
                <Text style={s.badgeText}>{ok ? "✓" : i + 1}</Text>
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[s.rowTitle, { color: c.text }]}>{st.title}</Text>
                <Text style={[s.small, { color: c.dim }]}>{st.detail}</Text>
              </View>
              <Text style={[s.rowAction, { color: BLUE }]}>{st.action}</Text>
            </Pressable>
          );
        })}
      </View>
      {note ? <Text style={[s.small, { color: c.dim, textAlign: "center" }]}>{note}</Text> : null}
      <Pressable
        onPress={() => {
          auth.set("setupDone", "1");
          onDone();
        }}
        style={({ pressed }) => [s.button, { opacity: pressed ? 0.7 : 1, backgroundColor: allDone ? BLUE : c.card }]}
      >
        <Text style={[s.buttonText, { color: allDone ? "#fff" : BLUE }]}>{allDone ? "Start playing" : "I've done this already"}</Text>
      </Pressable>
    </ScrollView>
  );
}

function Board({ c, me, onSignIn }: { c: C; me: auth.Account | null; onSignIn: () => void }) {
  const [period, setPeriod] = useState<"today" | "all">("today");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [mine, setMine] = useState<{ rank: number; points: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [hidden, setHidden] = useState(() => (auth.get("hidden") ?? "").split(",").filter(Boolean));

  // Leaderboard names are typed by players: anyone can report a name or hide a player (App Review 1.2).
  const act = (r: Row) => {
    if (!r.id || r.me) return;
    Alert.alert(r.name, "Is this name offensive or abusive?", [
      {
        text: "Report name",
        onPress: () =>
          fetch(`${auth.WEB}/api/judge?report=1`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ id: r.id, reason: "name" }),
          })
            .then(() => {
              Alert.alert("Thanks for reporting", "The name has been removed and we'll review the player.");
              load();
            })
            .catch(() => Alert.alert("Couldn't send the report", "Check your connection and try again.")),
      },
      {
        text: "Hide this player",
        style: "destructive",
        onPress: () => {
          const next = Array.from(new Set([...hidden, r.id!]));
          setHidden(next);
          auth.set("hidden", next.join(","));
        },
      },
      { text: "Cancel", style: "cancel" },
    ]);
  };

  const load = useCallback(async () => {
    setLoading(true);
    setErr("");
    try {
      const token = await auth.idToken();
      const r = await fetch(`${auth.WEB}/api/judge?board=1&period=${period}`, {
        headers: token ? { authorization: `Bearer ${token}` } : {},
      });
      const j = await r.json();
      setRows(j.board ?? []);
      setMine(j.me ?? null);
    } catch {
      setErr("Couldn't load the leaderboard. Pull to try again.");
    }
    setLoading(false);
  }, [period, me?.uid]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <ScrollView contentContainerStyle={s.content} refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}>
      <View style={[s.segment, { backgroundColor: c.seg, marginHorizontal: 0, marginTop: 0 }]}>
        {(["today", "all"] as const).map((p) => (
          <Pressable key={p} onPress={() => setPeriod(p)} style={[s.segItem, period === p && { backgroundColor: c.segOn }]}>
            <Text style={[s.segText, { color: c.text }]}>{p === "today" ? "Today" : "All time"}</Text>
          </Pressable>
        ))}
      </View>
      {!me ? (
        <Pressable onPress={onSignIn} style={[s.card, { backgroundColor: c.card }]}>
          <Text style={[s.body, { color: c.text }]}>Sign in with your Hypercurated account to get on the leaderboard.</Text>
          <Text style={[s.body, { color: BLUE, fontWeight: "600" }]}>Sign in</Text>
        </Pressable>
      ) : mine ? (
        <View style={[s.card, { backgroundColor: c.card }]}>
          <Text style={[s.body, { color: c.dim }]}>You're</Text>
          <Text style={[s.resultTitle, { color: c.text }]}>
            #{mine.rank} · {mine.points} pts
          </Text>
        </View>
      ) : null}
      <View style={[s.card, { backgroundColor: c.card, paddingVertical: 4 }]}>
        {rows === null ? (
          <ActivityIndicator style={{ marginVertical: 24 }} />
        ) : rows.length === 0 ? (
          <Text style={[s.body, { color: c.dim, paddingVertical: 16, textAlign: "center" }]}>
            {err || (period === "today" ? "No one has played today yet. Be first." : "No scores yet.")}
          </Text>
        ) : (
          rows
            .filter((r) => !r.id || !hidden.includes(r.id))
            .map((r, i) => (
            <Pressable
              key={`${r.rank}-${r.name}`}
              onLongPress={() => act(r)}
              accessibilityHint={r.me ? undefined : "Touch and hold to report or hide"}
              style={[s.boardRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}
            >
              <Text style={[s.rank, { color: r.rank <= 3 ? BLUE : c.dim }]}>{r.rank <= 3 ? ["🥇", "🥈", "🥉"][r.rank - 1] : r.rank}</Text>
              <Text style={[s.body, { color: c.text, flex: 1, fontWeight: r.me ? "700" : "400" }]} numberOfLines={1}>
                {r.name}
                {r.me ? " (you)" : ""}
              </Text>
              <Text style={[s.body, { color: c.text, fontVariant: ["tabular-nums"] }]}>{r.points}</Text>
              {!r.me && r.id ? (
                <Pressable onPress={() => act(r)} hitSlop={10} accessibilityLabel={`Report or hide ${r.name}`}>
                  <Text style={[s.body, { color: c.dim }]}>•••</Text>
                </Pressable>
              ) : null}
            </Pressable>
          ))
        )}
      </View>
      <Text style={[s.small, { color: c.dim, textAlign: "center" }]}>Tap ••• next to a name to report it or hide that player.</Text>
    </ScrollView>
  );
}

function ConsentSheet({ c, open, onAnswer }: { c: C; open: boolean; onAnswer: (ok: boolean) => void }) {
  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => onAnswer(false)}>
      <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={[s.content, { paddingTop: 32 }]}>
        <Text style={[s.title, { color: c.text, fontSize: 28 }]}>Before you play</Text>
        <Text style={[s.body, { color: c.text }]}>To score a round, HyperJudge needs to find out who the creator is and how many followers they have.</Text>
        <View style={[s.card, { backgroundColor: c.card }]}>
          <Text style={[s.cardTitle, { color: c.text }]}>What is sent</Text>
          <Text style={[s.body, { color: c.text }]}>
            • The username you type, or the text on your screen when you use the shortcut (never the screenshot itself){"\n"}• Your guess, and your leaderboard name or code
          </Text>
          <Text style={[s.cardTitle, { color: c.text }]}>Who gets it</Text>
          <Text style={[s.body, { color: c.text }]}>
            Our server sends it to Anthropic's Claude, an AI service, which works out the creator and looks up their public follower count. We don't keep the screen text after the round.
          </Text>
        </View>
        <Pressable onPress={() => Linking.openURL(`${auth.WEB}/privacy`)}>
          <Text style={[s.small, { color: BLUE, textAlign: "center" }]}>Privacy policy</Text>
        </Pressable>
        <Pressable onPress={() => onAnswer(true)} style={({ pressed }) => [s.button, { opacity: pressed ? 0.7 : 1 }]}>
          <Text style={s.buttonText}>Allow and play</Text>
        </Pressable>
        <Pressable onPress={() => onAnswer(false)} style={({ pressed }) => [s.button, { opacity: pressed ? 0.7 : 1, backgroundColor: c.card, marginTop: 0 }]}>
          <Text style={[s.buttonText, { color: BLUE }]}>Not now</Text>
        </Pressable>
        <Text style={[s.small, { color: c.dim, textAlign: "center" }]}>You can still browse the leaderboard without allowing this.</Text>
      </ScrollView>
    </Modal>
  );
}

function SignInSheet({ c, open, me, onClose, onChange }: { c: C; open: boolean; me: auth.Account | null; onClose: () => void; onChange: () => void }) {
  const [providers, setProviders] = useState<Partial<Record<auth.Provider, boolean>>>({});
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState(() => auth.get("player") ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    if (open) auth.setup().then((r) => setProviders(r.providers)).catch(() => {});
  }, [open]);

  const go = async (f: () => Promise<unknown>) => {
    setBusy(true);
    setMsg("");
    try {
      const ok = await f();
      if (ok !== false) {
        onChange();
        onClose();
      }
    } catch (e) {
      setMsg(String((e as Error)?.message ?? e));
    }
    setBusy(false);
  };

  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={[s.content, { paddingTop: 24 }]} keyboardShouldPersistTaps="handled">
        <View style={s.rowBetween}>
          <Text style={[s.title, { color: c.text, fontSize: 28 }]}>{me ? "Account" : "Sign in"}</Text>
          <Pressable onPress={onClose} hitSlop={8}>
            <Text style={[s.link, { color: BLUE }]}>Done</Text>
          </Pressable>
        </View>
        {me ? (
          <>
            <View style={[s.card, { backgroundColor: c.card }]}>
              <Text style={[s.body, { color: c.dim }]}>Signed in as</Text>
              <Text style={[s.body, { color: c.text, fontWeight: "600" }]}>{me.email || me.name}</Text>
            </View>
            <Text style={[s.section, { color: c.dim }]}>NAME ON THE LEADERBOARD</Text>
            <View style={[s.card, { backgroundColor: c.card, paddingVertical: 4 }]}>
              <TextInput
                value={name}
                onChangeText={(v) => {
                  setName(v);
                  auth.set("player", v.trim());
                }}
                placeholder="Pick a name"
                placeholderTextColor={c.dim}
                maxLength={24}
                style={[s.input, { color: c.text }]}
              />
            </View>
            <Text style={[s.small, { color: c.dim, marginHorizontal: 16 }]}>Everyone can see this name. Offensive names are removed.</Text>
            <Pressable
              onPress={() => {
                auth.signOut();
                onChange();
                onClose();
              }}
              style={[s.card, { backgroundColor: c.card, alignItems: "center" }]}
            >
              <Text style={[s.body, { color: "#FF3B30" }]}>Sign out</Text>
            </Pressable>
            <Pressable
              disabled={busy}
              onPress={() =>
                Alert.alert("Delete your account?", "This removes your account, your leaderboard code and your scores. It can't be undone.", [
                  { text: "Cancel", style: "cancel" },
                  { text: "Delete", style: "destructive", onPress: () => go(() => auth.deleteAccount()) },
                ])
              }
              style={[s.card, { backgroundColor: c.card, alignItems: "center" }]}
            >
              <Text style={[s.body, { color: "#FF3B30" }]}>{busy ? "Deleting…" : "Delete account"}</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Text style={[s.body, { color: c.dim }]}>Optional. Sign in to put your rounds on the leaderboard. Use your Hypercurated account, the same one as HyperMixer.</Text>
            <Text style={[s.small, { color: c.dim }]}>By signing in you agree to the Terms: no offensive or abusive names or behaviour.</Text>
            {(["apple", "google", "microsoft"] as const)
              .filter((p) => providers[p])
              .map((p) => (
                <Pressable
                  key={p}
                  disabled={busy}
                  onPress={() => go(() => auth.provider(p))}
                  style={[s.button, { backgroundColor: p === "apple" ? (c === colors.dark ? "#fff" : "#000") : c.card, marginTop: 0 }]}
                >
                  <Text style={[s.buttonText, { color: p === "apple" ? (c === colors.dark ? "#000" : "#fff") : c.text }]}>
                    Continue with {p === "apple" ? "Apple" : p === "google" ? "Google" : "Microsoft"}
                  </Text>
                </Pressable>
              ))}
            <View style={[s.card, { backgroundColor: c.card, paddingVertical: 4, gap: 0 }]}>
              <TextInput value={email} onChangeText={setEmail} placeholder="Email" placeholderTextColor={c.dim} autoCapitalize="none" keyboardType="email-address" textContentType="username" style={[s.input, { color: c.text }]} />
              <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.line }} />
              <TextInput value={password} onChangeText={setPassword} placeholder="Password" placeholderTextColor={c.dim} secureTextEntry textContentType="password" style={[s.input, { color: c.text }]} />
            </View>
            <Pressable disabled={busy} onPress={() => go(() => auth.email("in", email, password))} style={[s.button, { opacity: busy ? 0.6 : 1, marginTop: 0 }]}>
              <Text style={s.buttonText}>{busy ? "Signing in…" : "Sign in"}</Text>
            </Pressable>
            <View style={s.rowBetween}>
              <Pressable disabled={busy} onPress={() => go(() => auth.email("up", email, password))}>
                <Text style={[s.small, { color: BLUE }]}>Create an account</Text>
              </Pressable>
              <Pressable
                disabled={busy}
                onPress={() =>
                  auth.resetPassword(email).then(
                    () => setMsg("Check your email for a reset link."),
                    (e) => setMsg(String(e?.message ?? e)),
                  )
                }
              >
                <Text style={[s.small, { color: BLUE }]}>Forgot password?</Text>
              </Pressable>
            </View>
          </>
        )}
        {msg ? <Text style={[s.small, { color: c.dim, textAlign: "center" }]}>{msg}</Text> : null}
        <View style={[s.rowBetween, { justifyContent: "center", gap: 24, marginTop: 8 }]}>
          <Pressable onPress={() => Linking.openURL(`${auth.WEB}/support`)}>
            <Text style={[s.small, { color: BLUE }]}>Help and support</Text>
          </Pressable>
          <Pressable onPress={() => Linking.openURL(`${auth.WEB}/privacy`)}>
            <Text style={[s.small, { color: BLUE }]}>Privacy policy</Text>
          </Pressable>
          <Pressable onPress={() => Linking.openURL(`${auth.WEB}/terms`)}>
            <Text style={[s.small, { color: BLUE }]}>Terms</Text>
          </Pressable>
        </View>
      </ScrollView>
    </Modal>
  );
}

const colors = {
  light: { bg: "#F2F2F7", card: "#FFFFFF", text: "#000000", dim: "#6E6E73", band: "#E9EBFF", line: "#D1D1D6", segOn: "#FFFFFF", seg: "#E3E3E8" },
  dark: { bg: "#000000", card: "#1C1C1E", text: "#FFFFFF", dim: "#98989F", band: "#1F2250", line: "#38383A", segOn: "#636366", seg: "#1C1C1E" },
};

const s = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", paddingHorizontal: 16, paddingTop: 12 },
  content: { padding: 16, paddingBottom: 48, gap: 12 },
  title: { fontSize: 34, fontWeight: "700" },
  link: { fontSize: 17, fontWeight: "500", marginBottom: 6 },
  segment: { flexDirection: "row", borderRadius: 9, padding: 2, marginHorizontal: 16, marginTop: 12 },
  segItem: { flex: 1, paddingVertical: 6, borderRadius: 7, alignItems: "center" },
  segText: { fontSize: 13 },
  banner: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12 },
  prompt: { fontSize: 15, textAlign: "center" },
  howRow: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  howNum: { width: 18, fontSize: 17, fontWeight: "700", lineHeight: 20 },
  lede: { fontSize: 15, lineHeight: 21, paddingHorizontal: 4 },
  group: { borderRadius: 12, paddingHorizontal: 16 },
  rowTitle: { fontSize: 17, fontWeight: "500" },
  rowAction: { fontSize: 17, fontWeight: "600" },
  card: { borderRadius: 16, padding: 16, gap: 8 },
  cardTitle: { fontSize: 17, fontWeight: "600" },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  setupRow: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 14 },
  badge: { width: 28, height: 28, borderRadius: 14, backgroundColor: BLUE, alignItems: "center", justifyContent: "center" },
  badgeText: { color: "#fff", fontWeight: "700" },
  button: { backgroundColor: BLUE, borderRadius: 14, paddingVertical: 14, alignItems: "center", marginTop: 8 },
  buttonText: { color: "#FFFFFF", fontSize: 17, fontWeight: "600" },
  small: { fontSize: 13 },
  code: { fontSize: 28, fontWeight: "700", letterSpacing: 2, fontVariant: ["tabular-nums"] },
  resultTitle: { fontSize: 22, fontWeight: "700" },
  body: { fontSize: 15, lineHeight: 20 },
  section: { fontSize: 13, marginTop: 4, marginLeft: 16 },
  input: { fontSize: 17, paddingVertical: 12 },
  field: { borderRadius: 10, paddingHorizontal: 12 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderRadius: 10, paddingVertical: 8, paddingHorizontal: 12, minWidth: 56, alignItems: "center" },
  chipText: { fontSize: 15, fontWeight: "600", fontVariant: ["tabular-nums"] },
  boardRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
  rank: { width: 28, fontSize: 15, fontWeight: "700", textAlign: "center" },
});
