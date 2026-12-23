import { router } from 'expo-router';
import { BookOpen, Check, ChevronRight, Flame, Mic, Moon, Settings, Smartphone, Star, Sun, Trophy, Zap, type LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { DawIcon, PageTitle, Screen, SectionLabel, T } from '../../components/ui';
import { useStore, type Appearance } from '../../store';
import { colors, fonts } from '../../theme';
import { useScheme } from '../../scheme';

function Group({ children }: { children: ReactNode }) {
  return <View style={{ marginHorizontal: 20, borderRadius: 18, backgroundColor: colors.card, overflow: 'hidden' }}>{children}</View>;
}

function Row({ icon: Icon, title, value, onPress, href, right, last }: { icon: LucideIcon; title: string; value?: string; onPress?: () => void; href?: string; right?: ReactNode; last?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        onPress?.();
        if (href) router.push(href as never);
      }}
      style={({ pressed }) => ({ minHeight: 56, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 14, borderBottomWidth: last ? 0 : 1, borderBottomColor: colors.line, backgroundColor: pressed ? colors.raised : 'transparent' })}
    >
      <Icon size={22} color={colors.text} strokeWidth={1.9} />
      <T style={{ flex: 1, fontSize: 16 }}>{title}</T>
      {value ? <T v="small">{value}</T> : null}
      {right ?? (href ? <ChevronRight size={18} color={colors.text3} /> : null)}
    </Pressable>
  );
}

function Stat({ icon: Icon, value, label }: { icon: LucideIcon; value: string; label: string }) {
  return (
    <View style={{ width: '48.5%', padding: 16, borderRadius: 18, backgroundColor: colors.card, gap: 6 }}>
      <Icon size={20} color={colors.coral} strokeWidth={2} />
      <Text style={{ fontFamily: fonts.semibold, fontSize: 22, color: colors.text, fontVariant: ['tabular-nums'] }}>{value}</Text>
      <T v="muted">{label}</T>
    </View>
  );
}

const THEMES: { id: Appearance; title: string; icon: LucideIcon }[] = [
  { id: 'system', title: 'Automatic', icon: Smartphone },
  { id: 'light', title: 'Light', icon: Sun },
  { id: 'dark', title: 'Dark', icon: Moon },
];

export default function Profile() {
  useScheme();
  const { streak, xp, ideas, appearance, setAppearance } = useStore();
  return (
    <Screen scroll tabs>
      <PageTitle title="Profile" />

      <View style={{ marginHorizontal: 20, marginTop: 24, padding: 16, borderRadius: 18, backgroundColor: colors.card, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: colors.coralBg, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontFamily: fonts.semibold, fontSize: 22, color: colors.coralText }}>C</Text>
        </View>
        <View style={{ flex: 1 }}>
          <T v="section" style={{ fontSize: 20, lineHeight: 26 }}>Cayden</T>
          <T v="small">Making tracks since November 2026</T>
        </View>
      </View>

      <SectionLabel title="Progress" />
      <View style={{ paddingHorizontal: 20, flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        <Stat icon={Flame} value={String(streak)} label="Day streak" />
        <Stat icon={Zap} value={(2140 + xp).toLocaleString('en-US')} label="Total XP" />
        <Stat icon={BookOpen} value="42" label="Lessons" />
        <Stat icon={Mic} value={String(ideas.length + 14)} label="Ideas" />
      </View>
      <View style={{ height: 10 }} />
      <Group>
        <Row icon={Trophy} title="Achievements" value="3 of 24" href="/streak" />
        <Row icon={Star} title="League" value="Bronze · 4th" href="/league" last />
      </Group>

      <SectionLabel title="Studio" />
      <Group>
        <View style={{ padding: 16, flexDirection: 'row', alignItems: 'center', gap: 14, borderBottomWidth: 1, borderBottomColor: colors.line }}>
          <DawIcon id="ableton" size={32} />
          <View style={{ flex: 1 }}>
            <T style={{ fontSize: 16 }}>MacBook Pro · Ableton Live 12</T>
            <T v="small">Linked · plugin free trial, 5 days left</T>
          </View>
        </View>
        <Row icon={Settings} title="Settings" href="/settings" last />
      </Group>

      <SectionLabel title="Appearance" />
      <Group>
        {THEMES.map((t, i) => (
          <Row
            key={t.id}
            icon={t.icon}
            title={t.title}
            onPress={() => setAppearance(t.id)}
            right={appearance === t.id ? <Check size={20} color={colors.coral} strokeWidth={2.5} /> : <View style={{ width: 20 }} />}
            last={i === THEMES.length - 1}
          />
        ))}
      </Group>
      <T v="muted" style={{ paddingHorizontal: 24, paddingTop: 8 }}>Automatic matches your phone's light or dark setting.</T>
    </Screen>
  );
}
