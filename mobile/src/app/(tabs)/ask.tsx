import { ArrowUp, Laptop, Plug } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View, type ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { dawById, dawName, images } from '../../assets';
import { Banner, Chip, DawPill, Row, T } from '../../components/ui';
import { checkServer, useConnection } from '../../data/api';
import { askCoach, type ChatTurn } from '../../data/coach';
import { useScheme } from '../../scheme';
import { useStore } from '../../store';
import { TAB_BAR_SPACE, colors, fonts } from '../../theme';

type Message = { role: 'user'; text: string } | { role: 'bot'; text: string; steps?: string[]; failed?: boolean };

const STARTERS = ['Why do minor chords sound sad?', 'How do I make my kick punchier?', 'What is sidechain compression?'];

// The phone answers theory, sound and technique questions. Hands-on DAW help lives in the plugin.
export default function Ask() {
  useScheme();
  const { daw } = useStore();
  const { state, has } = useConnection();
  const chatEnabled = has('coach');
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);
  const toEnd = () => setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);

  const send = async (text: string) => {
    const question = text.trim();
    if (!question || busy || !chatEnabled) return;
    const history: ChatTurn[] = messages.filter((m) => !(m.role === 'bot' && m.failed)).map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', text: m.text }));
    setMessages((m) => [...m, { role: 'user', text: question }]);
    setDraft('');
    setBusy(true);
    toEnd();
    try {
      const reply = await askCoach(question, dawName(daw), history);
      setMessages((m) => [...m, { role: 'bot', text: reply.answer, steps: reply.steps }]);
    } catch (e) {
      setMessages((m) => [...m, { role: 'bot', text: e instanceof Error ? e.message : 'Something went wrong. Try again.', failed: true }]);
    } finally {
      setBusy(false);
      toEnd();
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Row style={{ paddingHorizontal: 20, paddingTop: 28, justifyContent: 'space-between' }}>
          <T v="large" accessibilityRole="header">DAWbot</T>
          {daw !== 'unsure' ? <DawPill id={daw} label={dawById(daw).name} /> : null}
        </Row>
        {chatEnabled ? (
          <Banner icon={Laptop} tone="neutral" body="For hands-on help inside your DAW, ask the plugin" style={{ marginHorizontal: 20, marginTop: 12, paddingVertical: 10 }} />
        ) : (
          <Banner
            icon={Plug}
            title={state === 'checking' ? 'Connecting' : state === 'offline' ? "Can't reach DAWbot" : "Chat isn't switched on yet"}
            body={state === 'checking' ? 'One moment.' : state === 'offline' ? 'Check your internet connection and try again.' : 'Everything else in the app still works.'}
            style={{ marginHorizontal: 20, marginTop: 12 }}
          >
            {state === 'offline' ? (
              <Text accessibilityRole="button" onPress={() => void checkServer()} style={{ marginTop: 6, fontFamily: fonts.semibold, fontSize: 14, color: colors.coralText }}>
                Try again
              </Text>
            ) : null}
          </Banner>
        )}
        <ScrollView ref={scroll} contentContainerStyle={{ padding: 20, gap: 16, flexGrow: 1 }} keyboardShouldPersistTaps="handled">
          {messages.length === 0 ? (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, paddingVertical: 24 }}>
              <Image source={images.logo} style={{ width: 56, height: 56 }} accessibilityIgnoresInvertColors />
              <T v="section" style={{ textAlign: 'center' }}>Ask me anything about making music</T>
              <T v="small" style={{ textAlign: 'center' }}>Theory, sound design, mixing or how something works in {dawName(daw)}.</T>
              <View style={{ gap: 8, alignItems: 'center', paddingTop: 6 }}>
                {STARTERS.map((s) => (
                  <Chip key={s} small label={s} onPress={chatEnabled ? () => send(s) : undefined} />
                ))}
              </View>
            </View>
          ) : null}
          {messages.map((m, i) =>
            m.role === 'user' ? (
              <View key={i} style={{ alignSelf: 'flex-end', maxWidth: '80%', paddingHorizontal: 14, paddingVertical: 12, borderRadius: 16, borderBottomRightRadius: 4, backgroundColor: colors.raised }}>
                <T>{m.text}</T>
              </View>
            ) : (
              <View key={i} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
                <Image source={images.logo} style={{ width: 28, height: 28, marginTop: 2 }} accessibilityIgnoresInvertColors />
                <View style={{ flex: 1, gap: 10 }}>
                  <T style={{ lineHeight: 23, color: m.failed ? colors.red : colors.text }}>{m.text}</T>
                  {m.steps?.map((step, n) => (
                    <Row key={n} gap={10} style={{ alignItems: 'flex-start' }}>
                      <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center', marginTop: 1 }}>
                        <Text style={{ fontFamily: fonts.semibold, fontSize: 12, color: colors.text }}>{n + 1}</Text>
                      </View>
                      <T style={{ flex: 1 }}>{step}</T>
                    </Row>
                  ))}
                </View>
              </View>
            ),
          )}
          {busy ? (
            <Row gap={10}>
              <ActivityIndicator color={colors.coral} />
              <T v="small">DAWbot is thinking…</T>
            </Row>
          ) : null}
        </ScrollView>
        <View style={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: TAB_BAR_SPACE - 16 }}>
          <View style={{ height: 52, paddingLeft: 16, paddingRight: 6, borderRadius: 16, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.lineStrong, flexDirection: 'row', alignItems: 'center', gap: 8, opacity: chatEnabled ? 1 : 0.5 }}>
            <TextInput
              accessibilityLabel="Ask DAWbot"
              editable={chatEnabled}
              placeholder="Ask about theory, sounds or your DAW"
              placeholderTextColor={colors.text3}
              value={draft}
              onChangeText={setDraft}
              onSubmitEditing={() => send(draft)}
              returnKeyType="send"
              style={{ flex: 1, fontFamily: fonts.regular, fontSize: 15, color: colors.text }}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Send"
              accessibilityState={{ disabled: !chatEnabled || busy || !draft.trim() }}
              disabled={!chatEnabled || busy || !draft.trim()}
              onPress={() => send(draft)}
              style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: draft.trim() && !busy ? colors.coral : colors.raised, alignItems: 'center', justifyContent: 'center' }}
            >
              <ArrowUp size={20} color={draft.trim() && !busy ? colors.onCoral : colors.text3} strokeWidth={2} />
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
