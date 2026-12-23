import { Stack } from 'expo-router';
import { useScheme } from '../../scheme';
import { colors } from '../../theme';

export default function OnboardingLayout() {
  useScheme();
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />;
}
