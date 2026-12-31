// Unit 1. Every sound a lesson plays is written here as notes and rendered by the app's own instruments,
// so lessons work offline. scripts/check-lessons.mjs checks the answers against the music theory code.
import { beatNotes, chordSong, type Song, type Track } from '../music/song.ts';
import { keyChords, pitchOf } from '../music/theory.ts';
import type { DrumRow, Note } from './persist';

type Base = { prompt: string; hint?: string; why: string };
export type Exercise =
  | { type: 'teach'; title: string; body: string; keys?: string[]; song?: Song }
  // Pick an answer. `keys` lights up the option's notes on the piano and plays them as a chord.
  | (Base & { type: 'choose'; options: { label: string; keys?: string[] }[]; answer: number })
  | (Base & { type: 'listen'; loops: [Song, Song]; answer: 0 | 1 })
  | (Base & { type: 'keys'; notes: string[] })
  // `steps` is the right order; `start` is how they are shuffled at first.
  | (Base & { type: 'order'; steps: string[]; start: number[] });

export type Lesson = {
  id: string;
  title: string;
  review?: boolean;
  minutes: number; // about how long it takes; the time that counts is measured
  xp: number;
  outcomes: string[];
  done: string; // shown when it's finished
  exercises: Exercise[];
};

// ---- the loops

const E = 4;
const empty = (): Record<DrumRow, number[]> => ({ kick: [], snare: [], clap: [], hat: [], open: [], perc: [] });
const drums = (pattern: Partial<Record<DrumRow, number[]>>, bars: number, swing = 0): Track => ({
  name: 'Drums',
  sound: 'club',
  notes: Array.from({ length: bars }, (_, b) => beatNotes({ ...empty(), ...pattern }, swing, b * 4)).flat(),
});
const chords = (slots: number[], bpm = 100, mode: 'major' | 'minor' = 'minor', sound: 'piano' | 'pad' = 'piano'): Song => chordSong({ type: 'chords', root: E, mode, bpm, sound, slots });
// One bass note list per bar, as [pitch, start, length].
const bass = (bars: [number, number, number][][]): Track => ({
  name: 'Bass',
  sound: 'bass',
  notes: bars.flatMap((bar, b): Note[] => bar.map(([pitch, start, length]) => ({ pitch, start: b * 4 + start, length, velocity: 100 }))),
});
const mix = (song: Song, ...more: Track[]): Song => ({ ...song, tracks: [...song.tracks, ...more] });
// The chords without their own low root (the first of each four notes), to leave the bottom to a bass.
const upper = (song: Song): Song => ({ ...song, tracks: song.tracks.map((t) => ({ ...t, notes: t.notes.filter((_, i) => i % 4 !== 0) })) });
const ducked = (song: Song): Song => ({ ...song, tracks: song.tracks.map((t) => ({ ...t, duck: true })) });
const only = (bpm: number, bars: number, ...tracks: Track[]): Song => ({ bpm, beats: bars * 4, tracks });

const FLOOR = [0, 4, 8, 12];
const BACKBEAT = [4, 12];
const EIGHTHS = [0, 2, 4, 6, 8, 10, 12, 14];
const HOUSE = { kick: FLOOR, clap: BACKBEAT, hat: [2, 6, 10, 14] };
const BOOM_BAP = { kick: [0, 7, 10], snare: BACKBEAT, hat: EIGHTHS };

// Em, C, Am, D in E minor, and the roots a bass player would use.
const LOOP = [0, 5, 3, 6];
const ROOTS = [40, 36, 33, 38];
const long = (pitches: number[]) => bass(pitches.map((p) => [[p, 0, 3.8]]));
const pulse = (pitches: number[], at: number[]) => bass(pitches.map((p) => at.map((s) => [p, s, 0.45])));

// ---- the lessons

export const UNIT = { number: 1, title: 'Your first chords' };

export const LESSONS: Lesson[] = [
  {
    id: 'chords-e-minor',
    title: 'Chords in E minor',
    minutes: 5,
    xp: 15,
    outcomes: ['Find E minor on the keys', 'Build the i, iv, VI and VII chords', 'Hear why minor sounds moody'],
    done: 'You can build the main chords in E minor',
    exercises: [
      { type: 'teach', title: 'A chord is three notes at once', body: 'Start on E. Skip a white key and play G. Skip another and play B. Played together, those three notes are the E minor chord.', keys: ['E', 'G', 'B'] },
      { type: 'keys', prompt: 'Build an E minor chord', hint: 'Tap the three keys', notes: ['E', 'G', 'B'], why: 'E is the root, G is the minor third and B is the fifth.' },
      {
        type: 'listen',
        prompt: 'Which loop is minor?',
        hint: 'One sounds bright, the other sounds moody',
        loops: [chords([0, 3], 90, 'major'), chords([0, 3], 90, 'minor')],
        answer: 1,
        why: 'Loop B is minor. Its middle note, the third, sits one key lower than in the major chord. That small drop makes it moody.',
      },
      {
        type: 'choose',
        prompt: 'Which notes make an A minor chord?',
        hint: 'Start on A and skip a white key each time',
        options: [
          { label: 'A · C♯ · E', keys: ['A', 'C♯', 'E'] },
          { label: 'A · C · E', keys: ['A', 'C', 'E'] },
          { label: 'A · D · E', keys: ['A', 'D', 'E'] },
        ],
        answer: 1,
        why: 'A, C and E make A minor. It is the iv chord, because A is the fourth note of E minor. With C♯ it would be A major.',
      },
      { type: 'keys', prompt: 'Now build a C major chord', hint: 'The same pattern, starting on C', notes: ['C', 'E', 'G'], why: 'C, E and G make C major, the VI chord. It shares E and G with E minor, so moving between them sounds smooth.' },
      {
        type: 'choose',
        prompt: 'E minor has one sharp, F♯. Which D chord fits the key?',
        options: [
          { label: 'D · F · A', keys: ['D', 'F', 'A'] },
          { label: 'D · G · A', keys: ['D', 'G', 'A'] },
          { label: 'D · F♯ · A', keys: ['D', 'F♯', 'A'] },
        ],
        answer: 2,
        why: 'D, F♯ and A make D major, the VII chord. Every note comes from the E minor scale. F natural is not in it.',
      },
      {
        type: 'listen',
        prompt: 'Which loop comes home to E minor at the end?',
        hint: 'Listen to the last chord. Does it feel finished, or does it want to keep going?',
        loops: [chords([0, 5, 6, 0]), chords([0, 5, 3, 6])],
        answer: 0,
        why: 'Loop A ends on E minor, the home chord, so it feels finished. Loop B ends on D, which pulls you back to the start.',
      },
      {
        type: 'order',
        prompt: 'Put the steps in order to write this loop in your DAW',
        steps: ['Load a piano or synth on a new track', 'Make an empty MIDI clip on that track', 'Draw E, G and B at the start of the clip', 'Loop the clip and press play'],
        start: [2, 0, 3, 1],
        why: 'A MIDI clip needs an instrument to play it, and notes need a clip to live in. Once the notes are there, you can loop them.',
      },
    ],
  },
  {
    id: 'bass',
    title: 'Bass that follows chords',
    minutes: 5,
    xp: 15,
    outcomes: ['Find the root of any chord', 'Hear when a bassline fits', 'Give the bass its own space'],
    done: 'You can write a bassline that fits your chords',
    exercises: [
      { type: 'teach', title: 'The bass plays the root', body: 'The root is the note a chord is named after. If the bass plays the root of each chord, it will always fit. Here is a loop with the bass doing just that.', song: mix(upper(chords(LOOP, 96)), long(ROOTS)) },
      { type: 'choose', prompt: 'The chord is A minor. Which note is its root?', options: [{ label: 'C' }, { label: 'E' }, { label: 'A' }], answer: 2, why: 'A chord is named after its root, so the root of A minor is A.' },
      { type: 'keys', prompt: 'Tap the root of a D major chord', notes: ['D'], why: 'D major is built on D, so that is where the bass goes first.' },
      {
        type: 'listen',
        prompt: 'In which loop does the bass follow the chords?',
        hint: 'Listen for the bass moving each time the chord changes',
        loops: [mix(upper(chords(LOOP, 96)), long(ROOTS)), mix(upper(chords(LOOP, 96)), long([41, 41, 41, 41]))],
        answer: 0,
        why: 'In loop A the bass moves to the root of every chord. In loop B it stays on F, which is not in the key, so it clashes.',
      },
      {
        type: 'listen',
        prompt: 'Which loop gives the bass its own space?',
        hint: 'One bass sits far below the chords, the other sits right on top of them',
        loops: [mix(upper(chords(LOOP, 96)), long(ROOTS.map((p) => p + 24))), mix(upper(chords(LOOP, 96)), long(ROOTS))],
        answer: 1,
        why: 'In loop B the bass is low, under the chords, so you can hear both. In loop A they share the same range and blur together.',
      },
      { type: 'choose', prompt: 'You want a little more movement. Which note is the safest to add to the root?', hint: 'It is in both the major and the minor chord', options: [{ label: 'The fifth' }, { label: 'The major third' }, { label: 'The note next to the root' }], answer: 0, why: 'The fifth is the same in a major and a minor chord, so it works under both. For E, that is B.' },
      {
        type: 'listen',
        prompt: 'In which loop does the bass play between the kicks?',
        hint: 'One bass hits together with the kick, the other answers it',
        loops: [only(120, 2, drums({ kick: FLOOR }, 2), pulse([40, 40], [0, 1, 2, 3])), only(120, 2, drums({ kick: FLOOR }, 2), pulse([40, 40], [0.5, 1.5, 2.5, 3.5]))],
        answer: 1,
        why: 'In loop B the bass lands on the offbeat, halfway between the kicks. Neither covers the other, which is why so much house music does it.',
      },
      {
        type: 'order',
        prompt: 'Put the steps in order to add a bassline',
        steps: ['Finish the chord loop', 'Write down the root of each chord', 'Draw each root under its chord', 'Move the bass down until it sits below the chords'],
        start: [1, 3, 0, 2],
        why: 'The chords come first, because the roots come from them. Draw the notes, then find the octave.',
      },
    ],
  },
  {
    id: 'drums',
    title: 'Drums under your chords',
    minutes: 5,
    xp: 15,
    outcomes: ['Count the beats in a bar', 'Tell a house beat from hip-hop', 'Hear swing and sidechain'],
    done: 'You can build a beat that carries your chords',
    exercises: [
      { type: 'teach', title: 'Count to four', body: 'Most music counts four beats in a bar. The kick marks the pulse. The clap or snare answers on beats 2 and 4, and the hats fill the gaps.', song: only(120, 2, drums(HOUSE, 2)) },
      { type: 'choose', prompt: 'On which beats does the clap usually land?', options: [{ label: 'Beats 1 and 3' }, { label: 'Beats 2 and 4' }, { label: 'Only beat 1' }], answer: 1, why: 'Claps and snares on 2 and 4 are called the backbeat. It is what makes people nod along.' },
      {
        type: 'listen',
        prompt: 'Which beat is four on the floor?',
        hint: 'That means a kick on every beat',
        loops: [only(120, 2, drums(HOUSE, 2)), only(92, 2, drums(BOOM_BAP, 2))],
        answer: 0,
        why: 'Loop A has a kick on 1, 2, 3 and 4, the base of house and techno. Loop B is a hip-hop beat, with kicks that skip around.',
      },
      { type: 'choose', prompt: 'You put a hat on every 8th note. How many hats are in one bar?', options: [{ label: '4' }, { label: '16' }, { label: '8' }], answer: 2, why: 'A bar has four beats and each beat holds two 8th notes, so you get eight hats.' },
      {
        type: 'listen',
        prompt: 'Which beat has swing?',
        hint: 'Listen to the fast hats. Are they perfectly even, or do they shuffle?',
        loops: [
          only(94, 2, drums({ ...BOOM_BAP, hat: Array.from({ length: 16 }, (_, i) => i) }, 2)),
          only(94, 2, drums({ ...BOOM_BAP, hat: Array.from({ length: 16 }, (_, i) => i) }, 2, 67)),
        ],
        answer: 1,
        why: 'In loop B every second 16th note comes a little late. That is swing, and it makes a beat feel relaxed.',
      },
      {
        type: 'listen',
        prompt: 'Which loop uses sidechain compression?',
        hint: 'Listen for the chords ducking each time the kick hits',
        loops: [mix(chords([0, 5], 124, 'minor', 'pad'), drums({ kick: FLOOR }, 2)), mix(ducked(chords([0, 5], 124, 'minor', 'pad')), drums({ kick: FLOOR }, 2))],
        answer: 1,
        why: 'In loop B the chords drop in level every time the kick hits, which creates that pumping feel. In loop A they stay steady.',
      },
      { type: 'choose', prompt: 'Your chords and kick are fighting. What should you try first?', options: [{ label: 'Turn everything up' }, { label: 'Add more drums' }, { label: 'Sidechain the chords to the kick' }], answer: 2, why: 'Sidechaining lowers the chords for a moment on every kick, so the kick comes through without getting louder.' },
      {
        type: 'order',
        prompt: 'Put the steps in order to set up sidechain',
        steps: ['Put a compressor on the chords', 'Turn on its sidechain input', 'Choose the kick as the source', 'Lower the threshold until the chords pump'],
        start: [3, 1, 0, 2],
        why: 'The compressor goes on the sound that should duck. Then you tell it to listen to the kick, and set how much it reacts.',
      },
    ],
  },
  {
    id: 'unit-1-review',
    title: 'Unit 1 review',
    review: true,
    minutes: 6,
    xp: 25,
    outcomes: ['Mix chords, bass and drums', 'Use your ears, not just the rules', 'Finish your first unit'],
    done: 'You finished Unit 1. Now make a loop of your own',
    exercises: [
      { type: 'keys', prompt: 'Build an A minor chord', notes: ['A', 'C', 'E'], why: 'A, C and E make A minor, the iv chord in E minor.' },
      { type: 'keys', prompt: 'Build a D major chord', hint: 'Watch out for the black key', notes: ['D', 'F♯', 'A'], why: 'D, F♯ and A make D major, the VII chord in E minor.' },
      { type: 'choose', prompt: 'Which chord feels like home in E minor?', options: [{ label: 'C major' }, { label: 'E minor' }, { label: 'D major' }], answer: 1, why: 'The key is named after its home chord. End on E minor when you want a loop to feel finished.' },
      {
        type: 'listen',
        prompt: 'Which loop is minor?',
        loops: [chords([0, 3], 110, 'minor', 'pad'), chords([0, 3], 110, 'major', 'pad')],
        answer: 0,
        why: 'Loop A is minor. Its lower third makes it sound darker.',
      },
      {
        type: 'listen',
        prompt: 'In which loop does the bass fit the chords?',
        loops: [mix(upper(chords(LOOP, 110)), long(ROOTS.map((p) => p + 1))), mix(upper(chords(LOOP, 110)), long(ROOTS))],
        answer: 1,
        why: 'In loop B the bass plays the root of each chord. In loop A every bass note is one key too high.',
      },
      { type: 'choose', prompt: 'Your loop goes E minor, C, A minor, D. What does a simple bass play?', options: [{ label: 'E · C · A · D' }, { label: 'E · E · E · E' }, { label: 'G · E · C · F♯' }], answer: 0, why: 'The bass plays the root of each chord, so it spells out the chord names.' },
      {
        type: 'listen',
        prompt: 'Which beat has a backbeat on 2 and 4?',
        loops: [only(118, 2, drums({ kick: FLOOR, clap: [0, 8], hat: EIGHTHS }, 2)), only(118, 2, drums({ kick: FLOOR, clap: BACKBEAT, hat: EIGHTHS }, 2))],
        answer: 1,
        why: 'In loop B the clap lands on 2 and 4. In loop A it lands on 1 and 3, right on top of the strongest beats, so it feels stiff.',
      },
      {
        type: 'listen',
        prompt: 'Which full loop pumps with sidechain?',
        hint: 'Follow the chords, not the drums',
        loops: [mix(ducked(upper(chords(LOOP, 122, 'minor', 'pad'))), drums(HOUSE, 4), pulse(ROOTS, [0.5, 1.5, 2.5, 3.5])), mix(upper(chords(LOOP, 122, 'minor', 'pad')), drums(HOUSE, 4), pulse(ROOTS, [0.5, 1.5, 2.5, 3.5]))],
        answer: 0,
        why: 'In loop A the chords dip under every kick. Everything else in the two loops is the same.',
      },
      {
        type: 'order',
        prompt: 'Put the steps in order to build a loop the way this unit did',
        steps: ['Write a chord loop', 'Add a bass that plays the roots', 'Put drums underneath', 'Sidechain the chords to the kick'],
        start: [2, 3, 1, 0],
        why: 'The bass comes from the chords, and sidechain needs a kick to react to. Many producers start with drums instead, and that works too.',
      },
    ],
  },
];

export const lessonById = (id: string | undefined): Lesson | undefined => LESSONS.find((l) => l.id === id);
// "Lesson 2", or "Unit review", which has no number.
export const lessonLabel = (l: Lesson) => (l.review ? 'Unit review' : `Lesson ${LESSONS.filter((x) => !x.review).indexOf(l) + 1}`);
export const xpFor = (l: Lesson, again: boolean) => (again ? 5 : l.xp);

export type LessonState = 'done' | 'current' | 'locked';
// Finished lessons are done, the first unfinished one is next, and later ones unlock in order.
export function lessonStates(completed: readonly string[]): LessonState[] {
  const next = LESSONS.findIndex((l) => !completed.includes(l.id));
  return LESSONS.map((l, i) => (completed.includes(l.id) ? 'done' : i === next ? 'current' : 'locked'));
}

// A piano chord to play for note names. Each note goes above the last, so the first stays at the bottom.
export function chordPitches(names: readonly string[]): number[] {
  const out: number[] = [];
  for (const n of names) {
    let p = pitchOf(n);
    while (out.length && p < out[out.length - 1]) p += 12;
    out.push(p);
  }
  return out;
}
export const E_MINOR = keyChords(E, 'minor');
