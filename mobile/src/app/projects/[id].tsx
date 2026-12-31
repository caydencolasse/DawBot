import { router, useLocalSearchParams } from 'expo-router';
import { AudioLines, FolderX, LayoutGrid, Mic, Pencil, PenLine, Piano, Plus, Share as ShareIcon, Sparkles, Target, Trash2, X } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { shareProject } from '../../audio/export';
import { IDEA_ICONS, ideaLine, isSketched, sketchedCount } from '../../components/ideas';
import { KeyPicker, NumberChip, PickRow, Problem, Sheet } from '../../components/sound';
import { Banner, Button, EmptyState, IconButton, IconTile, NavHeader, Pill, Row, Screen, SectionHeader, T } from '../../components/ui';
import { errorText } from '../../data/api';
import { keyName, parseKey } from '../../music/theory';
import { useScheme } from '../../scheme';
import { useStore } from '../../store';
import { colors, fonts } from '../../theme';

const WIDE = ['Verse', 'Hook', 'Verse 2', 'Drop'];
const ADD = [
  { label: 'Hum a melody', icon: Mic, href: '/ideas/record' },
  { label: 'Chords', icon: Piano, href: '/ideas/chords' },
  { label: 'Beat', icon: LayoutGrid, href: '/ideas/beat' },
  { label: 'Create with AI', icon: Sparkles, href: '/create' },
  { label: 'Find a sample', icon: AudioLines, href: '/samples' },
  { label: 'Note', icon: PenLine, href: '/ideas/note' },
];

export default function ProjectDetail() {
  useScheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { projects, ideas, updateProject, updateIdea, deleteProject } = useStore();
  const project = projects.find((p) => p.id === id);
  const [adding, setAdding] = useState<string | null>(null); // a section's name, or '' for the project
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [name, setName] = useState('');
  const [newSection, setNewSection] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  if (!project) {
    return (
      <Screen>
        <NavHeader />
        <EmptyState icon={FolderX} title="Project not found" body="It may have been deleted." style={{ marginTop: 24 }} />
      </Screen>
    );
  }

  const mine = ideas.filter((i) => i.projectId === project.id);
  const loose = ideas.filter((i) => !i.projectId);
  const next = project.sections.find((s) => !isSketched(project, s.name, ideas));
  const key = parseKey(project.key) ?? { root: 0, mode: 'major' as const };
  const rename = () => {
    const t = name.trim();
    if (t && t !== project.name) updateProject(id, { name: t });
    else setName(project.name);
  };
  const addSection = () => {
    const t = newSection.trim();
    if (!t) return;
    if (project.sections.some((s) => s.name.toLowerCase() === t.toLowerCase())) return setProblem(`There is already a section called ${t}.`);
    setProblem(null);
    if (updateProject(id, { sections: [...project.sections, { name: t, sketched: false }] })) setNewSection('');
  };
  const removeSection = (section: string) => {
    if (!updateProject(id, { sections: project.sections.filter((s) => s.name !== section) })) return;
    for (const i of mine) if (i.section === section) updateIdea(i.id, { projectId: id }); // stays in the project, not placed
  };
  const send = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await shareProject(project, ideas);
    } catch (e) {
      setProblem(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      scroll
      footer={
        <Row gap={10}>
          <Button label="Add an idea" icon={Plus} onPress={() => setAdding('')} style={{ flex: 1 }} />
          <Button label={busy ? 'Preparing…' : 'Export'} icon={ShareIcon} variant="secondary" disabled={busy || !mine.length} onPress={() => void send()} style={{ flex: 1 }} />
        </Row>
      }
    >
      <NavHeader
        right={
          <IconButton
            icon={Pencil}
            label="Edit project"
            size={20}
            onPress={() => {
              setName(project.name);
              setProblem(null);
              setEditing(true);
            }}
          />
        }
      />
      <View style={{ paddingHorizontal: 20, gap: 4 }}>
        <T v="title" style={{ fontSize: 28 }}>{project.name}</T>
        <T v="small" style={{ color: colors.text3 }}>{[project.daw, `${project.bpm} BPM`, project.key].filter(Boolean).join(' · ')}</T>
      </View>
      {editing ? null : <Problem text={problem} />}

      <SectionHeader title="Song map" right={`${sketchedCount(project, ideas)} of ${project.sections.length} sections`} style={{ paddingHorizontal: 20, paddingTop: 24 }} />
      <Row gap={4} style={{ paddingHorizontal: 20, paddingTop: 12, alignItems: 'flex-start' }}>
        {project.sections.map((s) => {
          const on = isSketched(project, s.name, ideas);
          return (
            <Pressable key={s.name} accessibilityRole="button" accessibilityLabel={`${s.name}, ${on ? 'sketched' : 'empty'}. Add an idea`} onPress={() => setAdding(s.name)} style={{ flex: WIDE.includes(s.name) ? 2 : 1, gap: 6 }}>
              <View style={{ height: 40, borderRadius: 8, backgroundColor: on ? colors.coral : 'transparent', borderWidth: on ? 0 : 1, borderStyle: 'dashed', borderColor: colors.off, alignItems: 'center', justifyContent: 'center' }}>
                {on ? null : <Plus size={14} color={colors.text3} />}
              </View>
              <Text numberOfLines={1} style={{ fontFamily: fonts.regular, fontSize: 11, color: on ? colors.text : colors.text3 }}>{s.name}</Text>
            </Pressable>
          );
        })}
      </Row>
      {next ? <Banner icon={Target} tone="neutral" title={`Next: sketch the ${next.name}`} body="Tap a section to add something to it." style={{ marginHorizontal: 20, marginTop: 16 }} /> : null}

      <SectionHeader title="Ideas" style={{ paddingHorizontal: 20, paddingTop: 20 }} />
      <View style={{ paddingHorizontal: 20, paddingTop: 4 }}>
        {mine.length === 0 ? <T v="small" style={{ paddingVertical: 12 }}>No ideas in this project yet.</T> : null}
        {mine.map((idea) => (
          <Pressable key={idea.id} accessibilityRole="button" accessibilityLabel={idea.title} onPress={() => router.push(`/ideas/${idea.id}` as never)} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.line, opacity: pressed ? 0.7 : 1 })}>
            <IconTile icon={IDEA_ICONS[idea.kind]} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T v="bodyStrong" numberOfLines={1}>{idea.title}</T>
              <T v="muted" numberOfLines={1}>{ideaLine(idea)}</T>
            </View>
            {idea.section ? <Pill label={idea.section} /> : null}
          </Pressable>
        ))}
      </View>
      <T v="muted" style={{ paddingHorizontal: 20, paddingTop: 16 }}>Export makes one zip with a folder per section, holding MIDI and audio you can drag into your DAW.</T>

      <Sheet open={adding !== null} onClose={() => setAdding(null)} title={adding ? `Add to ${adding}` : 'Add an idea'}>
        {ADD.map((a) => (
          <PickRow
            key={a.href}
            label={a.label}
            icon={a.icon}
            onPress={() => {
              const at = adding ? `&section=${encodeURIComponent(adding)}` : '';
              setAdding(null);
              router.push(`${a.href}?projectId=${id}${at}` as never);
            }}
          />
        ))}
        {[...mine.filter((i) => adding && i.section !== adding), ...loose].length ? <T v="label" style={{ paddingTop: 16 }}>OR USE ONE YOU HAVE</T> : null}
        {[...mine.filter((i) => adding && i.section !== adding), ...loose].slice(0, 20).map((i) => (
          <PickRow
            key={i.id}
            label={i.title}
            sub={i.section ? `In ${i.section}` : ideaLine(i)}
            icon={IDEA_ICONS[i.kind]}
            onPress={() => {
              updateIdea(i.id, { projectId: id, section: adding || undefined });
              setAdding(null);
            }}
          />
        ))}
      </Sheet>

      <Sheet open={editing} onClose={() => { rename(); setDeleting(false); setEditing(false); }} title="Edit project">
        <TextInput accessibilityLabel="Project name" value={name} onChangeText={setName} onBlur={rename} onSubmitEditing={rename} returnKeyType="done" maxLength={60} style={{ height: 52, paddingHorizontal: 16, borderRadius: 14, backgroundColor: colors.card, fontFamily: fonts.medium, fontSize: 16, color: colors.text }} />
        <Row gap={8} style={{ paddingTop: 12 }}>
          <KeyPicker root={key.root} mode={key.mode} onPick={(root, mode) => updateProject(id, { key: keyName(root, mode) })} />
          <NumberChip title="Tempo" value={project.bpm} onChange={(bpm) => updateProject(id, { bpm })} min={40} max={240} show={(v) => `${v} BPM`} tap />
        </Row>
        <T v="label" style={{ paddingTop: 20, paddingBottom: 4 }}>SECTIONS</T>
        {project.sections.map((s) => (
          <Row key={s.name} style={{ height: 44, justifyContent: 'space-between' }}>
            <T>{s.name}</T>
            {project.sections.length > 1 ? <IconButton icon={X} size={18} label={`Remove ${s.name}`} onPress={() => removeSection(s.name)} /> : null}
          </Row>
        ))}
        <Row gap={8} style={{ paddingTop: 8 }}>
          <TextInput accessibilityLabel="New section" placeholder="New section" placeholderTextColor={colors.text3} value={newSection} onChangeText={setNewSection} onSubmitEditing={addSection} maxLength={20} style={{ flex: 1, minWidth: 0, height: 44, paddingHorizontal: 14, borderRadius: 12, backgroundColor: colors.card, fontFamily: fonts.regular, fontSize: 15, color: colors.text }} />
          <Button label="Add" compact variant="secondary" onPress={addSection} disabled={!newSection.trim()} />
        </Row>
        <Problem text={problem} style={{ marginHorizontal: 0 }} />
        <View style={{ paddingTop: 24, gap: 8 }}>
          {deleting ? (
            <>
              <T v="small" style={{ textAlign: 'center' }}>Delete this project? Its ideas are kept.</T>
              <Button
                label="Delete project"
                variant="danger"
                onPress={() => {
                  setEditing(false);
                  if (!deleteProject(id)) return;
                  if (router.canGoBack()) router.back();
                  else router.replace('/projects' as never);
                }}
              />
              <Button label="Keep it" variant="ghost" onPress={() => setDeleting(false)} />
            </>
          ) : (
            <Button label="Delete project" variant="ghost" icon={Trash2} onPress={() => setDeleting(true)} />
          )}
        </View>
      </Sheet>
    </Screen>
  );
}
