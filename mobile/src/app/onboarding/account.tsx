import { router } from 'expo-router';
import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { Button, Screen, StepHeader, T, Title } from '../../components/ui';
import { useScheme } from '../../scheme';
import { useStore } from '../../store';
import { colors, fonts } from '../../theme';

// Saved on this phone. Signing in to back it up is optional, and lives in Settings.
export default function AboutYou() {
  useScheme();
  const { name, setName } = useStore();
  const [draft, setDraft] = useState(name);
  const trimmed = draft.trim();
  const next = () => {
    if (!trimmed) return;
    setName(trimmed);
    router.push('/onboarding/link' as never);
  };

  return (
    <Screen scroll footer={<Button label="Continue" onPress={next} disabled={!trimmed} />}>
      <StepHeader value={1} />
      <Title title="What should we call you?" sub="Your name shows on your profile. It stays on this phone unless you turn on backup." style={{ paddingHorizontal: 20, paddingTop: 8 }} />
      <View style={{ margin: 20, marginTop: 28 }}>
        <TextInput
          accessibilityLabel="Your name"
          autoFocus
          autoCapitalize="words"
          autoComplete="given-name"
          textContentType="givenName"
          returnKeyType="next"
          maxLength={40}
          placeholder="First name"
          placeholderTextColor={colors.text3}
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={next}
          style={{ height: 56, paddingHorizontal: 16, borderRadius: 14, backgroundColor: colors.card, fontFamily: fonts.medium, fontSize: 18, color: colors.text }}
        />
        <T v="muted" style={{ paddingTop: 10, paddingHorizontal: 4 }}>You can change it later in Settings.</T>
      </View>
    </Screen>
  );
}
