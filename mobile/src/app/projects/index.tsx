import { Folder, FolderOpen, Plus, Search } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { Chip, EmptyState, IconButton, ListRow, NavHeader, PageTitle, Screen } from '../../components/ui';
import { useStore, type Project } from '../../store';
import { colors, fonts } from '../../theme';
import { useScheme } from '../../scheme';

const FILTERS = ['All', 'In progress', 'In studio', 'Finished'] as const;
const STATUS: Record<Project['status'], string> = { synced: 'Synced', studio: 'In studio', phone: 'On phone' };

// Every project. Opened from Home → Projects → See all.
export default function Projects() {
  useScheme();
  const { projects, ideas } = useStore();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('All');
  const [query, setQuery] = useState('');

  const visible = projects.filter((p) => {
    if (query && !p.name.toLowerCase().includes(query.toLowerCase())) return false;
    if (filter === 'In studio') return p.status !== 'phone';
    if (filter === 'In progress') return p.sections.some((s) => !s.sketched);
    if (filter === 'Finished') return p.sections.every((s) => s.sketched);
    return true;
  });

  return (
    <Screen scroll>
      <NavHeader right={<IconButton icon={Plus} label="New project" href="/projects/new" />} />
      <PageTitle title="Projects" style={{ paddingTop: 0 }} />
      <View style={{ marginHorizontal: 20, marginTop: 20, height: 44, paddingHorizontal: 14, borderRadius: 12, backgroundColor: colors.card, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Search size={18} color={colors.text3} strokeWidth={1.75} />
        <TextInput accessibilityLabel="Search projects" placeholder="Search projects" placeholderTextColor={colors.text3} value={query} onChangeText={setQuery} style={{ flex: 1, fontFamily: fonts.regular, fontSize: 15, color: colors.text }} />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16, gap: 8 }}>
        {FILTERS.map((f) => (
          <Chip key={f} label={f} on={filter === f} onPress={() => setFilter(f)} small />
        ))}
      </ScrollView>
      <View style={{ gap: 10 }}>
        {visible.map((p) => {
          const done = p.sections.filter((s) => s.sketched).length;
          const count = ideas.filter((i) => i.projectId === p.id).length;
          return (
            <ListRow
              key={p.id}
              icon={Folder}
              tone={p.status === 'phone' ? 'neutral' : 'coral'}
              title={p.name}
              badge={STATUS[p.status]}
              sub={`${p.bpm} BPM · ${p.key} · ${done} of ${p.sections.length} sections · ${count} ${count === 1 ? 'idea' : 'ideas'}`}
              href={`/projects/${p.id}`}
            />
          );
        })}
        {visible.length === 0 ? <EmptyState icon={FolderOpen} title="No projects match" body="Try another filter or search" /> : null}
      </View>
    </Screen>
  );
}
