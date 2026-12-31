import { router, useLocalSearchParams } from 'expo-router';
import { BookOpen, ChevronDown, ChevronUp, MessageCircle, Volume2 } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { dawName } from '../../assets';
import { playBytes, stop, tapNotes, useNowPlaying, useProgress, useStopOnLeave } from '../../audio/player';
import { OptionButton, ResultPanel } from '../../components/lesson';
import { PianoRoll, Problem, SongButton } from '../../components/sound';
import { Button, Chip, EmptyState, LessonHeader, NavHeader, Piano, Row, Screen, T } from '../../components/ui';
import { errorText, make, useConnection } from '../../data/api';
import { askCoach } from '../../data/coach';
import { chordPitches, lessonById, xpFor, type Exercise } from '../../data/lessons';
import { pitchOf } from '../../music/theory';
import type { Song } from '../../music/song';
import { useScheme } from '../../scheme';
import { useStore } from '../../store';
import { colors, fonts } from '../../theme';

type Answer = number | string[] | number[] | null;
// Time counts toward the daily goal, but not while the phone sits untouched on one exercise.
const MOST_PER_EXERCISE = 2 * 60_000;

export default function LessonPlayer() {
  useScheme();
  useStopOnLeave();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { streak, completed, completeLesson } = useStore();
  const lesson = lessonById(id);
  // Exercises still to do. A wrong answer sends the exercise to the back, so the lesson ends with everything right.
  const [queue, setQueue] = useState(() => lesson?.exercises.map((_, i) => i) ?? []);
  const [round, setRound] = useState(0);
  const missed = useRef(new Set<number>());
  const spent = useRef(0);
  const since = useRef(0);
  useEffect(() => {
    since.current = Date.now();
  }, [round]);

  if (!lesson)
    return (
      <Screen>
        <NavHeader />
        <EmptyState icon={BookOpen} title="Lesson not found" body="Pick another one from Learn." style={{ marginTop: 24 }} />
      </Screen>
    );

  const total = lesson.exercises.length;
  const next = (right: boolean) => {
    stop();
    spent.current += Math.min(MOST_PER_EXERCISE, Date.now() - since.current);
    const [now, ...rest] = queue;
    if (!right) missed.current.add(now);
    const left = right ? rest : [...rest, now];
    if (left.length) {
      setQueue(left);
      setRound((r) => r + 1);
      return;
    }
    const minutes = Math.max(1, Math.round(spent.current / 60_000));
    const xp = xpFor(lesson, completed.includes(lesson.id));
    completeLesson(lesson.id, xp, minutes);
    const asked = lesson.exercises.filter((x) => x.type !== 'teach').length;
    router.replace(`/lesson/complete?id=${lesson.id}&xp=${xp}&minutes=${minutes}&right=${asked - missed.current.size}&of=${asked}` as never);
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <LessonHeader value={(total - queue.length) / total} streak={streak} />
      <ExerciseView key={round} exercise={lesson.exercises[queue[0]]} onNext={next} />
    </SafeAreaView>
  );
}

const EYEBROW = { teach: 'Learn', choose: 'Pick one', listen: 'Train your ears', keys: 'On the keys', order: 'In your DAW' };

function ExerciseView({ exercise: x, onNext }: { exercise: Exercise; onNext: (right: boolean) => void }) {
  const [answer, setAnswer] = useState<Answer>(x.type === 'order' ? x.start : x.type === 'keys' ? [] : null);
  const [checked, setChecked] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const ready = x.type === 'keys' ? (answer as string[]).length === x.notes.length : answer !== null;
  const correct =
    x.type === 'teach' ||
    (x.type === 'keys'
      ? x.notes.every((n) => (answer as string[]).includes(n))
      : x.type === 'order'
        ? (answer as number[]).every((v, i) => v === i)
        : answer === x.answer);
  const sound = (pitches: number[]) => void tapNotes(pitches).catch((e) => setProblem(errorText(e)));

  const check = () => {
    setChecked(true);
    if (x.type === 'keys') sound(chordPitches(x.notes));
  };

  return (
    <>
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        <View style={{ paddingHorizontal: 20, paddingTop: 20, gap: 8 }}>
          <T v="eyebrow">{EYEBROW[x.type]}</T>
          <T v="heading" accessibilityRole="header">{x.type === 'teach' ? x.title : x.prompt}</T>
          {x.type === 'teach' ? <T style={{ fontSize: 17, lineHeight: 26 }}>{x.body}</T> : x.hint ? <T v="sub">{x.hint}</T> : null}
        </View>
        <Speak text={x.type === 'teach' ? `${x.title}. ${x.body}` : [x.prompt, x.hint].filter(Boolean).join('. ')} onError={setProblem} />

        {x.type === 'teach' ? (
          <View style={{ paddingHorizontal: 20, paddingTop: 20, gap: 16 }}>
            {x.keys ? (
              <>
                <Piano highlight={x.keys} height={150} onKeyPress={(k) => sound([pitchOf(k)])} />
                <Button label="Hear them together" icon={Volume2} variant="secondary" onPress={() => sound(chordPitches(x.keys!))} />
              </>
            ) : null}
            {x.song ? <Loop id="example" name="Example" song={x.song} onError={setProblem} /> : null}
          </View>
        ) : null}

        {x.type === 'choose' ? (
          <>
            {x.options.some((o) => o.keys) ? (
              <View style={{ paddingHorizontal: 20, paddingTop: 20 }}>
                <Piano highlight={typeof answer === 'number' ? (x.options[answer].keys ?? []) : []} onKeyPress={(k) => sound([pitchOf(k)])} />
              </View>
            ) : null}
            <View accessibilityRole="radiogroup" style={{ paddingHorizontal: 20, paddingTop: 20, gap: 10 }}>
              {x.options.map((o, i) => (
                <OptionButton
                  key={o.label}
                  label={o.label}
                  selected={answer === i}
                  state={checked && answer === i ? (correct ? 'correct' : 'wrong') : undefined}
                  onPress={() => {
                    if (!checked) setAnswer(i);
                    if (o.keys) sound(chordPitches(o.keys));
                  }}
                />
              ))}
            </View>
          </>
        ) : null}

        {x.type === 'keys' ? (
          <View style={{ paddingHorizontal: 20, paddingTop: 24, gap: 14 }}>
            <Piano
              height={180}
              highlight={checked && !correct ? x.notes : (answer as string[])}
              onKeyPress={(k) => {
                sound([pitchOf(k)]);
                if (checked) return;
                const picked = answer as string[];
                setAnswer(picked.includes(k) ? picked.filter((p) => p !== k) : [...picked, k].slice(-x.notes.length));
              }}
            />
            <Row style={{ justifyContent: 'space-between', minHeight: 40 }}>
              <T v="small">{(answer as string[]).length} of {x.notes.length} {x.notes.length === 1 ? 'key' : 'keys'}</T>
              {(answer as string[]).length > 1 ? <Chip small icon={Volume2} label="Hear it" onPress={() => sound((answer as string[]).map(pitchOf).sort((a, b) => a - b))} /> : null}
            </Row>
          </View>
        ) : null}

        {x.type === 'listen' ? (
          <View accessibilityRole="radiogroup" style={{ paddingHorizontal: 20, paddingTop: 24, gap: 12 }}>
            {x.loops.map((song, i) => (
              <Loop key={i} id={`loop-${i}`} name={`Loop ${'AB'[i]}`} song={song} onError={setProblem} selected={answer === i} state={checked && answer === i ? (correct ? 'correct' : 'wrong') : undefined} onSelect={() => !checked && setAnswer(i)} />
            ))}
          </View>
        ) : null}

        {x.type === 'order' ? <Order steps={x.steps} order={answer as number[]} checked={checked} onChange={setAnswer} /> : null}
        <Problem text={problem} />
      </ScrollView>

      {checked && x.type !== 'teach' ? (
        <ResultPanel correct={correct} title={correct ? 'That is right' : 'Not quite'} body={x.why} onContinue={() => onNext(correct)}>
          <Why question={x.prompt} explanation={x.why} />
        </ResultPanel>
      ) : (
        <SafeAreaView edges={['bottom']} style={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: 12 }}>
          {x.type === 'teach' ? <Button label="Continue" onPress={() => onNext(true)} /> : <Button label="Check" disabled={!ready} onPress={check} />}
        </SafeAreaView>
      )}
    </>
  );
}

// A loop with its real notes drawn. When it is an answer, tapping the card picks it.
function Loop({ id, name, song, selected, state, onSelect, onError }: { id: string; name: string; song: Song; selected?: boolean; state?: 'correct' | 'wrong'; onSelect?: () => void; onError: (p: string | null) => void }) {
  const at = useProgress(id);
  const seconds = Math.round((song.beats * 60) / song.bpm);
  const border = state === 'correct' ? colors.green : state === 'wrong' ? colors.red : selected ? colors.coral : colors.raised;
  return (
    <View style={{ borderRadius: 16, borderWidth: 2, borderColor: border, backgroundColor: selected ? colors.coralBg : 'transparent', padding: 14, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
      <SongButton id={id} song={song} label={name} size={52} onError={onError} />
      <Pressable accessibilityRole={onSelect ? 'radio' : undefined} accessibilityState={onSelect ? { checked: !!selected } : undefined} accessibilityLabel={onSelect ? `Choose ${name.toLowerCase()}` : name} disabled={!onSelect} onPress={onSelect} style={{ flex: 1, gap: 8, minHeight: 52, justifyContent: 'center' }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Text style={{ fontFamily: fonts.semibold, fontSize: 16, color: colors.text }}>{name}</Text>
          <T v="muted">0:{String(seconds).padStart(2, '0')} · {song.bpm} BPM</T>
        </Row>
        {/* An answer's notes would give it away, so only an example draws them. */}
        {onSelect ? (
          <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.raised, overflow: 'hidden' }}>
            <View style={{ width: `${Math.round((at ?? 0) * 100)}%`, height: 6, backgroundColor: colors.coral }} />
          </View>
        ) : (
          <PianoRoll notes={song.tracks.flatMap((t) => (t.name === 'Drums' && song.tracks.length > 1 ? [] : t.notes))} beats={song.beats} at={at} height={90} />
        )}
      </Pressable>
    </View>
  );
}

function Order({ steps, order, checked, onChange }: { steps: string[]; order: number[]; checked: boolean; onChange: (o: number[]) => void }) {
  const move = (from: number, to: number) => {
    const next = [...order];
    [next[from], next[to]] = [next[to], next[from]];
    onChange(next);
  };
  const arrow = (pos: number, to: number, label: string) => {
    const off = checked || to < 0 || to >= order.length;
    const Icon = to < pos ? ChevronUp : ChevronDown;
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${steps[order[pos]]}`} accessibilityState={{ disabled: off }} disabled={off} onPress={() => move(pos, to)} style={{ width: 44, height: 48, alignItems: 'center', justifyContent: 'center', opacity: off ? 0.3 : 1 }}>
        <Icon size={20} color={colors.text2} strokeWidth={1.75} />
      </Pressable>
    );
  };
  return (
    <View style={{ paddingHorizontal: 20, paddingTop: 24, gap: 10 }}>
      {order.map((step, pos) => (
        <View key={step} style={{ minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 16, borderRadius: 14, backgroundColor: colors.card, borderWidth: 1, borderColor: checked ? (step === pos ? colors.green : colors.red) : colors.line }}>
          <Text style={{ fontFamily: fonts.semibold, fontSize: 14, color: colors.text3, width: 16 }}>{pos + 1}</Text>
          <Text style={{ flex: 1, fontFamily: fonts.regular, fontSize: 15, color: colors.text, paddingVertical: 10 }}>{steps[step]}</Text>
          <Row gap={0}>
            {arrow(pos, pos - 1, 'Move up')}
            {arrow(pos, pos + 1, 'Move down')}
          </Row>
        </View>
      ))}
    </View>
  );
}

// Read aloud by an AI voice, when the server has one. Each text is fetched once while the app is open.
const voices = new Map<string, Uint8Array>();
function Speak({ text, onError }: { text: string; onError: (p: string | null) => void }) {
  const { has } = useConnection();
  const playing = useNowPlaying();
  const [busy, setBusy] = useState(false);
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);
  if (!has('speech')) return null;
  const on = playing?.id === 'voice';
  const speak = async () => {
    if (on) return stop('voice');
    setBusy(true);
    onError(null);
    try {
      let audio = voices.get(text);
      if (!audio) {
        audio = (await make('speech', { text })).audio ?? undefined;
        if (!audio) throw new Error('No voice came back. Try again.');
        voices.set(text, audio);
      }
      if (open.current) await playBytes('voice', audio, 'mp3');
    } catch (e) {
      if (open.current) onError(errorText(e));
    } finally {
      if (open.current) setBusy(false);
    }
  };
  return (
    <Row style={{ paddingHorizontal: 20, paddingTop: 12 }}>
      <Chip small icon={Volume2} label={busy ? 'Getting the voice…' : on ? 'Stop reading' : 'Read it to me'} onPress={busy ? undefined : () => void speak()} />
    </Row>
  );
}

// Asks the coach right here, so the lesson keeps its place.
function Why({ question, explanation }: { question: string; explanation: string }) {
  const { has } = useConnection();
  const { daw } = useStore();
  const [state, setState] = useState<{ busy?: boolean; text?: string }>({});
  const prompt = useMemo(() => `I am in a lesson that asked: "${question}" The explanation was: "${explanation}" Explain why in a different, simpler way, with one example I can try.`, [question, explanation]);
  if (!has('coach')) return null;
  if (state.busy) return <ActivityIndicator color={colors.coral} />;
  if (state.text) return <T style={{ lineHeight: 23 }}>{state.text}</T>;
  return (
    <Row>
      <Chip
        small
        icon={MessageCircle}
        label="Ask DAWbot why"
        onPress={() => {
          setState({ busy: true });
          askCoach(prompt, dawName(daw), [])
            .then((r) => setState({ text: [r.answer, ...r.steps.map((s, i) => `${i + 1}. ${s}`)].join('\n') }))
            .catch((e) => setState({ text: errorText(e) }));
        }}
      />
    </Row>
  );
}
