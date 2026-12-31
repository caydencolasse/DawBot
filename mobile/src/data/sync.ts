// Combines this phone's data with the copy backed up from another phone. No React Native imports,
// so scripts/check-sync.mjs can test it.
import type { Idea, Project, State } from './persist';

type Item = Idea | Project;
const changed = (x: Item) => x.updatedAt ?? 0;

function mergeItems<T extends Item>(mine: T[], theirs: T[], deleted: Record<string, number>): T[] {
  const all = new Map<string, T>();
  for (const x of [...mine, ...theirs]) {
    const other = all.get(x.id);
    if (!other || changed(x) > changed(other)) all.set(x.id, x);
  }
  return [...all.values()]
    .filter((x) => !(x.id in deleted) || changed(x) > deleted[x.id])
    .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
}

// The later edit of each thing wins, everything made on either phone is kept, and a deletion sticks
// unless the item was changed after it. Merging twice, or in either order, gives the same result.
export function mergeStates(mine: State, theirs: State): State {
  const deleted = { ...theirs.deleted };
  for (const [id, at] of Object.entries(mine.deleted)) deleted[id] = Math.max(at, deleted[id] ?? 0);
  const profile = theirs.changedAt > mine.changedAt ? theirs : mine;
  const days = [mine, theirs].sort((a, b) => (b.lastActiveDay ?? '').localeCompare(a.lastActiveDay ?? ''));
  const sameDay = mine.lastActiveDay === theirs.lastActiveDay;
  const projects = mergeItems(mine.projects, theirs.projects, deleted);
  const known = new Set(projects.map((p) => p.id));
  return {
    name: profile.name,
    daw: profile.daw,
    level: profile.level,
    topics: profile.topics,
    dailyMinutes: profile.dailyMinutes,
    changedAt: profile.changedAt,
    onboarded: mine.onboarded || theirs.onboarded,
    streak: sameDay ? Math.max(mine.streak, theirs.streak) : days[0].streak,
    bestStreak: Math.max(mine.bestStreak, theirs.bestStreak),
    lastActiveDay: days[0].lastActiveDay,
    xp: Math.max(mine.xp, theirs.xp),
    minutesToday: sameDay ? Math.max(mine.minutesToday, theirs.minutesToday) : days[0].minutesToday,
    completed: [...new Set([...mine.completed, ...theirs.completed])].sort(),
    ideas: mergeItems(mine.ideas, theirs.ideas, deleted).map((i) => {
      if (i.projectId === null || known.has(i.projectId)) return i;
      const { section: _section, ...rest } = i;
      return { ...rest, projectId: null };
    }),
    projects,
    deleted,
  };
}

// Same content, whatever order the fields are in.
export function sameState(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = (x: object) => Object.keys(x).filter((k) => (x as Record<string, unknown>)[k] !== undefined);
  const ka = keys(a);
  return ka.length === keys(b).length && ka.every((k) => sameState((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

export const ideaFile = (i: Idea): string | null => (i.data && 'file' in i.data ? i.data.file : null);
