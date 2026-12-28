import { useLocalSearchParams } from 'expo-router';
import { FolderX, Laptop, Target } from 'lucide-react-native';
import { Text, View } from 'react-native';
import { IDEA_ICONS } from '../../components/ideas';
import { Banner, EmptyState, IconTile, NavHeader, Pill, Row, Screen, SectionHeader, T } from '../../components/ui';
import { useStore } from '../../store';
import { colors, fonts } from '../../theme';
import { useScheme } from '../../scheme';

const WIDE = ['Verse', 'Hook', 'Verse 2', 'Drop'];

export default function ProjectDetail() {
  useScheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { projects, ideas } = useStore();
  const project = projects.find((p) => p.id === id);

  if (!project) {
    return (
      <Screen>
        <NavHeader />
        <EmptyState icon={FolderX} title="Project not found" body="It may have been removed from this phone." style={{ marginTop: 24 }} />
      </Screen>
    );
  }

  const projectIdeas = ideas.filter((i) => i.projectId === project.id);
  const sketched = project.sections.filter((s) => s.sketched).length;
  const next = project.sections.find((s) => !s.sketched);

  return (
    <Screen scroll>
      <NavHeader />
      <View style={{ paddingHorizontal: 20, gap: 4 }}>
        <T v="title" style={{ fontSize: 28 }}>{project.name}</T>
        <T v="small" style={{ color: colors.text3 }}>{[project.daw, `${project.bpm} BPM`, project.key].filter(Boolean).join(' · ')}</T>
      </View>
      <Banner icon={Laptop} tone="neutral" body="Saved on your phone. Opening projects in the DAWbot plugin is coming soon." style={{ marginHorizontal: 20, marginTop: 16, paddingVertical: 12 }} />

      <SectionHeader title="Song map" right={`${sketched} of ${project.sections.length} sections`} style={{ paddingHorizontal: 20, paddingTop: 24 }} />
      <Row gap={4} style={{ paddingHorizontal: 20, paddingTop: 12, alignItems: 'flex-start' }}>
        {project.sections.map((s) => (
          <View key={s.name} style={{ flex: WIDE.includes(s.name) ? 2 : 1, gap: 6 }}>
            <View style={{ height: 40, borderRadius: 8, backgroundColor: s.sketched ? colors.coral : 'transparent', borderWidth: s.sketched ? 0 : 1, borderStyle: 'dashed', borderColor: colors.off }} />
            <Text numberOfLines={1} style={{ fontFamily: fonts.regular, fontSize: 11, color: s.sketched ? colors.text : colors.text3 }}>{s.name}</Text>
          </View>
        ))}
      </Row>
      {next ? (
        <Banner icon={Target} tone="neutral" title={`Next: sketch the ${next.name}`} body="Hum a melody, build a chord loop or tap a beat for it." style={{ marginHorizontal: 20, marginTop: 16 }} />
      ) : null}

      <SectionHeader title="Ideas & notes" style={{ paddingHorizontal: 20, paddingTop: 20 }} />
      <View style={{ paddingHorizontal: 20, paddingTop: 4 }}>
        {projectIdeas.length === 0 ? <T v="small" style={{ paddingVertical: 12 }}>No ideas in this project yet.</T> : null}
        {projectIdeas.map((idea) => (
          <View key={idea.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.line }}>
            <IconTile icon={IDEA_ICONS[idea.kind]} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T v="bodyStrong">{idea.title}</T>
              <T v="muted" numberOfLines={1}>{idea.meta}</T>
            </View>
            {idea.section ? <Pill label={idea.section} /> : null}
          </View>
        ))}
      </View>
    </Screen>
  );
}
