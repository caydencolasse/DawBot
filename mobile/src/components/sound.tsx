// Controls shared by the screens that make, play and share sound.
import { Check, Minus, Play, Plus, Square, type LucideIcon } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { playSong, stop, useNowPlaying } from '../audio/player';
import { errorText, useConnection, type Feature } from '../data/api';
import type { Mode, Note } from '../data/persist';
import { readFile } from '../files';
import type { Song } from '../music/song';
import { wavPeaks } from '../music/synth';
import { ROOTS, keyName } from '../music/theory';
import { colors, fonts } from '../theme';
import { Button, Chip, Row, T } from './ui';

export function PlayButton({ id, play, label, size = 52, round, disabled, onError }: { id: string; play: () => Promise<void>; label: string; size?: number; round?: boolean; disabled?: boolean; onError?: (message: string) => void }) {
  const now = useNowPlaying();
  const mine = now?.id === id ? now.state : null;
  const fg = round ? colors.onCoral : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={mine ? `Stop ${label}` : `Play ${label}`}
      accessibilityState={{ disabled, busy: mine === 'loading' }}
      disabled={disabled}
      hitSlop={4}
      onPress={() => (mine ? stop(id) : void play().catch((e) => onError?.(errorText(e))))}
      style={({ pressed }) => ({ width: size, height: size, borderRadius: round ? size / 2 : 14, backgroundColor: round ? colors.coral : colors.raised, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.4 : pressed ? 0.8 : 1 })}
    >
      {mine === 'loading' ? <ActivityIndicator color={fg} /> : mine ? <Square size={size * 0.34} color={fg} fill={fg} /> : <Play size={size * 0.38} color={fg} fill={fg} />}
    </Pressable>
  );
}

// Plays a song that is being edited: changes are heard without stopping.
export function SongButton({ id, song, label, ...rest }: { id: string; song: Song | null; label: string; size?: number; round?: boolean; onError?: (message: string) => void }) {
  const playing = useNowPlaying()?.id === id;
  const heard = useRef(song);
  const { onError } = rest;
  useEffect(() => {
    if (heard.current === song) return;
    if (!playing) {
      heard.current = song;
      return;
    }
    const t = setTimeout(() => {
      heard.current = song;
      if (song) void playSong(id, song).catch((e) => onError?.(errorText(e)));
      else stop(id);
    }, 150);
    return () => clearTimeout(t);
  }, [id, song, playing, onError]);
  return <PlayButton id={id} play={async () => {
    if (song) await playSong(id, song);
  }} label={label} disabled={!song} {...rest} />;
}

export function Problem({ text, style }: { text: string | null; style?: StyleProp<ViewStyle> }) {
  if (!text) return null;
  return (
    <View accessibilityRole="alert" style={[{ marginHorizontal: 20, marginTop: 16, padding: 14, borderRadius: 14, backgroundColor: colors.redBg }, style]}>
      <T v="small" style={{ color: colors.redMuted }}>{text}</T>
    </View>
  );
}

// Says why something that needs the server isn't available, or nothing when it is.
export function NeedsServer({ feature, what, style }: { feature: Feature; what: string; style?: StyleProp<ViewStyle> }) {
  const { state, has } = useConnection();
  if (has(feature) || state === 'checking') return null;
  const why =
    state === 'none' ? `${what} needs the DAWbot server, and this build isn't connected to one yet.` : state === 'offline' ? `${what} needs the internet. Can't reach DAWbot right now.` : `${what} isn't switched on yet.`;
  return (
    <View style={[{ marginHorizontal: 20, marginTop: 16, padding: 14, borderRadius: 14, backgroundColor: colors.card }, style]}>
      <T v="small">{why}</T>
    </View>
  );
}

export function PianoRoll({ notes, beats, at, height = 176 }: { notes: Note[]; beats: number; at?: number | null; height?: number }) {
  const { low, rows } = useMemo(() => {
    const pitches = notes.map((n) => n.pitch);
    const lo = Math.min(...pitches, 127);
    const hi = Math.max(...pitches, 0);
    const pad = Math.max(1, Math.ceil((10 - (hi - lo)) / 2)); // at least ten rows, so a short tune isn't drawn huge
    return notes.length ? { low: lo - pad, rows: hi - lo + 1 + pad * 2 } : { low: 60, rows: 12 };
  }, [notes]);
  const row = height / rows;
  return (
    <View accessible accessibilityLabel={`${notes.length} notes over ${Math.round(beats / 4)} bars`} style={{ height, borderRadius: 12, backgroundColor: colors.sheet, overflow: 'hidden' }}>
      {Array.from({ length: rows }, (_, r) => ([1, 3, 6, 8, 10].includes((low + rows - 1 - r) % 12) ? <View key={r} style={{ position: 'absolute', left: 0, right: 0, top: r * row, height: row, backgroundColor: colors.card }} /> : null))}
      {Array.from({ length: Math.max(0, Math.ceil(beats / 4) - 1) }, (_, b) => (
        <View key={b} style={{ position: 'absolute', top: 0, bottom: 0, left: `${(((b + 1) * 4) / beats) * 100}%`, width: 1, backgroundColor: colors.lineStrong }} />
      ))}
      {notes.map((n, i) => (
        <View key={i} style={{ position: 'absolute', left: `${(n.start / beats) * 100}%`, width: `${Math.max(0.6, (n.length / beats) * 100 - 0.3)}%`, top: (low + rows - 1 - n.pitch) * row + 1, height: Math.max(2, row - 2), borderRadius: Math.min(3, row / 3), backgroundColor: colors.coral }} />
      ))}
      {at != null ? <View style={{ position: 'absolute', top: 0, bottom: 0, left: `${at * 100}%`, width: 2, backgroundColor: colors.text }} /> : null}
    </View>
  );
}

// A sound's real shape. WAV files are measured; other formats show a plain progress line.
export function SoundShape({ file, at, height = 56, bars = 48 }: { file: string; at?: number | null; height?: number; bars?: number }) {
  const [peaks, setPeaks] = useState<number[] | null>(null);
  useEffect(() => {
    let live = true;
    if (file.endsWith('.wav'))
      readFile(file)
        .then((b) => live && b && setPeaks(wavPeaks(b, bars)))
        .catch(() => {});
    return () => {
      live = false;
    };
  }, [file, bars]);
  return <Bars levels={peaks} at={at} height={height} />;
}

export function Bars({ levels, at, height = 56 }: { levels: number[] | null; at?: number | null; height?: number }) {
  if (!levels)
    return (
      <View style={{ height, justifyContent: 'center' }}>
        <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.raised, overflow: 'hidden' }}>
          <View style={{ width: `${(at ?? 0) * 100}%`, height: 6, backgroundColor: colors.coral }} />
        </View>
      </View>
    );
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ height, flexDirection: 'row', alignItems: 'center', gap: 2 }}>
      {levels.map((l, i) => (
        <View key={i} style={{ flex: 1, height: Math.max(3, l * height), borderRadius: 2, backgroundColor: at == null || i / levels.length <= at ? colors.coral : colors.off }} />
      ))}
    </View>
  );
}

// ---- sheets

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.dim }} />
        <View accessibilityViewIsModal style={{ maxHeight: '80%', backgroundColor: colors.sheet, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 20, paddingBottom: Math.max(insets.bottom, 16) + 8 }}>
          <T v="section" style={{ paddingHorizontal: 20, paddingBottom: 12, fontSize: 20 }}>{title}</T>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 8 }}>{children}</ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function PickRow({ label, sub, on, icon: Icon, onPress }: { label: string; sub?: string; on?: boolean; icon?: LucideIcon; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: !!on }} accessibilityLabel={label} onPress={onPress} style={({ pressed }) => ({ minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, opacity: pressed ? 0.6 : 1 })}>
      {Icon ? <Icon size={20} color={colors.text2} strokeWidth={1.75} /> : null}
      <View style={{ flex: 1 }}>
        <T style={{ fontSize: 16 }}>{label}</T>
        {sub ? <T v="muted">{sub}</T> : null}
      </View>
      {on ? <Check size={20} color={colors.coral} strokeWidth={2.25} /> : null}
    </Pressable>
  );
}

export function PickSheet<V>({ open, onClose, title, options, value, onPick }: { open: boolean; onClose: () => void; title: string; options: readonly { value: V; label: string; sub?: string }[]; value: V; onPick: (v: V) => void }) {
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      {options.map((o) => (
        <PickRow
          key={o.label}
          label={o.label}
          sub={o.sub}
          on={o.value === value}
          onPress={() => {
            onPick(o.value);
            onClose();
          }}
        />
      ))}
    </Sheet>
  );
}

export function KeyPicker({ root, mode, onPick }: { root: number; mode: Mode; onPick: (root: number, mode: Mode) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Chip label={keyName(root, mode)} on onPress={() => setOpen(true)} />
      <KeySheet open={open} onClose={() => setOpen(false)} root={root} mode={mode} onPick={onPick} />
    </>
  );
}

export function KeySheet({ open, onClose, root, mode, onPick }: { open: boolean; onClose: () => void; root: number; mode: Mode; onPick: (root: number, mode: Mode) => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Key">
      <Row gap={8} style={{ paddingBottom: 16 }}>
        <Chip label="Minor" on={mode === 'minor'} onPress={() => onPick(root, 'minor')} />
        <Chip label="Major" on={mode === 'major'} onPress={() => onPick(root, 'major')} />
      </Row>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {ROOTS[mode].map((name, i) => (
          <Pressable key={name} accessibilityRole="radio" accessibilityState={{ checked: i === root }} accessibilityLabel={keyName(i, mode)} onPress={() => onPick(i, mode)} style={{ width: '22.8%', height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: i === root ? colors.coral : colors.raised }}>
            <Text style={{ fontFamily: fonts.semibold, fontSize: 17, color: i === root ? colors.onCoral : colors.text }}>{name}</Text>
          </Pressable>
        ))}
      </View>
      <Button label="Done" onPress={onClose} style={{ marginTop: 20 }} />
    </Sheet>
  );
}

// A number set with - and +, by typing, or (for tempo) by tapping along.
export function NumberChip({ title, value, onChange, min, max, step = 1, show, tap, on }: { title: string; value: number; onChange: (v: number) => void; min: number; max: number; step?: number; show: (v: number) => string; tap?: boolean; on?: boolean }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const taps = useRef<number[]>([]);
  const set = (v: number) => onChange(Math.max(min, Math.min(max, Math.round(v))));
  const commit = () => {
    const n = parseInt(draft ?? '', 10);
    if (Number.isFinite(n)) set(n);
    setDraft(null);
  };
  const tapped = () => {
    const now = Date.now();
    const recent = taps.current.filter((t) => now - t < 8000);
    if (recent.length && now - recent[recent.length - 1] > 2000) recent.length = 0;
    recent.push(now);
    taps.current = recent.slice(-8);
    const n = taps.current.length;
    if (n >= 3) set((60_000 * (n - 1)) / (now - taps.current[0]));
  };
  const close = () => {
    if (draft !== null) commit();
    setOpen(false);
  };
  const nudge = (Icon: LucideIcon, by: number, label: string) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => set(value + by)} style={({ pressed }) => ({ width: 56, height: 56, borderRadius: 16, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
      <Icon size={22} color={colors.text} />
    </Pressable>
  );
  return (
    <>
      <Chip label={show(value)} on={on} onPress={() => setOpen(true)} />
      <Sheet open={open} onClose={close} title={title}>
        <Row style={{ justifyContent: 'space-between' }}>
          {nudge(Minus, -step, `Lower ${title.toLowerCase()}`)}
          <TextInput
            accessibilityLabel={title}
            value={draft ?? String(value)}
            onChangeText={(t) => setDraft(t.replace(/\D/g, ''))}
            onBlur={() => draft !== null && commit()}
            onSubmitEditing={commit}
            keyboardType="number-pad"
            returnKeyType="done"
            selectTextOnFocus
            maxLength={3}
            style={{ flex: 1, minWidth: 0, height: 64, textAlign: 'center', fontFamily: fonts.semibold, fontSize: 40, color: colors.text }}
          />
          {nudge(Plus, step, `Raise ${title.toLowerCase()}`)}
        </Row>
        {tap ? <Button label="Tap along to set it" variant="secondary" onPress={tapped} style={{ marginTop: 20, height: 72 }} /> : null}
        <Button label="Done" onPress={close} style={{ marginTop: 12 }} />
      </Sheet>
    </>
  );
}

export function Segments<V extends string | number>({ options, value, onChange }: { options: readonly { value: V; label: string }[]; value: V; onChange: (v: V) => void }) {
  return (
    <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', gap: 4, padding: 4, borderRadius: 12, backgroundColor: colors.card }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => onChange(o.value)} style={{ flex: 1, height: 38, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? colors.raised : 'transparent' }}>
            <Text style={{ fontFamily: fonts.medium, fontSize: 14, color: on ? colors.text : colors.text2 }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
