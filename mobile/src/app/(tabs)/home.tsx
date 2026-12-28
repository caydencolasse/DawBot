import { router } from 'expo-router';
import { Check, Folder, FolderPlus, LayoutGrid, Laptop, Lightbulb, Mic, PenLine, Piano, Play, Plus, type LucideIcon } from 'lucide-react-native';
import { Linking, Pressable, Text, View } from 'react-native';
import { dawById } from '../../assets';
import { IDEA_ICONS } from '../../components/ideas';
import { Avatar, DawIcon, EmptyState, ListRow, PageTitle, Screen, SectionLabel, T } from '../../components/ui';
import { PLUGIN_URL } from '../../config';
import { CURRENT_LESSON, PATH, lessonStates } from '../../data/lessons';
import { useScheme } from '../../scheme';
import { useStore, type Project } from '../../store';
import { colors, fonts } from '../../theme';

const CAPTURE: { label: string; icon: LucideIcon; href: string | null }[] = [
  // TODO(audio): turn on when recording and hum-to-MIDI ship.
  { label: 'Hum', icon: Mic, href: null },
  { label: 'Chords', icon: Piano, href: '/ideas/chords' },
  { label: 'Beat', icon: LayoutGrid, href: '/ideas/beat' },
  { label: 'Note', icon: PenLine, href: '/ideas/note' },
];

const STATUS: Record<Project['status'], string> = { synced: 'Synced', studio: 'In studio', phone: 'On phone' };

export default function Home() {
  useScheme();
  const { name, daw, ideas, projects, completed } = useStore();
  const states = lessonStates(completed);
  const next = PATH.find((_, i) => states[i] === 'current');

  return (
    <Screen scroll tabs>
      <PageTitle title={name ? `Hi, ${name}` : 'Home'} right={<Avatar initial={(name[0] ?? 'D').toUpperCase()} href="/profile" />} />

      <SectionLabel title="Your studio" action="Help" href="/settings" />
      <View style={{ marginHorizontal: 20, padding: 16, borderRadius: 18, backgroundColor: colors.card, gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          {daw === 'unsure' ? <Laptop size={28} color={colors.text2} strokeWidth={1.75} /> : <DawIcon id={daw} size={36} />}
          <View style={{ flex: 1 }}>
            <T v="bodyStrong" style={{ fontSize: 16 }}>{daw === 'unsure' ? 'No DAW chosen yet' : dawById(daw).name}</T>
            <T v="small">DAWbot plugin not linked yet</T>
          </View>
          <View accessibilityLabel="Not linked" style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.off }} />
        </View>
        <T v="small">Get hands-on help inside your DAW with the plugin (VST3 / AU).</T>
        <Text accessibilityRole="link" onPress={() => Linking.openURL(PLUGIN_URL)} style={{ fontFamily: fonts.semibold, fontSize: 15, color: colors.coralText }}>
          Get the plugin at dawbot.ai
        </Text>
      </View>

      <View style={{ height: 12 }} />
      {next ? (
        <ListRow icon={Play} tone="dark" title={completed.length ? 'Continue learning' : 'Start your first lesson'} sub={`${next.title} · ${CURRENT_LESSON.minutes} min`} href="/lesson/start" />
      ) : (
        <ListRow icon={Check} tone="neutral" title="You're all caught up" sub="New lessons are on the way" href="/learn" />
      )}

      <SectionLabel title="Capture an idea" />
      <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 20 }}>
        {CAPTURE.map((c) => (
          <Pressable
            key={c.label}
            accessibilityRole="button"
            accessibilityLabel={c.href ? `New ${c.label.toLowerCase()} idea` : `${c.label}, coming soon`}
            accessibilityState={{ disabled: !c.href }}
            disabled={!c.href}
            onPress={() => c.href && router.push(c.href as never)}
            style={({ pressed }) => ({ flex: 1, height: 84, borderRadius: 18, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', gap: 6, opacity: pressed ? 0.7 : 1 })}
          >
            <c.icon size={24} color={c.href ? colors.coral : colors.text3} strokeWidth={2} />
            <Text style={{ fontFamily: fonts.semibold, fontSize: 13, color: c.href ? colors.text : colors.text3 }}>{c.label}</Text>
            {c.href ? null : <Text style={{ fontFamily: fonts.medium, fontSize: 11, color: colors.text3, marginTop: -4 }}>Soon</Text>}
          </Pressable>
        ))}
      </View>

      <SectionLabel title="Recent ideas" action={ideas.length ? 'See all' : undefined} href="/ideas" />
      {ideas.length ? (
        <View style={{ gap: 10 }}>
          {ideas.slice(0, 3).map((idea) => (
            <ListRow key={idea.id} icon={IDEA_ICONS[idea.kind]} title={idea.title} sub={idea.meta} />
          ))}
        </View>
      ) : (
        <EmptyState icon={Lightbulb} title="No ideas yet" body="Build a chord loop, tap out a beat or jot a note. They show up here." />
      )}

      <SectionLabel title="Projects" action={projects.length ? 'See all' : undefined} href="/projects" />
      <View style={{ gap: 10 }}>
        {projects.slice(0, 3).map((p) => (
          <ListRow key={p.id} icon={Folder} tone="neutral" title={p.name} badge={STATUS[p.status]} sub={`${p.bpm} BPM · ${p.key}`} href={`/projects/${p.id}`} />
        ))}
        <ListRow icon={projects.length ? Plus : FolderPlus} tone="neutral" title="New project" sub="Plan a song and collect ideas for it" href="/projects/new" />
      </View>
    </Screen>
  );
}
