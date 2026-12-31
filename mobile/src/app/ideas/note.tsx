import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { Button, NavHeader, Screen } from '../../components/ui';
import { useScheme } from '../../scheme';
import { useStore } from '../../store';
import { colors, fonts } from '../../theme';

// A text idea: a lyric, a reference track, a sound to try.
export default function NoteEditor() {
  useScheme();
  const { id, projectId, section } = useLocalSearchParams<{ id?: string; projectId?: string; section?: string }>();
  const { ideas, addIdea, updateIdea } = useStore();
  const editing = ideas.find((i) => i.id === id);
  const [title, setTitle] = useState(editing?.title ?? '');
  const [text, setText] = useState(editing?.data?.type === 'note' ? editing.data.text : '');
  const ready = title.trim() !== '' || text.trim() !== '';

  const save = () => {
    const data = { type: 'note' as const, text: text.trim() };
    const name = title.trim() || text.trim().split('\n')[0].slice(0, 40) || 'Note';
    // Refused while DAWbot is read-only; stay here so nothing looks saved when it isn't.
    if (editing) {
      if (updateIdea(editing.id, { title: name, data })) router.back();
      return;
    }
    const made = addIdea({ title: name, data, projectId: projectId ?? null, section });
    if (made) router.replace(`/ideas/${made}` as never);
  };

  return (
    <Screen scroll footer={<Button label={editing ? 'Save changes' : 'Save note'} onPress={save} disabled={!ready} />}>
      <NavHeader title={editing ? 'Edit note' : 'New note'} close />
      <View style={{ paddingHorizontal: 20, gap: 12 }}>
        <TextInput
          accessibilityLabel="Note title"
          autoFocus={!editing}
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
          value={text}
          onChangeText={setText}
          maxLength={10000}
          textAlignVertical="top"
          style={{ minHeight: 260, padding: 16, borderRadius: 14, backgroundColor: colors.card, fontFamily: fonts.regular, fontSize: 16, lineHeight: 23, color: colors.text }}
        />
      </View>
    </Screen>
  );
}
