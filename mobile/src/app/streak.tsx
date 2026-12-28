import { BookOpen, Check, Flame, FolderPlus, Lightbulb, Star, Zap, type LucideIcon } from 'lucide-react-native';
import { Text, View } from 'react-native';
import { Card, NavHeader, Row, Screen, SectionHeader, T } from '../components/ui';
import { localDay } from '../data/persist';
import { useScheme } from '../scheme';
import { useStore } from '../store';
import { colors, fonts } from '../theme';

const WEEKDAY = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export default function Streak() {
  useScheme();
  const { streak, bestStreak, lastActiveDay, completed, ideas, projects, xp } = useStore();

  // The last seven days, today last. A day is filled when it falls inside the current streak.
  const today = new Date();
  const streakDays = new Set<string>();
  if (lastActiveDay && streak > 0) {
    const [y, m, d] = lastActiveDay.split('-').map(Number);
    for (let i = 0; i < streak && i < 7; i++) streakDays.add(localDay(new Date(y, m - 1, d - i)));
  }
  const week = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (6 - i));
    return { label: WEEKDAY[day.getDay()], done: streakDays.has(localDay(day)), today: i === 6 };
  });

  const badges: { name: string; icon: LucideIcon; have: number; need: number }[] = [
    { name: 'First lesson', icon: BookOpen, have: completed.length, need: 1 },
    { name: '3-day streak', icon: Flame, have: bestStreak, need: 3 },
    { name: '7-day streak', icon: Star, have: bestStreak, need: 7 },
    { name: 'First idea', icon: Lightbulb, have: ideas.length, need: 1 },
    { name: 'First project', icon: FolderPlus, have: projects.length, need: 1 },
    { name: '100 XP', icon: Zap, have: xp, need: 100 },
  ];
  const earned = badges.filter((b) => b.have >= b.need).length;

  return (
    <Screen scroll>
      <NavHeader title="Streak" />
      <Row gap={16} style={{ paddingHorizontal: 20 }}>
        <Flame size={56} color={colors.coral} fill={streak > 0 ? colors.coral : 'transparent'} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: fonts.semibold, fontSize: 40, lineHeight: 44, color: colors.text, fontVariant: ['tabular-nums'] }}>{streak}</Text>
          <T v="sub">{'day streak'}{bestStreak > streak ? ` · your best is ${bestStreak}` : ''}</T>
        </View>
      </Row>
      <Card style={{ marginHorizontal: 20, marginTop: 20, padding: 16, flexDirection: 'row', justifyContent: 'space-between' }}>
        {week.map((w, i) => (
          <View key={i} accessibilityLabel={`${w.today ? 'Today' : w.label}: ${w.done ? 'practised' : 'not practised'}`} style={{ alignItems: 'center', gap: 6 }}>
            <T v="muted" style={w.today ? { color: colors.text, fontFamily: fonts.semibold } : undefined}>{w.label}</T>
            <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: w.done ? colors.coral : 'transparent', borderWidth: w.done ? 0 : 2, borderStyle: 'dashed', borderColor: colors.off }}>
              {w.done ? <Check size={16} color={colors.onCoral} strokeWidth={2.5} /> : null}
            </View>
          </View>
        ))}
      </Card>
      <T v="muted" style={{ paddingHorizontal: 24, paddingTop: 10 }}>Finish a lesson each day to keep your streak going.</T>

      <SectionHeader title="Achievements" right={`${earned} of ${badges.length}`} style={{ paddingHorizontal: 20, paddingTop: 28 }} />
      <View style={{ paddingHorizontal: 20, paddingTop: 16, flexDirection: 'row', flexWrap: 'wrap', rowGap: 20 }}>
        {badges.map((b) => {
          const done = b.have >= b.need;
          return (
            <View key={b.name} style={{ width: '33.33%', alignItems: 'center', gap: 6 }}>
              <View style={{ width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: done ? colors.coral : colors.raised, backgroundColor: done ? colors.coralBg : colors.card }}>
                <b.icon size={26} color={done ? colors.coral : colors.text3} strokeWidth={1.75} />
              </View>
              <Text style={{ fontFamily: fonts.medium, fontSize: 13, color: colors.text, textAlign: 'center' }}>{b.name}</Text>
              <T v="muted">{done ? 'Earned' : `${Math.min(b.have, b.need)} / ${b.need}`}</T>
            </View>
          );
        })}
      </View>
    </Screen>
  );
}
