import { Redirect } from 'expo-router';
import { useScheme } from '../scheme';
import { useStore } from '../store';

// First launch goes through onboarding; after that the app opens on Home.
export default function Index() {
  useScheme();
  const { onboarded } = useStore();
  return <Redirect href={onboarded ? '/home' : '/onboarding'} />;
}
