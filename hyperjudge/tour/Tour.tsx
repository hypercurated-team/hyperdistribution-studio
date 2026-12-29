/* The product tour, one file for every suite app (Hypercurated's tour, decision 183, made portable; decisions 252 and 253).
 * The source is apps/hypersenses/src/tour/Tour.tsx in the hypercurated repo. This copy differs in one thing: "seen" is kept
 * in this app's own storage (auth.ts), because AsyncStorage is not in the released builds and an update cannot add it.
 * A dimmed screen with a rounded hole over the element being explained and a card beside it: Skip, Back, Next, "2 of 4".
 *
 *   <TourTarget id="tour.x">…</TourTarget>   marks an element (or `ref={useTourTarget('tour.x')}` on a native view)
 *   <TourOverlay … />                        mounted once, last, at the root of the signed-in app; starts the tour once per person
 *   replayTour()                             for the "Replay the tour" row in Settings
 *
 * It imports nothing from the app and needs no drawing library, so it can be copied as it is. It is drawn inline and
 * measured against its own view, so it also fits the web build's phone-width column. A step whose target is not on
 * screen is dropped, so nothing points at air. "Seen" is kept on the device, per person. */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, BackHandler, Platform, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import * as auth from '../auth';

/** `onPress`: tapping the element itself ends the tour and does this, so nobody has to wait for the tour to use it. */
export type TourStep = { id: string; target?: string; title: string; body: string; cta?: string; onPress?: () => void };
export type TourTheme = { card: string; edge: string; ink: string; mut: string; quiet: string; accent: string; accentInk: string; dim?: string; headFont?: string; font?: string; fontBold?: string };
/** The card's own words, for an app that speaks more than English. */
export type TourWords = { skip: string; back: string; next: string; done: string; of: (i: number, n: number) => string };
const EN: TourWords = { skip: 'Skip', back: 'Back', next: 'Next', done: 'Done', of: (i, n) => `${i} of ${n}` };
type Rect = { x: number; y: number; width: number; height: number };
type Host = { measureInWindow(cb: (x: number, y: number, width: number, height: number) => void): void };

const targets = new Map<string, Host>();
let replay: (() => void) | null = null;

const refs = new Map<string, (v: unknown) => void>();
/** The ref that marks a native view as an element of the tour. One stable function per id, so it also works in a loop. */
export function tourTarget(id: string) {
  let ref = refs.get(id);
  if (!ref) { ref = (v) => { if (v) targets.set(id, v as Host); else targets.delete(id); }; refs.set(id, ref); }
  return ref;
}
export const useTourTarget = tourTarget;
export function TourTarget({ id, style, children }: { id: string; style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  return <View ref={useTourTarget(id)} collapsable={false} style={style} pointerEvents="box-none">{children}</View>;
}
/** Shows the tour again. The caller first goes back to the screen the tour points at. */
export function replayTour() { replay?.(); }

const measure = (v: Host | null | undefined) => new Promise<Rect | null>((done) => {
  if (!v) { done(null); return; }
  try { v.measureInWindow((x, y, width, height) => done(width > 0 && height > 0 && Number.isFinite(x) && Number.isFinite(y) ? { x, y, width, height } : null)); } catch { done(null); }
});

const SETTLE_MS = 1200; // let the screen mount and finish its entrance
const PAD = 6, GAP = 14, CARD = 220; // room round the element, between it and the card, and the card's usual height
const WIDE = 420; // the card's width in a wide window, where it sits by the element instead of spanning the screen
const B = 3000; // the dim area is one view's border, wide enough to cover any screen

/** `who` is the person (a uid, or "guest"); `ready` is true while the screen the tour points at is on show. */
export function TourOverlay({ app, who, steps: all, theme: t, ready, insets, words = EN, scale = 1 }: { app: string; who: string; steps: TourStep[]; theme: TourTheme; ready: boolean; insets?: { top: number; bottom: number }; words?: TourWords; scale?: number }) {
  const key = `${app}.tour.v1.${who}`;
  const layer = useRef<Host | null>(null);
  const [steps, setSteps] = useState<TourStep[]>([]);
  const [i, setI] = useState(0);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [spot, setSpot] = useState<{ step: string; rect: Rect | null } | null>(null); // measured for this step (null rect: centred)
  const [fade] = useState(() => new Animated.Value(0));
  const step = steps[i] as TourStep | undefined;

  const start = useCallback(() => {
    const shown = all.filter((x) => !x.target || targets.has(x.target));
    if (!shown.some((x) => x.target)) return;
    setSpot(null); setI(0); setSteps(shown);
  }, [all]);
  const finish = useCallback((how: 'done' | 'skipped') => { auth.set(key, how); setSteps([]); }, [key]);

  // Once per person; seeing it as a guest counts too. A storage failure counts as seen: never nag.
  useEffect(() => {
    if (!ready) return undefined;
    let live = true;
    const timer = setTimeout(() => { if (live && [key, `${app}.tour.v1.guest`].every((k) => !auth.get(k))) start(); }, SETTLE_MS);
    return () => { live = false; clearTimeout(timer); };
  }, [ready, app, key, start]);
  useEffect(() => { replay = () => { setTimeout(start, 500); }; return () => { replay = null; }; }, [start]);

  useEffect(() => {
    if (!step || !size.w) return undefined;
    let live = true;
    (async () => {
      const [r, o] = await Promise.all([measure(step.target ? targets.get(step.target) : null), measure(layer.current)]);
      if (!live) return;
      const rect = r && o ? { ...r, x: r.x - o.x, y: r.y - o.y } : null;
      setSpot({ step: step.id, rect: rect && rect.y > -20 && rect.y + rect.height < size.h + 20 ? rect : null });
      const calm = await AccessibilityInfo.isReduceMotionEnabled().catch(() => false);
      if (!live) return;
      fade.setValue(calm ? 1 : 0);
      if (!calm) Animated.timing(fade, { toValue: 1, duration: 220, useNativeDriver: false }).start();
    })();
    return () => { live = false; };
  }, [step, size.w, size.h, fade]);

  useEffect(() => {
    if (!step) return undefined;
    if (Platform.OS === 'web') {
      const esc = (e: { key: string }) => { if (e.key === 'Escape') finish('skipped'); };
      window.addEventListener('keydown', esc);
      return () => window.removeEventListener('keydown', esc);
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { finish('skipped'); return true; });
    return () => sub.remove();
  }, [step, finish]);

  if (!step) return null;
  const dim = t.dim ?? 'rgba(0,0,0,0.74)';
  const at = spot?.step === step.id ? spot : null;
  const r = at?.rect ?? null;
  const last = i === steps.length - 1;
  const lo = (insets?.top ?? 0) + 12, hi = (insets?.bottom ?? 0) + 16;
  // Beside the hole where the card fits: below it, else above it, else at the foot of the screen.
  const pos: ViewStyle = !r ? { top: Math.max(lo, size.h / 2 - CARD / 2) }
    : size.h - (r.y + r.height) - PAD - GAP - hi >= CARD * scale ? { top: r.y + r.height + PAD + GAP }
      : r.y - PAD - GAP - lo >= CARD * scale ? { bottom: size.h - r.y + PAD + GAP } : { bottom: hi };
  const side: ViewStyle | null = size.w < WIDE + 180 ? null : { right: undefined, width: WIDE, left: r ? Math.max(16, Math.min(r.x - PAD, size.w - WIDE - 16)) : (size.w - WIDE) / 2 };
  const radius = r ? Math.min(r.height / 2 + PAD, 24) : 0;
  const bold = t.fontBold ? { fontFamily: t.fontBold } : { fontWeight: '600' as const };
  // Other scripts need taller lines, and Android measures them narrower than it draws them.
  const own = words !== EN;
  const roomy = (label: string) => (own && Platform.OS === 'android' ? { minWidth: Math.ceil(label.length * 15 * scale * 0.62), textAlign: 'center' as const } : null);
  const next = step.cta ?? (last ? words.done : words.next);

  return (
    <View ref={(v) => { layer.current = v as unknown as Host | null; }} style={st.layer} accessibilityViewIsModal
      onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {/* The dim area also takes the touches, so the screen underneath cannot be used mid-tour. */}
      <View style={[StyleSheet.absoluteFill, !r && { backgroundColor: dim }]} />
      {r ? <View pointerEvents="none" style={{ position: 'absolute', left: r.x - PAD - B, top: r.y - PAD - B, width: r.width + (PAD + B) * 2, height: r.height + (PAD + B) * 2, borderWidth: B, borderColor: dim, borderRadius: B + radius }} /> : null}
      {r && step.onPress ? <Pressable accessible={false} onPress={() => { finish('skipped'); step.onPress?.(); }} style={{ position: 'absolute', left: r.x, top: r.y, width: r.width, height: r.height }} /> : null}
      {at ? (
        <Animated.View key={step.id} style={[st.card, { backgroundColor: t.card, borderColor: t.edge, opacity: fade }, pos, side]}>
          <View accessible accessibilityRole="alert" accessibilityLabel={`${step.title}. ${step.body} ${words.of(i + 1, steps.length)}.`}>
            <Text style={{ fontFamily: t.font, fontSize: 12 * scale, color: t.mut, marginBottom: 6 }}>{words.of(i + 1, steps.length)}</Text>
            <Text style={[{ fontSize: 18 * scale, lineHeight: (own ? 26 : 24) * scale, color: t.ink, marginBottom: 6 }, t.headFont ? { fontFamily: t.headFont } : bold]}>{step.title}</Text>
            <Text style={{ fontFamily: t.font, fontSize: 14 * scale, lineHeight: 21 * scale, color: t.mut }}>{step.body}</Text>
          </View>
          <View style={st.row}>
            {last ? <View style={st.skip} /> : (
              <Pressable onPress={() => finish('skipped')} accessibilityRole="button" accessibilityLabel={words.skip} hitSlop={8} style={st.skip}>
                <Text style={{ fontFamily: t.font, fontSize: 15 * scale, color: t.mut }}>{words.skip}</Text>
              </Pressable>
            )}
            {i > 0 ? (
              <Pressable onPress={() => setI(i - 1)} accessibilityRole="button" accessibilityLabel={words.back} style={[st.btn, { backgroundColor: t.quiet }]}>
                <Text style={[{ fontSize: 15 * scale, color: t.ink }, bold, roomy(words.back)]}>{words.back}</Text>
              </Pressable>
            ) : null}
            <Pressable onPress={() => (last ? finish('done') : setI(i + 1))} accessibilityRole="button" accessibilityLabel={next} style={[st.btn, { backgroundColor: t.accent }]}>
              <Text style={[{ fontSize: 15 * scale, color: t.accentInk }, bold, roomy(next)]}>{next}</Text>
            </Pressable>
          </View>
        </Animated.View>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  layer: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 1000, elevation: 1000, overflow: 'hidden' },
  card: { position: 'absolute', left: 16, right: 16, borderRadius: 20, padding: 20, borderWidth: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 16 },
  skip: { flex: 1, minHeight: 44, justifyContent: 'center' },
  btn: { minHeight: 44, paddingHorizontal: 20, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
