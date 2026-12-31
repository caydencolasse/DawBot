import { AudioLines, FileMusic, LayoutGrid, Mic, PenLine, Piano, type LucideIcon } from 'lucide-react-native';
import type { Idea, IdeaKind, Project } from '../store';

export const IDEA_ICONS: Record<IdeaKind, LucideIcon> = {
  hum: Mic,
  chords: Piano,
  beat: LayoutGrid,
  note: PenLine,
  clip: AudioLines,
  midi: FileMusic,
};

// Where an idea is changed. Audio clips have nothing to edit.
export const editRoute = (i: Idea): string | null =>
  !i.data ? null : { hum: '/ideas/hum', chords: '/ideas/chords', beat: '/ideas/beat', note: '/ideas/note', clip: null, midi: null }[i.kind];

export const dayOf = (ms: number) => new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

// The line under an idea's title. Older ideas already have their date in `meta`.
export const ideaLine = (i: Idea) => (i.createdAt ? [dayOf(i.createdAt), i.meta].filter(Boolean).join(' · ') : i.meta);

// A section counts as sketched once an idea is placed in it.
export const isSketched = (p: Project, section: string, ideas: Idea[]) =>
  p.sections.some((s) => s.name === section && s.sketched) || ideas.some((i) => i.projectId === p.id && i.section === section);
export const sketchedCount = (p: Project, ideas: Idea[]) => p.sections.filter((s) => isSketched(p, s.name, ideas)).length;
