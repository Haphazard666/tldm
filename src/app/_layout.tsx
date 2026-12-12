import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ShareIntentProvider } from 'expo-share-intent';
import { AppStateProvider, useApp } from '../components/AppState';
import { PageReaderProvider } from '../components/PageReader';
import { ShareQueueProvider } from '../components/ShareQueue';
import { SendFlash } from '../components/SendFlash';

function Shell() {
  const { colors } = useApp();
  return (
    <>
      <StatusBar style={colors.dark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'fade' }} />
      <SendFlash />
    </>
  );
}

export default function RootLayout() {
  return (
    <ShareIntentProvider>
      <AppStateProvider>
        <PageReaderProvider>
          <ShareQueueProvider>
            <Shell />
          </ShareQueueProvider>
        </PageReaderProvider>
      </AppStateProvider>
    </ShareIntentProvider>
  );
}
