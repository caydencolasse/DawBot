export type PathNode = {
  id: string;
  title: string;
  review?: boolean;
  ready: boolean; // false until the lesson's content ships; shown as "Coming soon"
};

export type LessonState = 'done' | 'current' | 'locked' | 'soon';

export const UNIT = { number: 1, title: 'Your first chords' };

export const PATH: PathNode[] = [
  { id: 'chords-e-minor', title: 'Chords in E minor', ready: true },
  { id: 'bass', title: 'Bass that follows chords', ready: false },
  { id: 'drums', title: 'Drums under your chords', ready: false },
  { id: 'unit-1-review', title: 'Unit 1 review', review: true, ready: false },
];

// Finished lessons are done; the first unfinished lesson that exists is next; later ones unlock in order.
export function lessonStates(completed: readonly string[]): LessonState[] {
  let nextFound = false;
  return PATH.map((node) => {
    if (completed.includes(node.id)) return 'done';
    if (!node.ready) return 'soon';
    if (nextFound) return 'locked';
    nextFound = true;
    return 'current';
  });
}

export const CURRENT_LESSON = {
  id: 'chords-e-minor',
  title: 'Chords in E minor',
  meta: 'Unit 1 · Lesson 1',
  minutes: 5,
  xp: 15,
  exercises: 8,
  outcomes: ['Find E minor on the keys', 'Build the i, iv, VI and VII chords', 'Hear why minor sounds moody'],
};

export const CHORD_QUESTION = {
  prompt: 'Which notes make an E minor chord?',
  options: ['E · G · B', 'E · G♯ · B', 'E · A · C'],
  answer: 0,
  notes: [['E', 'G', 'B'], ['E', 'G♯', 'B'], ['E', 'A', 'C']] as string[][],
};

export const LISTEN_QUESTION = {
  prompt: 'Which loop uses sidechain compression?',
  hint: 'Listen for the pad ducking each time the kick hits',
  answer: 'B' as 'A' | 'B',
  explanation:
    'Loop B is the sidechained one. Its pad drops in level every time the kick hits, which creates that pumping feel. Loop A stays at a steady level',
};

export const ORDER_QUESTION = {
  prompt: 'Put the steps in order to automate a filter',
  daw: 'Ableton Live 12',
  correct: [
    'Add Auto Filter to the track',
    'Press A to show automation lanes',
    'Draw the cutoff curve with the pencil',
    'Play it back and adjust the shape',
  ],
  start: [1, 0, 2, 3], // shuffled indices into `correct`
};
