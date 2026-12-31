import { Check, X } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts } from '../theme';
import { Button, Row, T } from './ui';

export function OptionButton({ label, selected, onPress, state }: { label: string; selected: boolean; onPress: () => void; state?: 'correct' | 'wrong' }) {
  const border = state === 'correct' ? colors.green : state === 'wrong' ? colors.red : selected ? colors.coral : colors.raised;
  const bg = state === 'correct' ? colors.greenBg : state === 'wrong' ? colors.redBg : selected ? colors.coralBg : 'transparent';
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={({ pressed }) => ({ minHeight: 56, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 14, borderWidth: 2, borderColor: border, backgroundColor: bg, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, opacity: pressed ? 0.85 : 1 })}
    >
      <Text style={{ flex: 1, fontFamily: selected ? fonts.semibold : fonts.medium, fontSize: 16, color: selected ? colors.text : colors.chipText }}>{label}</Text>
      {selected ? <Check size={20} color={state === 'wrong' ? colors.red : state === 'correct' ? colors.green : colors.coral} strokeWidth={2.25} /> : null}
    </Pressable>
  );
}

// The answer, below the exercise, so the person can still see and replay what they were asked.
export function ResultPanel({ correct, title, body, children, onContinue }: { correct: boolean; title: string; body: string; children?: ReactNode; onContinue: () => void }) {
  const insets = useSafeAreaInsets();
  const tone = correct ? { bg: colors.greenBg, fg: colors.green, text: colors.greenMuted } : { bg: colors.redBg, fg: colors.red, text: colors.redMuted };
  const Icon = correct ? Check : X;
  return (
    <View accessibilityLiveRegion="polite" style={{ backgroundColor: tone.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 20, paddingTop: 20, paddingBottom: Math.max(insets.bottom, 16) + 8, gap: 12 }}>
      <Row gap={10}>
        <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
          <Icon size={18} color={tone.fg} strokeWidth={2.25} />
        </View>
        <T v="section" accessibilityRole="header" style={{ color: tone.fg, fontSize: 20 }}>{title}</T>
      </Row>
      <ScrollView style={{ maxHeight: 220, flexGrow: 0 }} contentContainerStyle={{ gap: 12 }}>
        <T style={{ color: tone.text, lineHeight: 23 }}>{body}</T>
        {children}
      </ScrollView>
      <Button label={correct ? 'Continue' : 'Got it'} variant={correct ? 'primary' : 'danger'} onPress={onContinue} style={correct ? { backgroundColor: colors.green } : undefined} />
    </View>
  );
}
