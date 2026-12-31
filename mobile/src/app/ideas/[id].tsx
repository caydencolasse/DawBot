import { router, useLocalSearchParams } from 'expo-router';
import { AudioLines, FileMusic, Folder, FolderPlus, Lightbulb, Pencil, Trash2 } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { TextInput, View } from 'react-native';
import { shareAudio, shareMidi } from '../../audio/export';
import { playFile, playSong, useProgress, useStopOnLeave } from '../../audio/player';
import { editRoute, ideaLine } from '../../components/ideas';
import { PianoRoll, PickRow, PlayButton, Problem, Sheet, SoundShape } from '../../components/sound';
import { Button, Card, EmptyState, IconButton, ListRow, NavHeader, Row, Screen, SectionLabel, T, Toggle } from '../../components/ui';
import { errorText, useConnection } from '../../data/api';
import { ideaSong } from '../../music/song';
import { useScheme } from '../../scheme';
import { useStore } from '../../store';
import { colors, fonts } from '../../theme';

const SOURCE = { music: 'Made with AI', sound: 'Made with AI', library: 'Sample library', youtube: 'From YouTube' };

export default function IdeaDetail() {
  useScheme();
  useStopOnLeave();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { ideas, projects, updateIdea, deleteIdea } = useStore();
  const { has } = useConnection();
  const idea = ideas.find((i) => i.id === id);
  const [title, setTitle] = useState(idea?.title ?? '');
  const [placing, setPlacing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const data = idea?.data;
  const song = useMemo(() => (idea?.data ? ideaSong(idea.data) : null), [idea]);
  const at = useProgress(id);

  if (!idea)
    return (
      <Screen>
        <NavHeader />
        <EmptyState icon={Lightbulb} title="Idea not found" body="It may have been deleted." style={{ marginTop: 24 }} />
      </Screen>
    );

  const project = projects.find((p) => p.id === idea.projectId);
  const file = data && 'file' in data ? data.file : null;
  const edit = editRoute(idea);
  // A clip loops only if it was made to.
  const loops = data?.type === 'clip' && data.source === 'music';
  const canPlay = !!song || !!file;
  const play = () => (song ? playSong(id, song) : playFile(id, file!, loops));
  const rename = () => {
    const t = title.trim();
    if (!t || !updateIdea(id, { title: t })) setTitle(idea.title);
  };
  const send = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      await work();
    } catch (e) {
      setProblem(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const place = (projectId: string | null, section?: string) => {
    updateIdea(id, { projectId, section });
    setPlacing(false);
  };

  return (
    <Screen scroll>
      <NavHeader right={edit ? <IconButton icon={Pencil} label="Edit" size={20} href={`${edit}?id=${id}`} /> : undefined} />
      <View style={{ paddingHorizontal: 20, gap: 2 }}>
        <TextInput
          accessibilityLabel="Title"
          value={title}
          onChangeText={setTitle}
          onBlur={rename}
          onSubmitEditing={rename}
          returnKeyType="done"
          maxLength={60}
          style={{ fontFamily: fonts.semibold, fontSize: 28, color: colors.text, paddingVertical: 4 }}
        />
        <T v="small">{ideaLine(idea)}</T>
      </View>

      {canPlay ? (
        <Card style={{ marginHorizontal: 20, marginTop: 20, padding: 16, gap: 16 }}>
          {song ? <PianoRoll notes={song.tracks[0].notes} beats={song.beats} at={at} height={140} /> : file ? <SoundShape file={file} at={at} height={80} /> : null}
          <View style={{ alignItems: 'center' }}>
            <PlayButton id={id} play={play} label={idea.title} size={60} round onError={setProblem} />
          </View>
        </Card>
      ) : null}
      {data?.type === 'note' && data.text ? (
        <Card style={{ marginHorizontal: 20, marginTop: 20, padding: 16 }}>
          <T style={{ fontSize: 16, lineHeight: 24 }}>{data.text}</T>
        </Card>
      ) : null}
      {!data ? <T v="small" style={{ paddingHorizontal: 20, paddingTop: 20 }}>This idea was saved by an early version of DAWbot that kept only its description, so there is nothing to play or edit.</T> : null}
      <Problem text={problem} />

      {data?.type === 'clip' || data?.type === 'midi' ? (
        <View style={{ paddingHorizontal: 20, paddingTop: 16, gap: 4 }}>
          <T v="muted">{data.type === 'clip' ? SOURCE[data.source] : 'Written with AI'}</T>
          {data.prompt ? <T v="small">“{data.prompt}”</T> : null}
          {data.type === 'clip' && data.credit ? <T v="small">Credit: {data.credit}</T> : null}
        </View>
      ) : null}

      {canPlay ? (
        <>
          <SectionLabel title="Send to your DAW" />
          <Row gap={10} style={{ paddingHorizontal: 20 }}>
            {song ? <Button label="MIDI" icon={FileMusic} variant="secondary" disabled={busy} onPress={() => void send(() => shareMidi(idea))} style={{ flex: 1 }} /> : null}
            <Button label={busy ? 'Preparing…' : 'Audio'} icon={AudioLines} variant="secondary" disabled={busy} onPress={() => void send(() => shareAudio(idea))} style={{ flex: 1 }} />
          </Row>
        </>
      ) : null}

      {data?.type === 'clip' && data.source !== 'sound' && (data.parts || has('youtube')) ? (
        <Card style={{ marginHorizontal: 20, marginTop: 20, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <T v="bodyStrong">Split into parts</T>
            <T v="small">Your computer adds the drums, bass, vocals and the rest as separate files. This can take a few minutes.</T>
          </View>
          <Toggle value={!!data.parts} onChange={(parts) => updateIdea(id, { data: { ...data, parts } })} label="Split into parts" />
        </Card>
      ) : null}

      <SectionLabel title="Project" />
      <ListRow icon={project ? Folder : FolderPlus} tone="neutral" title={project?.name ?? 'Add to a project'} sub={project ? (idea.section ?? 'Not placed in a section') : 'Give it a place in a song'} onPress={() => setPlacing(true)} />

      <View style={{ paddingHorizontal: 20, paddingTop: 28, gap: 8 }}>
        {deleting ? (
          <>
            <T v="small" style={{ textAlign: 'center' }}>Delete this idea{file ? ' and its audio' : ''}? This can&apos;t be undone.</T>
            <Button label="Delete" variant="danger" onPress={() => deleteIdea(id) && (router.canGoBack() ? router.back() : router.replace('/ideas' as never))} />
            <Button label="Keep it" variant="ghost" onPress={() => setDeleting(false)} />
          </>
        ) : (
          <Button label="Delete idea" variant="ghost" icon={Trash2} onPress={() => setDeleting(true)} />
        )}
      </View>

      <Sheet open={placing} onClose={() => setPlacing(false)} title="Where does it go?">
        <PickRow label="No project" on={!project} onPress={() => place(null)} />
        {projects.map((p) => (
          <View key={p.id} style={{ paddingTop: 12 }}>
            <T v="label">{p.name.toUpperCase()}</T>
            <PickRow label="Not placed yet" on={project?.id === p.id && !idea.section} onPress={() => place(p.id)} />
            {p.sections.map((s) => (
              <PickRow key={s.name} label={s.name} on={project?.id === p.id && idea.section === s.name} onPress={() => place(p.id, s.name)} />
            ))}
          </View>
        ))}
        <Button
          label="New project"
          variant="secondary"
          onPress={() => {
            setPlacing(false);
            router.push('/projects/new' as never);
          }}
          style={{ marginTop: 16 }}
        />
      </Sheet>
    </Screen>
  );
}
