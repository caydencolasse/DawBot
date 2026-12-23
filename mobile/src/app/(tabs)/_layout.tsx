import { Tabs } from 'expo-router';
import { BookOpen, Bot, House, User, type LucideIcon } from 'lucide-react-native';
import { FloatingTabBar } from '../../components/TabBar';
import { useScheme } from '../../scheme';
import { colors } from '../../theme';

const icon = (Icon: LucideIcon) =>
  function TabIcon({ color, focused }: { color: string; focused: boolean }) {
    return <Icon size={24} color={color} strokeWidth={focused ? 2.25 : 1.9} />;
  };

export default function TabsLayout() {
  useScheme();
  return (
    <Tabs
      tabBar={(props) => <FloatingTabBar {...(props as unknown as Parameters<typeof FloatingTabBar>[0])} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }}
    >
      <Tabs.Screen name="home" options={{ title: 'Home', tabBarIcon: icon(House) }} />
      <Tabs.Screen name="learn" options={{ title: 'Learn', tabBarIcon: icon(BookOpen) }} />
      <Tabs.Screen name="ask" options={{ title: 'DAWbot', tabBarIcon: icon(Bot) }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: icon(User) }} />
    </Tabs>
  );
}
