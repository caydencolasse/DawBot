import { router } from 'expo-router';
import { Archive, ChevronRight, Cloud, CircleQuestionMark, Laptop, RotateCcw, User, type LucideIcon } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Linking, Pressable, ScrollView, TextInput, View } from 'react-native';
import { DAWS } from '../assets';
import { Button, Card, Chip, NavHeader, Screen, T } from '../components/ui';
import { PLUGIN_URL } from '../config';
import { useScheme } from '../scheme';
import { useStore } from '../store';
import { useSync } from '../sync';
import { colors, fonts } from '../theme';

const GOALS = [5, 10, 15, 20];

function Group({ title, children, padded }: { title: string; children: ReactNode; padded?: boolean }) {
  return (
    <View style={{ gap: 8, paddingTop: 16 }}>
      <T v="muted" style={{ fontFamily: fonts.semibold, paddingHorizontal: 4 }}>{title}</T>
      <Card style={[{ overflow: 'hidden' }, padded && { padding: 16, gap: 12 }]}>{children}</Card>
    </View>
  );
}

function NavRow({ icon: Icon, title, value, last, onPress }: { icon: LucideIcon; title: string; value?: string; last?: boolean; onPress?: () => void }) {
  return (
    <Pressable accessibilityRole={onPress ? 'button' : undefined} disabled={!onPress} onPress={onPress} style={{ height: 52, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: last ? 0 : 1, borderBottomColor: colors.line }}>
      <Icon size={20} color={colors.text2} strokeWidth={1.75} />
      <T style={{ flex: 1 }} numberOfLines={1}>{title}</T>
      {value ? <T v="small">{value}</T> : null}
      {onPress ? <ChevronRight size={16} color={colors.text3} /> : null}
    </Pressable>
  );
}

export default function Settings() {
  useScheme();
  const { name, setName, daw, setDaw, dailyMinutes, setDailyMinutes, startOver } = useStore();
  const { on, email, startOver: leaveAccount } = useSync();
  const [draft, setDraft] = useState(name);
  const [confirming, setConfirming] = useState(false);
  const saveName = () => {
    const t = draft.trim();
    if (t && t !== name) setName(t);
    else setDraft(name);
  };

  return (
    <Screen scroll>
      <NavHeader title="Settings" />
      <View style={{ paddingHorizontal: 20 }}>
        <Group title="Profile" padded>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <User size={20} color={colors.text2} strokeWidth={1.75} />
            <TextInput
              accessibilityLabel="Your name"
              value={draft}
              onChangeText={setDraft}
              onBlur={saveName}
              onSubmitEditing={saveName}
              returnKeyType="done"
              maxLength={40}
              placeholder="Your name"
              placeholderTextColor={colors.text3}
              style={{ flex: 1, height: 40, fontFamily: fonts.regular, fontSize: 15, color: colors.text }}
            />
          </View>
        </Group>

        <Group title="Account">
          <NavRow icon={Cloud} title={email ?? 'Back up your music'} value={email ? 'Signed in' : 'Off'} onPress={() => router.push('/account' as never)} last />
        </Group>

        <Group title="Daily goal" padded>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {GOALS.map((g) => (
              <Chip key={g} small label={`${g} min`} on={dailyMinutes === g} onPress={() => setDailyMinutes(g)} />
            ))}
          </View>
        </Group>

        <Group title="Your DAW" padded>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {DAWS.map((d) => (
              <Chip key={d.id} small label={d.name} on={daw === d.id} onPress={() => setDaw(d.id)} />
            ))}
          </ScrollView>
        </Group>

        <Group title="Studio">
          <NavRow icon={Laptop} title="Your computer" value={on ? undefined : 'Not linked'} onPress={() => router.push('/computer' as never)} last />
        </Group>

        <Group title="App">
          <NavRow icon={Archive} title="Kept copies" onPress={() => router.push('/kept-copies' as never)} />
          <NavRow icon={CircleQuestionMark} title="Help and support" onPress={() => Linking.openURL(PLUGIN_URL)} last />
        </Group>

        <View style={{ paddingTop: 24, gap: 8 }}>
          {confirming ? (
            <>
              <T v="small" style={{ textAlign: 'center' }}>{`This erases your name, progress, ideas and projects on this phone.${email ? ' It signs you out first, so your backup is kept.' : ''}`}</T>
              <Button
                label="Erase everything"
                variant="danger"
                onPress={async () => {
                  await leaveAccount();
                  startOver();
                  router.replace('/onboarding' as never);
                }}
              />
              <Button label="Keep my data" variant="ghost" onPress={() => setConfirming(false)} />
            </>
          ) : (
            <Button label="Start over" variant="ghost" icon={RotateCcw} onPress={() => setConfirming(true)} />
          )}
        </View>
      </View>
    </Screen>
  );
}
