import { router } from 'expo-router';
import { Check, Flame, Lock, Play, Trophy, Zap } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import { ListRow, PageTitle, ProgressBar, Row, Screen, SectionLabel, T } from '../../components/ui';
import { LESSONS, UNIT, lessonLabel, lessonStates, type Lesson, type LessonState } from '../../data/lessons';
import { useScheme } from '../../scheme';
import { useStore } from '../../store';
import { colors } from '../../theme';

const STATE_LABEL: Record<LessonState, string> = { done: 'Done', current: 'Up next', locked: 'Locked' };

function LessonRow({ lesson, state }: { lesson: Lesson; state: LessonState }) {
  const open = state === 'current' || state === 'done';
  const icon = state === 'done' ? Check : state === 'current' ? (lesson.review ? Trophy : Play) : Lock;
  return (
    <ListRow
      icon={icon}
      tone={state === 'current' ? 'coral' : state === 'done' ? 'dark' : 'neutral'}
      dim={!open}
      title={lesson.title}
      sub={`${lessonLabel(lesson)} · ${STATE_LABEL[state]}`}
      onPress={open ? () => router.push(`/lesson/start?id=${lesson.id}` as never) : undefined}
    />
  );
}

export default function Learn() {
  useScheme();
  const { streak, xp, minutesToday, dailyMinutes, completed } = useStore();
  const states = lessonStates(completed);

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
        {LESSONS.map((l, i) => (
          <LessonRow key={l.id} lesson={l} state={states[i]} />
        ))}
      </View>
    </Screen>
  );
}
