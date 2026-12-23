import { router } from 'expo-router';
import { Check, Flame, Lock, Play, Trophy, Zap } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import { ListRow, PageTitle, ProgressBar, Row, Screen, SectionLabel, T } from '../../components/ui';
import { PATH, UNIT, type PathNode } from '../../data/lessons';
import { useStore } from '../../store';
import { colors } from '../../theme';
import { useScheme } from '../../scheme';

const ICON = { done: Check, current: Play, locked: Lock, review: Trophy } as const;
const STATE = { done: 'Done', current: 'Up next', locked: 'Locked', review: 'Review' } as const;

function Lesson({ node, n }: { node: PathNode; n: number }) {
  const open = node.state !== 'locked';
  return (
    <ListRow
      icon={ICON[node.state]}
      tone={node.state === 'current' ? 'coral' : node.state === 'done' ? 'dark' : 'neutral'}
      dim={!open}
      title={node.title}
      sub={`${node.state === 'review' ? 'Unit review' : `Lesson ${n}`} · ${STATE[node.state]}`}
      onPress={open ? () => router.push('/lesson/start' as never) : undefined}
    />
  );
}

export default function Learn() {
  useScheme();
  const { streak, xp, minutesToday, dailyMinutes } = useStore();
  let lesson = 0;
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
              <Flame size={18} color={colors.coral} fill={colors.coral} />
              <T v="bodyStrong">{streak}</T>
            </Row>
            <Row gap={4}>
              <Zap size={16} color={colors.text2} strokeWidth={2} />
              <T v="bodyStrong" style={{ color: colors.text2 }}>{xp}</T>
            </Row>
          </Row>
        </Row>
        <ProgressBar value={minutesToday / dailyMinutes} />
        <T v="small" style={{ fontVariant: ['tabular-nums'] }}>
          {Math.min(minutesToday, dailyMinutes)} of {dailyMinutes} minutes today
        </T>
      </Pressable>

      <SectionLabel title={`Unit ${UNIT.number} · ${UNIT.title}`} />
      <View style={{ gap: 10 }}>
        {PATH.map((node) => {
          if (node.state !== 'review') lesson += 1;
          return <Lesson key={node.id} node={node} n={lesson} />;
        })}
      </View>
    </Screen>
  );
}
