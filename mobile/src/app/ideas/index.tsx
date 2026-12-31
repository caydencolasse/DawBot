import { Lightbulb } from 'lucide-react-native';
import { View } from 'react-native';
import { IDEA_ICONS, ideaLine } from '../../components/ideas';
import { EmptyState, ListRow, NavHeader, PageTitle, Screen, SectionLabel } from '../../components/ui';
import { useStore } from '../../store';
import { useScheme } from '../../scheme';

// Every saved idea. Opened from Home → Recent ideas → See all.
export default function Ideas() {
  useScheme();
  const { ideas, projects } = useStore();
  const projectName = (id: string | null) => projects.find((p) => p.id === id)?.name;
  const sorted = ideas.filter((i) => i.projectId);
  const unsorted = ideas.filter((i) => !i.projectId);

  return (
    <Screen scroll>
      <NavHeader />
      <PageTitle title="Ideas" sub="Catch it now, finish it in the studio." style={{ paddingTop: 0 }} />

      {ideas.length === 0 ? <EmptyState icon={Lightbulb} title="No ideas yet" body="Hum a melody, build a chord loop or make a sound from Home" style={{ marginTop: 24 }} /> : null}

      {sorted.length ? <SectionLabel title="In a project" /> : null}
      <View style={{ gap: 10 }}>
        {sorted.map((idea) => (
          <ListRow key={idea.id} icon={IDEA_ICONS[idea.kind]} title={idea.title} badge={projectName(idea.projectId)} sub={ideaLine(idea)} href={`/ideas/${idea.id}`} />
        ))}
      </View>

      {unsorted.length ? <SectionLabel title="Unsorted" /> : null}
      <View style={{ gap: 10 }}>
        {unsorted.map((idea) => (
          <ListRow key={idea.id} icon={IDEA_ICONS[idea.kind]} tone="neutral" title={idea.title} sub={ideaLine(idea)} href={`/ideas/${idea.id}`} />
        ))}
      </View>
    </Screen>
  );
}
