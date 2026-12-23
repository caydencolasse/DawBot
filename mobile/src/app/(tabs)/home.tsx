import { Folder, LayoutGrid, Mic, PenLine, Piano, Play, Plus, type LucideIcon } from 'lucide-react-native';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { IDEA_ICONS, IDEA_ROUTES } from '../../components/ideas';
import { Avatar, DawIcon, ListRow, PageTitle, Screen, SectionLabel, T } from '../../components/ui';
import { CURRENT_LESSON } from '../../data/lessons';
import { useStore, type Project } from '../../store';
import { colors, fonts } from '../../theme';
import { useScheme } from '../../scheme';

const CAPTURE: { label: string; icon: LucideIcon; href: string }[] = [
  { label: 'Hum', icon: Mic, href: '/ideas/record' },
  { label: 'Chords', icon: Piano, href: '/ideas/chords' },
  { label: 'Beat', icon: LayoutGrid, href: '/ideas/beat' },
  { label: 'Note', icon: PenLine, href: '/ideas/record' },
];

const STATUS: Record<Project['status'], string> = { synced: 'Synced', studio: 'In studio', phone: 'On phone' };

export default function Home() {
  useScheme();
  const { ideas, projects } = useStore();

  return (
    <Screen scroll tabs>
      <PageTitle title="Home" right={<Avatar href="/profile" />} />

      <SectionLabel title="Your studio" action="Help" href="/settings" />
      <View style={{ marginHorizontal: 20, padding: 16, borderRadius: 18, backgroundColor: colors.card, gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <DawIcon id="ableton" size={36} />
          <View style={{ flex: 1 }}>
            <T v="bodyStrong" style={{ fontSize: 16 }}>MacBook Pro · Ableton Live 12</T>
            <T v="small">DAWbot plugin · VST3 and AU</T>
          </View>
          <View accessibilityLabel="Connected" style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.green }} />
        </View>
        <T v="small">Ideas you save to a project show up in the plugin automatically.</T>
      </View>

      <View style={{ height: 12 }} />
      <ListRow icon={Play} title="Continue learning" sub={`${CURRENT_LESSON.title} · ${CURRENT_LESSON.minutes} min`} href="/lesson/start" tone="dark" />

      <SectionLabel title="Capture an idea" />
      <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 20 }}>
        {CAPTURE.map((c) => (
          <Pressable
            key={c.label}
            accessibilityRole="button"
            accessibilityLabel={`New ${c.label.toLowerCase()} idea`}
            onPress={() => router.push(c.href as never)}
            style={({ pressed }) => ({ flex: 1, height: 84, borderRadius: 18, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', gap: 8, opacity: pressed ? 0.7 : 1 })}
          >
            <c.icon size={24} color={colors.coral} strokeWidth={2} />
            <Text style={{ fontFamily: fonts.semibold, fontSize: 13, color: colors.text }}>{c.label}</Text>
          </Pressable>
        ))}
      </View>

      <SectionLabel title="Recent ideas" action="See all" href="/ideas" />
      <View style={{ gap: 10 }}>
        {ideas.slice(0, 3).map((idea) => (
          <ListRow key={idea.id} icon={IDEA_ICONS[idea.kind]} title={idea.title} sub={idea.meta} href={IDEA_ROUTES[idea.kind]} />
        ))}
      </View>

      <SectionLabel title="Projects" action="See all" href="/projects" />
      <View style={{ gap: 10 }}>
        {projects.map((p) => (
          <ListRow key={p.id} icon={Folder} tone="neutral" title={p.name} badge={STATUS[p.status]} sub={`${p.bpm} BPM · ${p.key}`} href={`/projects/${p.id}`} />
        ))}
        <ListRow icon={Plus} tone="neutral" title="New project" sub="Start a song map for an idea" href="/projects/new" />
      </View>
    </Screen>
  );
}
