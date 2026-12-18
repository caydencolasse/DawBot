import { TriangleAlert } from 'lucide-react-native';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { storageMessage } from '../data/storageMessages';
import { useStore } from '../store';
import { colors } from '../theme';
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
