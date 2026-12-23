import { Redirect } from 'expo-router';
import { useScheme } from '../scheme';

// First launch goes through onboarding. Once accounts exist, check auth here and
// send signed-in users straight to /learn.
export default function Index() {
  useScheme();
  return <Redirect href="/onboarding" />;
}
