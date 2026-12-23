import { Archive, ChevronRight, RefreshCw, TriangleAlert } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { Banner, Button, Card, NavHeader, Screen, T } from '../components/ui';
import { describeKeptKey, KEPT_PREFIX, KEPT_PREVIEW_LIMIT, listKeptCopyKeys, readKeptCopy } from '../data/persist';
import { deviceStorage } from '../store';
import { colors, radius } from '../theme';
import { useScheme } from '../scheme';

const mono = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'ui-monospace, Menlo, monospace' });

function label(key: string) {
  const d = describeKeptKey(key);
  if (d.kind === 'content') return { title: `Copy ${d.hash.slice(0, 8)}`, sub: 'Kept when saved data couldn’t be loaded' };
  if (d.kind === 'time') return { title: `Copy from ${new Date(d.at).toLocaleString()}`, sub: 'Kept by an earlier version' };
  return { title: key.slice(KEPT_PREFIX.length), sub: 'Kept copy' };
}

// Read-only: lists kept copies and shows one on request. Never restores, changes, deletes, copies or sends them.
export default function KeptCopies() {
  useScheme();
  const [refresh, setRefresh] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `refresh` re-reads the list on request
  const listing = useMemo(() => listKeptCopyKeys(deviceStorage), [refresh]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `refresh` re-reads the selected copy on request
  const detail = useMemo(() => (selected ? readKeptCopy(deviceStorage, selected) : null), [selected, refresh]);

  return (
    <Screen scroll>
      <NavHeader title="Kept copies" right={<Button label="Refresh" icon={RefreshCw} variant="ghost" compact onPress={() => setRefresh((n) => n + 1)} />} />
      <View style={{ paddingHorizontal: 20, gap: 12 }}>
        <T v="muted">
          When saved data can’t be loaded, DAWbot keeps an exact copy on this device. Copies here are read-only: they’re never
          restored, changed, deleted or sent anywhere.
        </T>

        {!listing.ok ? (
          <Banner icon={TriangleAlert} title="Couldn’t list kept copies" body="This device’s storage can’t be read right now. Nothing was changed." />
        ) : listing.keys.length === 0 ? (
          <Card style={{ padding: 16, gap: 4 }}>
            <T v="bodyStrong">No kept copies</T>
            <T v="muted">Nothing has needed keeping on this device.</T>
          </Card>
        ) : (
          <View accessibilityRole="list" accessibilityLabel={`${listing.keys.length} kept ${listing.keys.length === 1 ? 'copy' : 'copies'}`}>
            <Card style={{ overflow: 'hidden' }}>
              {listing.keys.map((key, i) => {
                const l = label(key);
                const on = key === selected;
                return (
                  <Pressable
                    key={key}
                    accessibilityRole="button"
                    aria-expanded={on} // a button that shows or hides this copy's details
                    accessibilityLabel={`${l.title}. ${l.sub}`}
                    accessibilityHint={on ? 'Hides this copy' : 'Shows its size and contents'}
                    onPress={() => setSelected(on ? null : key)}
                    style={{ minHeight: 60, paddingHorizontal: 16, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: i === listing.keys.length - 1 ? 0 : 1, borderBottomColor: colors.line, backgroundColor: on ? colors.raised : undefined }}
                  >
                    <Archive size={20} color={colors.text2} strokeWidth={1.75} />
                    <View style={{ flex: 1 }}>
                      <T>{l.title}</T>
                      <T v="muted">{l.sub}</T>
                    </View>
                    <ChevronRight size={16} color={colors.text3} style={{ transform: [{ rotate: on ? '90deg' : '0deg' }] }} />
                  </Pressable>
                );
              })}
            </Card>
          </View>
        )}

        {detail && !detail.ok ? (
          <Banner
            icon={TriangleAlert}
            title={detail.reason === 'missing' ? 'This copy is no longer here' : 'Couldn’t read this copy'}
            body={detail.reason === 'missing' ? 'Refresh to see the current list. Nothing was changed.' : "This device's storage can't be read right now. Nothing was changed."}
          />
        ) : null}

        {detail && detail.ok ? (
          <View accessibilityLabel="Selected kept copy" style={{ gap: 8 }}>
            <T v="bodyStrong">
              {detail.characters.toLocaleString()} characters · {detail.bytes.toLocaleString()} bytes
            </T>
            {detail.truncated ? (
              <T v="muted">Showing the first {KEPT_PREVIEW_LIMIT.toLocaleString()} characters. The full copy is unchanged.</T>
            ) : null}
            <ScrollView
              nestedScrollEnabled
              style={{ maxHeight: 360, backgroundColor: colors.card, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line }}
              contentContainerStyle={{ padding: 12 }}
            >
              <Text selectable={false} accessibilityLabel="Copy contents" style={{ fontFamily: mono, fontSize: 12, lineHeight: 17, color: colors.text2 }}>
                {detail.preview.length > 0 ? detail.preview : '(empty)'}
              </Text>
            </ScrollView>
          </View>
        ) : null}
      </View>
    </Screen>
  );
}
