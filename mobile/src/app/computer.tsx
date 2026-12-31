// Links a computer, so projects and samples land in folders there and it can fetch audio for this phone.
import { Laptop, RefreshCw, Trash2 } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, View } from 'react-native';
import { NeedsServer, Problem } from '../components/sound';
import { Button, Card, IconButton, NavHeader, Row, Screen, T, Title } from '../components/ui';
import { checkServer, errorText, getAccount, hasToken, linkCode, unlink, useConnection, type Computer } from '../data/api';
import { useScheme } from '../scheme';
import { useSync } from '../sync';
import { colors } from '../theme';

export default function ComputerScreen() {
  useScheme();
  const { state } = useConnection();
  return (
    <Screen scroll>
      <NavHeader title="Your computer" />
      <Title title="Link your computer" sub="Your projects, samples and MIDI show up in your Music folder, ready for your DAW." style={{ paddingHorizontal: 20, paddingBottom: 16 }} />
      {state === 'on' ? <Computers /> : <NeedsServer feature="library" what="Linking" />}
    </Screen>
  );
}

function Computers() {
  const { computersChanged } = useSync();
  const [computers, setComputers] = useState<Computer[] | null>(null);
  const [code, setCode] = useState<{ text: string; until: number } | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const known = useRef<string[] | null>(null);

  const changed = useCallback(
    async (list: Computer[]) => {
      known.current = list.map((c) => c.id);
      setComputers(list);
      await computersChanged(list.length > 0);
      await checkServer(); // what a linked computer adds, like YouTube
    },
    [computersChanged],
  );
  const refresh = useCallback(async () => {
    try {
      const list = (await hasToken()) ? (await getAccount()).computers : [];
      if (known.current && list.some((c) => !known.current?.includes(c.id))) {
        setCode(null);
        await changed(list);
      } else {
        known.current = list.map((c) => c.id);
        setComputers(list);
      }
    } catch (e) {
      setComputers((c) => c ?? []);
      setProblem(errorText(e));
    }
  }, [changed]);

  // Often while a code waits to be typed in, now and then otherwise.
  useEffect(() => {
    const first = setTimeout(() => void refresh(), 0);
    const t = setInterval(() => {
      if (AppState.currentState === 'background') return;
      if (code && Date.now() > code.until) setCode(null);
      void refresh();
    }, code ? 3000 : 20_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [refresh, code]);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setProblem(null);
    try {
      await work();
    } catch (e) {
      setProblem(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const newCode = () =>
    run(async () => {
      const r = await linkCode();
      setCode({ text: r.code, until: Date.now() + r.minutes * 60_000 });
    });
  const remove = (id: string) =>
    run(async () => {
      await unlink(id);
      setRemoving(null);
      await changed((computers ?? []).filter((c) => c.id !== id));
    });

  if (!computers) return <ActivityIndicator color={colors.coral} style={{ paddingTop: 40 }} />;
  return (
    <View style={{ paddingHorizontal: 20, gap: 16 }}>
      {computers.map((c) => (
        <Card key={c.id} style={{ padding: 16, gap: 12 }}>
          <Row>
            <Laptop size={24} color={c.online ? colors.green : colors.text3} strokeWidth={1.75} />
            <View style={{ flex: 1, gap: 2 }}>
              <T v="bodyStrong" numberOfLines={1}>{c.name}</T>
              <T v="small">{c.online ? 'Connected' : 'Not running right now. Open DAWbot Sync on it.'}</T>
            </View>
            <IconButton icon={Trash2} label={`Unlink ${c.name}`} onPress={() => setRemoving(c.id)} />
          </Row>
          {removing === c.id ? (
            <>
              <T v="small">The folders already on that computer stay there. They stop updating.</T>
              <Button label="Unlink this computer" variant="danger" compact disabled={busy} onPress={() => void remove(c.id)} />
              <Button label="Keep it" variant="ghost" compact onPress={() => setRemoving(null)} />
            </>
          ) : null}
        </Card>
      ))}
      <Problem text={problem} style={{ marginHorizontal: 0 }} />
      {code ? (
        <Card style={{ padding: 20, gap: 12, alignItems: 'center' }}>
          <T v="small" style={{ textAlign: 'center' }}>Open DAWbot Sync on your computer and type this code.</T>
          <T v="title" style={{ letterSpacing: 3 }}>{code.text}</T>
          <Row>
            <ActivityIndicator color={colors.coral} />
            <T v="muted">Waiting for your computer. The code works for 10 minutes.</T>
          </Row>
        </Card>
      ) : (
        <Button label={computers.length ? 'Link another computer' : 'Get a code'} icon={computers.length ? RefreshCw : Laptop} variant={computers.length ? 'secondary' : 'primary'} disabled={busy} onPress={() => void newCode()} />
      )}
      <T v="muted">While DAWbot Sync is open, new ideas appear in Music, DAWbot, in a folder for each project. It can also fetch audio from YouTube for you.</T>
    </View>
  );
}
