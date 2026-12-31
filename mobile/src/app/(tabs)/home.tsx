import { router } from 'expo-router';
import { AudioLines, Check, Folder, FolderPlus, LayoutGrid, Laptop, Lightbulb, Mic, PenLine, Piano, Play, Plus, Sparkles, type LucideIcon } from 'lucide-react-native';
import { Linking, Pressable, Text, View } from 'react-native';
import { dawById } from '../../assets';
import { IDEA_ICONS, ideaLine } from '../../components/ideas';
import { Avatar, DawIcon, EmptyState, ListRow, PageTitle, Screen, SectionLabel, T } from '../../components/ui';
import { PLUGIN_URL } from '../../config';
import { LESSONS, lessonStates } from '../../data/lessons';
import { useScheme } from '../../scheme';
import { useStore } from '../../store';
import { colors, fonts } from '../../theme';

const CAPTURE: { label: string; icon: LucideIcon; href: string }[] = [
  { label: 'Hum', icon: Mic, href: '/ideas/record' },
  { label: 'Chords', icon: Piano, href: '/ideas/chords' },
  { label: 'Beat', icon: LayoutGrid, href: '/ideas/beat' },
  { label: 'Note', icon: PenLine, href: '/ideas/note' },
];

export default function Home() {
  useScheme();
  const { name, daw, ideas, projects, completed } = useStore();
  const states = lessonStates(completed);
  const next = LESSONS.find((_, i) => states[i] === 'current');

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
        <ListRow icon={Play} tone="dark" title={completed.length ? 'Continue learning' : 'Start your first lesson'} sub={`${next.title} · about ${next.minutes} min`} href={`/lesson/start?id=${next.id}`} />
      ) : (
        <ListRow icon={Check} tone="neutral" title="You finished Unit 1" sub="Practice any lesson again" href="/learn" />
      )}

      <SectionLabel title="Capture an idea" />
      <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 20 }}>
        {CAPTURE.map((c) => (
          <Pressable
            key={c.label}
            accessibilityRole="button"
            accessibilityLabel={`New ${c.label.toLowerCase()} idea`}
            onPress={() => router.push(c.href as never)}
            style={({ pressed }) => ({ flex: 1, height: 84, borderRadius: 18, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', gap: 6, opacity: pressed ? 0.7 : 1 })}
          >
            <c.icon size={24} color={colors.coral} strokeWidth={2} />
            <Text style={{ fontFamily: fonts.semibold, fontSize: 13, color: colors.text }}>{c.label}</Text>
          </Pressable>
        ))}
      </View>

      <View style={{ gap: 10, paddingTop: 10 }}>
        <ListRow icon={Sparkles} title="Create with AI" sub="Loops, sounds and MIDI from a description" href="/create" />
        <ListRow icon={AudioLines} title="Find a sample" sub="Free sounds to use in your music" href="/samples" />
      </View>

      <SectionLabel title="Recent ideas" action={ideas.length ? 'See all' : undefined} href="/ideas" />
      {ideas.length ? (
        <View style={{ gap: 10 }}>
          {ideas.slice(0, 3).map((idea) => (
            <ListRow key={idea.id} icon={IDEA_ICONS[idea.kind]} title={idea.title} sub={ideaLine(idea)} href={`/ideas/${idea.id}`} />
          ))}
        </View>
      ) : (
        <EmptyState icon={Lightbulb} title="No ideas yet" body="Hum a melody, build a chord loop or make a sound. They show up here." />
      )}

      <SectionLabel title="Projects" action={projects.length ? 'See all' : undefined} href="/projects" />
      <View style={{ gap: 10 }}>
        {projects.slice(0, 3).map((p) => (
          <ListRow key={p.id} icon={Folder} tone="neutral" title={p.name} sub={`${p.bpm} BPM · ${p.key}`} href={`/projects/${p.id}`} />
        ))}
        <ListRow icon={projects.length ? Plus : FolderPlus} tone="neutral" title="New project" sub="Plan a song and collect ideas for it" href="/projects/new" />
      </View>
    </Screen>
  );
}
