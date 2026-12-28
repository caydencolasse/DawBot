import { router } from 'expo-router';
import { Check, Clock, Flame, Lock, Play, Trophy, Zap } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import { ListRow, PageTitle, ProgressBar, Row, Screen, SectionLabel, T } from '../../components/ui';
import { PATH, UNIT, lessonStates, type LessonState, type PathNode } from '../../data/lessons';
import { useScheme } from '../../scheme';
import { useStore } from '../../store';
import { colors } from '../../theme';

const STATE_LABEL: Record<LessonState, string> = { done: 'Done', current: 'Up next', locked: 'Locked', soon: 'Coming soon' };

function Lesson({ node, state, n }: { node: PathNode; state: LessonState; n: number }) {
  const open = state === 'current' || state === 'done';
  const icon = state === 'done' ? Check : state === 'current' ? Play : state === 'soon' ? (node.review ? Trophy : Clock) : Lock;
  return (
    <ListRow
      icon={icon}
      tone={state === 'current' ? 'coral' : state === 'done' ? 'dark' : 'neutral'}
      dim={!open}
      title={node.title}
      sub={`${node.review ? 'Unit review' : `Lesson ${n}`} · ${STATE_LABEL[state]}`}
      onPress={open ? () => router.push('/lesson/start' as never) : undefined}
    />
  );
}

export default function Learn() {
  useScheme();
  const { streak, xp, minutesToday, dailyMinutes, completed } = useStore();
  const states = lessonStates(completed);
  // Lesson numbers skip the review, which has no number.
  const numbers = PATH.map((_, i) => PATH.slice(0, i + 1).filter((p) => !p.review).length);

  return (
    <Screen scroll tabs>
      <PageTitle title="Learn" sub="Learn to make music with bite-sized interactive lessons." />

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Daily goal ${Math.min(minutesToday, dailyMinutes)} of ${dailyMinutes} minutes, ${streak} day streak`}
        onPress={() => router.push('/streak' as never)}
        style={({ pressed }) => ({ marginHorizontal: 20, marginTop: 24, padding: 16, borderRadius: 18, backgroundColor: colors.card, gap: 12, opacity: pressed ? 0.7 : 1 })}
      >
        <Row style={{ justifyContent: 'space-between' }}>
          <T v="bodyStrong" style={{ fontSize: 16 }}>Daily goal</T>
          <Row gap={14}>
            <Row gap={4}>
              <Flame size={18} color={colors.coral} fill={streak > 0 ? colors.coral : 'transparent'} />
              <T v="bodyStrong">{streak}</T>
            </Row>
            <Row gap={4}>
              <Zap size={16} color={colors.text2} strokeWidth={2} />
              <T v="bodyStrong" style={{ color: colors.text2 }}>{xp}</T>
            </Row>
          </Row>
        </Row>
        <View style={{ flexDirection: 'row' }}>
          <ProgressBar value={minutesToday / dailyMinutes} />
        </View>
        <T v="small" style={{ fontVariant: ['tabular-nums'] }}>
          {Math.min(minutesToday, dailyMinutes)} of {dailyMinutes} minutes today
        </T>
      </Pressable>

      <SectionLabel title={`Unit ${UNIT.number} · ${UNIT.title}`} />
      <View style={{ gap: 10 }}>
        {PATH.map((node, i) => (
          <Lesson key={node.id} node={node} state={states[i]} n={numbers[i]} />
        ))}
      </View>
      <T v="muted" style={{ paddingHorizontal: 24, paddingTop: 12 }}>New lessons are added regularly.</T>
    </Screen>
  );
}
