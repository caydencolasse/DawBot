import { router } from 'expo-router';
import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { savedOn } from '../../components/ideas';
import { Button, NavHeader, Screen, T } from '../../components/ui';
import { useScheme } from '../../scheme';
import { useStore } from '../../store';
import { colors, fonts } from '../../theme';

// A quick text idea: a lyric, a reference track, a sound to try.
export default function NewNote() {
  useScheme();
  const { addIdea } = useStore();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const ready = title.trim() !== '' || body.trim() !== '';

  const save = () => {
    if (!ready) return;
    const text = body.trim().replace(/\s+/g, ' ');
    // Refused while DAWbot is read-only; stay here so nothing looks saved when it isn't.
    if (addIdea({ kind: 'note', title: title.trim() || 'Note', meta: text ? `${savedOn()} · ${text.slice(0, 120)}` : savedOn(), projectId: null })) router.replace('/ideas' as never);
  };

  return (
    <Screen scroll footer={<Button label="Save note" onPress={save} disabled={!ready} />}>
      <NavHeader title="New note" />
      <View style={{ paddingHorizontal: 20, gap: 12 }}>
        <TextInput
          accessibilityLabel="Note title"
          autoFocus
          placeholder="Title"
          placeholderTextColor={colors.text3}
          value={title}
          onChangeText={setTitle}
          maxLength={60}
          style={{ height: 52, paddingHorizontal: 16, borderRadius: 14, backgroundColor: colors.card, fontFamily: fonts.semibold, fontSize: 17, color: colors.text }}
        />
        <TextInput
          accessibilityLabel="Note"
          multiline
          placeholder="A lyric, a sound to try, a track for reference…"
          placeholderTextColor={colors.text3}
          value={body}
          onChangeText={setBody}
          maxLength={2000}
          textAlignVertical="top"
          style={{ minHeight: 180, padding: 16, borderRadius: 14, backgroundColor: colors.card, fontFamily: fonts.regular, fontSize: 16, lineHeight: 23, color: colors.text }}
        />
        <T v="muted">Saved on this phone with your other ideas.</T>
      </View>
    </Screen>
  );
}
