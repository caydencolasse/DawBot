import { router, useLocalSearchParams } from 'expo-router';
import { CloudCheck, CloudOff, LogOut, RefreshCw, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, TextInput, View } from 'react-native';
import { NeedsServer, Problem } from '../components/sound';
import { Button, Card, NavHeader, Row, Screen, T, Title } from '../components/ui';
import { errorText, sendCode, useConnection } from '../data/api';
import { useScheme } from '../scheme';
import { useStore } from '../store';
import { useSync } from '../sync';
import { colors, fonts } from '../theme';

function when(at: number | null) {
  if (!at) return 'Not backed up yet';
  const minutes = Math.round((Date.now() - at) / 60_000);
  if (minutes < 1) return 'Backed up just now';
  if (minutes < 60) return `Backed up ${minutes} min ago`;
  const d = new Date(at);
  return `Backed up ${d.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
}

export default function Account() {
  useScheme();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const { email } = useSync();
  return (
    <Screen scroll>
      <NavHeader title="Account" />
      {email && from === 'onboarding' ? <Welcome /> : email ? <SignedIn email={email} /> : <SignIn />}
    </Screen>
  );
}

// Someone back on a new phone: straight home if their backup had everything, or on with setting up if it was empty.
function Welcome() {
  const { onboarded, name } = useStore();
  const { status, problem, syncNow } = useSync();
  if (status === 'syncing')
    return (
      <View style={{ alignItems: 'center', gap: 16, paddingTop: 80 }}>
        <ActivityIndicator color={colors.coral} />
        <T v="sub">Getting your music back…</T>
      </View>
    );
  return (
    <View style={{ gap: 16, paddingTop: 8 }}>
      <Title title={onboarded ? `Welcome back${name ? `, ${name}` : ''}` : "You're signed in"} sub={onboarded ? 'Your ideas, projects and progress are on this phone.' : "Your account has no backup yet. Let's set DAWbot up."} style={{ paddingHorizontal: 20 }} />
      <Problem text={problem} style={{ marginTop: 0 }} />
      <View style={{ paddingHorizontal: 20, gap: 8 }}>
        {problem ? <Button label="Try again" onPress={() => void syncNow()} /> : null}
        <Button label="Continue" variant={problem ? 'ghost' : 'primary'} onPress={() => router.replace((onboarded ? '/home' : '/onboarding/daw') as never)} />
      </View>
    </View>
  );
}

function SignIn() {
  const { verify } = useSync();
  const { has } = useConnection();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const field = { height: 56, paddingHorizontal: 16, borderRadius: 14, backgroundColor: colors.card, fontFamily: fonts.medium, fontSize: 17, color: colors.text } as const;

  const run = async (work: () => Promise<unknown>) => {
    if (busy) return;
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
  const send = () =>
    run(async () => {
      await sendCode(email.trim());
      setCode('');
      setSent(true);
    });
  const enter = () => run(() => verify(email.trim(), code));

  return (
    <View style={{ gap: 16, paddingTop: 8 }}>
      <Title
        title={sent ? 'Check your email' : 'Back up your music'}
        sub={sent ? `We sent a 6-digit code to ${email.trim()}` : 'Sign in with your email to keep your ideas, projects and progress safe, and to use them on another phone. No password needed.'}
        style={{ paddingHorizontal: 20 }}
      />
      <NeedsServer feature="email" what="Backing up" style={{ marginTop: 0 }} />
      <View style={{ paddingHorizontal: 20, gap: 12 }}>
        {sent ? (
          <>
            <TextInput accessibilityLabel="6-digit code" placeholder="000000" placeholderTextColor={colors.text3} value={code} onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 6))} onSubmitEditing={() => code.length === 6 && void enter()} keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" autoFocus style={[field, { fontSize: 24, letterSpacing: 8 }]} />
            <Button label={busy ? 'Signing in…' : 'Sign in'} disabled={busy || code.length !== 6} onPress={() => void enter()} />
            <Button label="Use another email" variant="ghost" onPress={() => setSent(false)} />
          </>
        ) : (
          <>
            <TextInput accessibilityLabel="Email" placeholder="you@example.com" placeholderTextColor={colors.text3} value={email} onChangeText={setEmail} onSubmitEditing={() => email.trim() && void send()} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="emailAddress" maxLength={254} editable={has('email')} style={field} />
            <Button label={busy ? 'Sending…' : 'Email me a code'} disabled={busy || !has('email') || !/^\S+@\S+\.\S+$/.test(email.trim())} onPress={() => void send()} />
          </>
        )}
      </View>
      <Problem text={problem} style={{ marginTop: 0 }} />
    </View>
  );
}

function SignedIn({ email }: { email: string }) {
  const { status, problem, lastSync, syncNow, signOut, deleteAccount } = useSync();
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setFailed(null);
    try {
      await work();
    } catch (e) {
      setFailed(errorText(e));
      setBusy(false);
    }
  };
  const Icon = status === 'problem' ? CloudOff : CloudCheck;
  return (
    <View style={{ paddingHorizontal: 20, paddingTop: 8, gap: 12 }}>
      <Card style={{ padding: 16, gap: 14 }}>
        <Row>
          {status === 'syncing' ? <ActivityIndicator color={colors.coral} /> : <Icon size={24} color={status === 'problem' ? colors.red : colors.green} strokeWidth={1.75} />}
          <View style={{ flex: 1, gap: 2 }}>
            <T v="bodyStrong" numberOfLines={1}>{email}</T>
            <T v="small">{status === 'syncing' ? 'Backing up…' : when(lastSync)}</T>
          </View>
        </Row>
        {problem ? <T v="small" style={{ color: colors.red }}>{problem}</T> : null}
        <Button label="Sync now" icon={RefreshCw} variant="secondary" compact disabled={status === 'syncing'} onPress={() => void syncNow()} />
      </Card>
      <T v="muted">DAWbot backs up by itself a moment after each change.</T>
      <Problem text={failed} style={{ marginHorizontal: 0 }} />
      <View style={{ paddingTop: 16, gap: 8 }}>
        {deleting ? (
          <>
            <T v="small" style={{ textAlign: 'center' }}>This deletes your account and its backup for good. What is on this phone stays on this phone.</T>
            <Button label="Delete my account" variant="danger" disabled={busy} onPress={() => void run(deleteAccount)} />
            <Button label="Keep it" variant="ghost" onPress={() => setDeleting(false)} />
          </>
        ) : (
          <>
            <Button label="Sign out" variant="secondary" icon={LogOut} disabled={busy} onPress={() => void run(signOut)} />
            <Button label="Delete account" variant="ghost" icon={Trash2} onPress={() => setDeleting(true)} />
          </>
        )}
      </View>
    </View>
  );
}
