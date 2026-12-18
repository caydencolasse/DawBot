import { TriangleAlert } from 'lucide-react-native';
import { useLayoutEffect, useRef, type ComponentRef, type ReactNode } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PENDING_MESSAGE, storageMessage } from '../data/storageMessages';
import { useStore } from '../store';
import { colors, fonts } from '../theme';
import { Banner, Button, Row } from './ui';

// Shown above every screen while storage needs attention.
export function StorageNotice() {
  const { storage, retrySave, dismissStorageNotice } = useStore();
  const insets = useSafeAreaInsets();
  const message = storageMessage(storage);
  if (!message) return null;
  return (
    <View accessibilityRole="alert" style={{ backgroundColor: colors.bg, paddingTop: insets.top + 8, paddingHorizontal: 12, paddingBottom: 8 }}>
      <Banner icon={TriangleAlert} title={message.title} body={message.body}>
        {message.retry || message.dismissable ? (
          <Row gap={8} style={{ marginTop: 8 }}>
            {message.retry ? <Button label="Try again" variant="secondary" compact onPress={retrySave} /> : null}
            {message.dismissable ? <Button label="OK" variant="secondary" compact onPress={dismissStorageNotice} /> : null}
          </Row>
        ) : null}
      </Banner>
    </View>
  );
}

// While a web tab waits to learn whether it may save, everything underneath is out of reach: on web the
// content is `inert` (no focus, no clicks, no key activation, hidden from screen readers); on iOS and Android
// it takes no touches and is hidden from VoiceOver and TalkBack. Focus returns to where it was afterwards.
export function PendingGate({ children }: { children: ReactNode }) {
  const { storage } = useStore();
  const pending = storage.kind === 'waiting';
  const content = useRef<ComponentRef<typeof View>>(null);
  const lastFocus = useRef<Element | null>(null);
  useLayoutEffect(() => {
    if (Platform.OS !== 'web') return;
    const node = content.current as unknown as HTMLElement | null;
    if (!node) return;
    if (pending) {
      lastFocus.current = document.activeElement;
      node.inert = true;
      return;
    }
    node.inert = false;
    const previous = lastFocus.current as HTMLElement | null;
    lastFocus.current = null;
    if (previous && previous !== document.body && previous.isConnected) previous.focus();
  }, [pending]);
  return (
    <View style={{ flex: 1 }}>
      <View
        ref={content}
        style={{ flex: 1 }}
        pointerEvents={pending ? 'none' : 'auto'}
        accessibilityElementsHidden={pending}
        importantForAccessibility={pending ? 'no-hide-descendants' : 'auto'}
      >
        {children}
      </View>
      {pending ? <PendingOverlay /> : null}
    </View>
  );
}

function PendingOverlay() {
  const overlay = useRef<ComponentRef<typeof View>>(null);
  useLayoutEffect(() => {
    if (Platform.OS === 'web') (overlay.current as unknown as HTMLElement | null)?.focus();
  }, []);
  return (
    <View
      ref={overlay}
      focusable
      accessibilityViewIsModal
      accessibilityLiveRegion="polite"
      aria-live="polite"
      accessibilityRole="progressbar"
      accessibilityLabel={PENDING_MESSAGE}
      style={[StyleSheet.absoluteFill, { zIndex: 1000, backgroundColor: 'rgba(22,22,24,0.72)', alignItems: 'center', justifyContent: 'center', gap: 12 }]}
    >
      <ActivityIndicator color={colors.text} />
      <Text style={{ fontFamily: fonts.medium, fontSize: 15, color: colors.text }}>{PENDING_MESSAGE}</Text>
    </View>
  );
}
