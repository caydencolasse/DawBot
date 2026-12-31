import { DMSans_600SemiBold } from '@expo-google-fonts/dm-sans';
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, useFonts } from '@expo-google-fonts/inter';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PendingGate, StorageNotice } from '../components/StorageNotice';
import { SchemeProvider, useScheme } from '../scheme';
import { StoreProvider } from '../store';
import { SyncProvider } from '../sync';
import { colors } from '../theme';

function AppStack() {
  const scheme = useScheme();
  return (
    <>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <PendingGate>
        <StorageNotice />
        <Stack
          screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'slide_from_right' }}
        >
          <Stack.Screen name="index" />
          <Stack.Screen name="onboarding" />
          <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
          <Stack.Screen name="lesson/start" options={{ presentation: 'transparentModal', animation: 'fade' }} />
          <Stack.Screen name="lesson/play" options={{ gestureEnabled: false }} />
          <Stack.Screen name="lesson/complete" options={{ animation: 'fade', gestureEnabled: false }} />
          <Stack.Screen name="ideas/record" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
          <Stack.Screen name="projects/new" options={{ presentation: 'modal' }} />
        </Stack>
      </PendingGate>
    </>
  );
}

export default function RootLayout() {
  const [loaded] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, DMSans_600SemiBold });

  if (!loaded) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;

  return (
    <SafeAreaProvider>
      <StoreProvider>
        <SchemeProvider>
          <SyncProvider>
            <AppStack />
          </SyncProvider>
        </SchemeProvider>
      </StoreProvider>
    </SafeAreaProvider>
  );
}
