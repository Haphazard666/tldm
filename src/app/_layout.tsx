import { useEffect } from 'react';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ShareIntentProvider, useShareIntentContext } from 'expo-share-intent';
import { AppStateProvider, useApp } from '../components/AppState';
import { PageReaderProvider } from '../components/PageReader';

function Shell() {
  const { colors } = useApp();
  const router = useRouter();
  const { hasShareIntent } = useShareIntentContext();
  useEffect(() => {
    // navigate (not push) so a repeated intent doesn't stack a second share screen
    if (hasShareIntent) router.navigate('/share');
  }, [hasShareIntent, router]);
  return (
    <>
      <StatusBar style={colors.dark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'fade' }} />
    </>
  );
}

export default function RootLayout() {
  return (
    <ShareIntentProvider>
      <AppStateProvider>
        <PageReaderProvider>
          <Shell />
        </PageReaderProvider>
      </AppStateProvider>
    </ShareIntentProvider>
  );
}
