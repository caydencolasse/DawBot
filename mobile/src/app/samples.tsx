import { router, useLocalSearchParams } from 'expo-router';
import { Check, Download, Laptop, Search } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Pressable, TextInput, View } from 'react-native';
import { playUrl, useStopOnLeave } from '../audio/player';
import { NeedsServer, NumberChip, PlayButton, Problem, Segments } from '../components/sound';
import { Button, Card, Chip, EmptyState, NavHeader, Row, Screen, T, Toggle } from '../components/ui';
import { errorText, make, searchSamples, useConnection, type Sample } from '../data/api';
import type { ClipSource } from '../data/persist';
import { saveFile, deleteFile } from '../files';
import { useScheme } from '../scheme';
import { newId, useStore } from '../store';
import { colors, fonts } from '../theme';

const SOURCES = [
  { value: 'library', label: 'Free library' },
  { value: 'youtube', label: 'YouTube link' },
] as const;
const WORDS = ['Drum break', 'Vinyl crackle', 'Rhodes', 'Rain', 'Vocal', 'Strings'];
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;
// Many library titles are file names. The credit line keeps the original.
const plainName = (title: string) => title.replace(/\.(wav|mp3|aiff?|flac|ogg|m4a)$/i, '').trim() || title;
// "1:23", "83" or "1:02:03" to seconds.
function seconds(text: string): number | null {
  const parts = text.trim() === '' ? ['0'] : text.trim().split(':');
  if (parts.length > 3 || parts.some((p) => !/^\d{1,4}$/.test(p))) return null;
  return parts.reduce((sum, p) => sum * 60 + Number(p), 0);
}

const field = () => ({ height: 52, paddingHorizontal: 16, borderRadius: 14, backgroundColor: colors.card, fontFamily: fonts.regular, fontSize: 16, color: colors.text }) as const;

export default function Samples() {
  useScheme();
  useStopOnLeave();
  const { projectId, section } = useLocalSearchParams<{ projectId?: string; section?: string }>();
  const { addIdea } = useStore();
  const { state } = useConnection();
  const [source, setSource] = useState<(typeof SOURCES)[number]['value']>('library');
  const [problem, setProblem] = useState<string | null>(null);

  // Saves what the server made, and returns the new idea's id.
  const keep = async (kind: Extract<ClipSource, 'library' | 'youtube'>, input: object) => {
    const { info, audio, type } = await make(kind, input);
    if (!audio || !type) throw new Error('Nothing came back. Try again.');
    const id = newId();
    const file = `${id}.${type}`;
    await saveFile(file, audio);
    if (!addIdea({ id, title: plainName(info.title).slice(0, 60), data: { type: 'clip', source: kind, file, seconds: info.seconds ?? 0, credit: info.credit }, projectId: projectId ?? null, section })) {
      await deleteFile(file);
      throw new Error("DAWbot can't save right now, so this wasn't kept.");
    }
    return id;
  };

  return (
    <Screen scroll>
      <NavHeader title="Find a sample" close />
      {state === 'on' ? (
        <View style={{ paddingHorizontal: 20, paddingBottom: 16 }}>
          <Segments
            options={SOURCES}
            value={source}
            onChange={(s) => {
              setProblem(null);
              setSource(s);
            }}
          />
        </View>
      ) : null}
      {/* Both stay mounted, so switching doesn't lose a search or a download in progress. */}
      <View style={{ display: source === 'library' ? 'flex' : 'none' }}>
        <Library keep={(id) => keep('library', { id })} onProblem={setProblem} />
      </View>
      <View style={{ display: source === 'youtube' ? 'flex' : 'none' }}>
        <YouTube keep={(input) => keep('youtube', input)} onProblem={setProblem} />
      </View>
      <Problem text={problem} />
    </Screen>
  );
}

function Library({ keep, onProblem }: { keep: (id: string) => Promise<string>; onProblem: (p: string | null) => void }) {
  const { has } = useConnection();
  const on = has('library');
  const [words, setWords] = useState('');
  const [found, setFound] = useState<{ words: string; items: Sample[]; more: boolean; page: number } | null>(null);
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [saved, setSaved] = useState<Record<string, string>>({}); // sample id → idea id

  const search = async (text: string, page = 1) => {
    const q = text.trim();
    if (!q || searching || !on) return;
    setSearching(true);
    onProblem(null);
    try {
      const r = await searchSamples(q, page);
      setFound((f) => {
        const before = page > 1 && f ? f.items : [];
        const seen = new Set(before.map((i) => i.id));
        return { words: q, page, more: r.more, items: [...before, ...r.items.filter((i) => !seen.has(i.id))] };
      });
    } catch (e) {
      onProblem(errorText(e));
    } finally {
      setSearching(false);
    }
  };
  const save = async (s: Sample) => {
    if (saving) return;
    setSaving(s.id);
    onProblem(null);
    try {
      const idea = await keep(s.id);
      setSaved((m) => ({ ...m, [s.id]: idea }));
    } catch (e) {
      onProblem(errorText(e));
    } finally {
      setSaving(null);
    }
  };

  return (
    <>
      <View style={{ marginHorizontal: 20, height: 48, paddingHorizontal: 14, borderRadius: 14, backgroundColor: colors.card, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Search size={18} color={colors.text3} strokeWidth={1.75} />
        <TextInput
          accessibilityLabel="Search samples"
          placeholder="Search free samples"
          placeholderTextColor={colors.text3}
          value={words}
          onChangeText={setWords}
          onSubmitEditing={() => void search(words)}
          editable={on}
          returnKeyType="search"
          autoCorrect={false}
          maxLength={80}
          style={{ flex: 1, minWidth: 0, height: 48, fontFamily: fonts.regular, fontSize: 16, color: colors.text }}
        />
        {searching ? <ActivityIndicator color={colors.coral} /> : null}
      </View>
      <NeedsServer feature="library" what="The sample library" />
      {!found && on ? (
        <>
          <View style={{ paddingHorizontal: 20, paddingTop: 12, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {WORDS.map((w) => (
              <Chip
                key={w}
                small
                label={w}
                onPress={() => {
                  setWords(w);
                  void search(w);
                }}
              />
            ))}
          </View>
          <T v="small" style={{ paddingHorizontal: 20, paddingTop: 16 }}>Free to use in your music, from Openverse. Some ask you to credit the maker, and DAWbot saves the credit line for you.</T>
        </>
      ) : null}
      {found && !found.items.length ? <EmptyState icon={Search} title="Nothing found" body={`No free samples for “${found.words}”. Try fewer or simpler words.`} style={{ marginTop: 20 }} /> : null}
      <View style={{ paddingTop: 16, gap: 10 }}>
        {found?.items.map((s) => {
          const preview = s.preview;
          return (
            <Card key={s.id} style={{ marginHorizontal: 20, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <PlayButton id={s.id} play={() => playUrl(s.id, preview ?? '')} disabled={!preview} label={s.title} size={44} onError={onProblem} />
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <T v="bodyStrong" numberOfLines={1}>{plainName(s.title)}</T>
                <T v="muted" numberOfLines={1}>{[s.creator, s.seconds ? clock(s.seconds) : '', s.license].filter(Boolean).join(' · ')}</T>
              </View>
              {saved[s.id] ? (
                <Pressable accessibilityRole="button" accessibilityLabel={`Open ${s.title} in Ideas`} onPress={() => router.push(`/ideas/${saved[s.id]}` as never)} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                  <Check size={22} color={colors.green} strokeWidth={2.25} />
                </Pressable>
              ) : (
                <Pressable accessibilityRole="button" accessibilityLabel={`Save ${s.title}`} disabled={!!saving} onPress={() => void save(s)} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: saving && saving !== s.id ? 0.4 : 1 }}>
                  {saving === s.id ? <ActivityIndicator color={colors.coral} /> : <Download size={20} color={colors.text2} strokeWidth={1.75} />}
                </Pressable>
              )}
            </Card>
          );
        })}
      </View>
      {found?.more ? <Button label="Show more" variant="secondary" compact disabled={searching} onPress={() => void search(found.words, found.page + 1)} style={{ marginHorizontal: 20, marginTop: 14 }} /> : null}
    </>
  );
}

function YouTube({ keep, onProblem }: { keep: (input: object) => Promise<string>; onProblem: (p: string | null) => void }) {
  const [link, setLink] = useState('');
  const [start, setStart] = useState('0:00');
  const [length, setLength] = useState(30);
  const [rights, setRights] = useState(false);
  const [busy, setBusy] = useState(false);
  const from = seconds(start);
  const { has } = useConnection();
  if (!has('youtube'))
    return (
      <View style={{ gap: 12 }}>
        <EmptyState icon={Laptop} title="Link your computer first" body="Your own computer fetches the audio with DAWbot Sync. Then it lands here and in your project folder." />
        <Button label="Link a computer" onPress={() => router.push('/computer' as never)} style={{ marginHorizontal: 20 }} />
      </View>
    );

  const go = async () => {
    if (from === null) return onProblem('Write the start as minutes and seconds, like 1:20.');
    setBusy(true);
    onProblem(null);
    try {
      router.push(`/ideas/${await keep({ link: link.trim(), start: from, seconds: length, rights })}` as never);
      setLink('');
    } catch (e) {
      onProblem(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ paddingHorizontal: 20, gap: 16 }}>
      <TextInput accessibilityLabel="YouTube link" placeholder="Paste a YouTube link" placeholderTextColor={colors.text3} value={link} onChangeText={setLink} autoCapitalize="none" autoCorrect={false} keyboardType="url" maxLength={500} style={field()} />
      <Row>
        <View style={{ flex: 1, gap: 8 }}>
          <T v="small">Start at</T>
          <TextInput accessibilityLabel="Start at" placeholder="0:00" placeholderTextColor={colors.text3} value={start} onChangeText={setStart} keyboardType="numbers-and-punctuation" maxLength={8} style={field()} />
        </View>
        <View style={{ flex: 1, gap: 8 }}>
          <T v="small">Length</T>
          <Row style={{ height: 52 }}>
            <NumberChip title="Length in seconds" value={length} onChange={setLength} min={1} max={120} step={5} show={(v) => `${v} seconds`} on />
          </Row>
        </View>
      </Row>
      <Card style={{ padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <T v="bodyStrong">I have the right to use this audio</T>
          <T v="small">It&apos;s mine, licensed to me or free to use. Releasing music with someone else&apos;s recording needs their permission.</T>
        </View>
        <Toggle value={rights} onChange={setRights} label="I have the right to use this audio" />
      </Card>
      <Button label={busy ? 'Getting the audio…' : 'Get the audio'} icon={busy ? undefined : Download} disabled={busy || !rights || !link.trim()} onPress={() => void go()} />
    </View>
  );
}
