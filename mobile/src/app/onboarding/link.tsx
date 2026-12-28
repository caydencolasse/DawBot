import { router } from 'expo-router';
import { Download } from 'lucide-react-native';
import { Linking, Text, View } from 'react-native';
import { Banner, Button, Card, NavHeader, Row, Screen, T, Title } from '../../components/ui';
import { useScheme } from '../../scheme';
import { useStore } from '../../store';
import { PLUGIN_URL } from '../../config';
import { colors, fonts } from '../../theme';

const STEPS = ['Get the DAWbot plugin (VST3 / AU) for macOS or Windows', 'Put DAWbot on any track in your DAW', 'Ask it anything while you produce'];

// TODO(sync): pair phone and plugin with a code from the DAWbot API once linking ships.
export default function GetPlugin() {
  useScheme();
  const { finishOnboarding } = useStore();
  const done = () => {
    finishOnboarding();
    router.replace('/home' as never);
  };

  return (
    <Screen scroll footer={<Button label="Start learning" onPress={done} />}>
      <NavHeader />
      <Title title="Add DAWbot to your studio" sub="Learn here on your phone, then get hands-on help inside your DAW with the plugin" style={{ paddingHorizontal: 20 }} />
      <Card style={{ margin: 20, marginTop: 24, padding: 20, gap: 16 }}>
        {STEPS.map((s, i) => (
          <Row key={s}>
            <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ fontFamily: fonts.semibold, fontSize: 13, color: colors.text }}>{i + 1}</Text>
            </View>
            <T style={{ flex: 1 }}>{s}</T>
          </Row>
        ))}
      </Card>
      <Banner icon={Download} title="Get the plugin" body="Free for one month. Download it on your computer from dawbot.ai" style={{ marginHorizontal: 20 }}>
        <Text accessibilityRole="link" onPress={() => Linking.openURL(PLUGIN_URL)} style={{ marginTop: 6, fontFamily: fonts.semibold, fontSize: 14, color: colors.coralText }}>
          Open dawbot.ai
        </Text>
      </Banner>
      <T v="muted" style={{ paddingHorizontal: 24, paddingTop: 12 }}>Linking your phone to the plugin is coming soon. You can do this later from Home.</T>
    </Screen>
  );
}
