import { router } from 'expo-router';
import { BookOpen, Check, ChevronRight, Cloud, Flame, Laptop, Mic, Moon, Settings, Smartphone, Sun, Trophy, Zap, type LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { dawById } from '../../assets';
import { PageTitle, Screen, SectionLabel, T } from '../../components/ui';
import { PLUGIN_URL } from '../../config';
import { useStore, type Appearance } from '../../store';
import { colors, fonts } from '../../theme';
import { useScheme } from '../../scheme';
import { useSync } from '../../sync';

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
  const { name, daw, streak, bestStreak, xp, completed, ideas, projects, appearance, setAppearance } = useStore();
  const { email } = useSync();
  const earned = [completed.length >= 1, bestStreak >= 3, bestStreak >= 7, ideas.length >= 1, projects.length >= 1, xp >= 100].filter(Boolean).length;
  return (
    <Screen scroll tabs>
      <PageTitle title="Profile" />

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Edit your profile"
        onPress={() => router.push('/settings' as never)}
        style={({ pressed }) => ({ marginHorizontal: 20, marginTop: 24, padding: 16, borderRadius: 18, backgroundColor: colors.card, flexDirection: 'row', alignItems: 'center', gap: 14, opacity: pressed ? 0.7 : 1 })}
      >
        <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: colors.coralBg, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontFamily: fonts.semibold, fontSize: 22, color: colors.coralText }}>{(name[0] ?? 'D').toUpperCase()}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <T v="section" style={{ fontSize: 20, lineHeight: 26 }}>{name || 'Your profile'}</T>
          <T v="small">{daw === 'unsure' ? 'No DAW chosen' : dawById(daw).name}</T>
        </View>
        <ChevronRight size={18} color={colors.text3} />
      </Pressable>

      <SectionLabel title="Progress" />
      <View style={{ paddingHorizontal: 20, flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        <Stat icon={Flame} value={String(streak)} label="Day streak" />
        <Stat icon={Zap} value={xp.toLocaleString('en-US')} label="Total XP" />
        <Stat icon={BookOpen} value={String(completed.length)} label={completed.length === 1 ? 'Lesson' : 'Lessons'} />
        <Stat icon={Mic} value={String(ideas.length)} label={ideas.length === 1 ? 'Idea' : 'Ideas'} />
      </View>
      <View style={{ height: 10 }} />
      <Group>
        <Row icon={Trophy} title="Streak and achievements" value={`${earned} of 6`} href="/streak" last />
      </Group>

      <SectionLabel title="Studio" />
      <Group>
        <Row icon={Laptop} title="DAWbot plugin" value="Not linked" onPress={() => Linking.openURL(PLUGIN_URL)} />
        <Row icon={Cloud} title="Backup" value={email ? 'On' : 'Off'} href="/account" />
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
      <T v="muted" style={{ paddingHorizontal: 24, paddingTop: 8 }}>Automatic matches your phone&apos;s light or dark setting.</T>
    </Screen>
  );
}
