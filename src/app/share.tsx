// Opened by the share sheet. Hands the phone straight back to the app you shared from and
// finishes in the background under a short foreground service. Problems always notify;
// successful sends notify too unless turned off in Settings.
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Text, View } from 'react-native';
import { moveToBack, notify, startSending, stopSending } from '../../modules/tldm-background';
import { useRouter } from 'expo-router';
import { useShareIntentContext } from 'expo-share-intent';
import { useApp } from '../components/AppState';
import { usePageReader } from '../components/PageReader';
import { Button, Card, Masthead } from '../components/ui';
import { STATUS } from '../components/theme';
import { runShare, type Result, type Share } from '../lib/pipeline';
import { summarize } from '../lib/ai';
import { sendMail } from '../lib/gmail';
import { readFileBase64 } from '../lib/files';

export function toShare(si: { text?: string | null; webUrl?: string | null; meta?: { title?: string } | null; files?: { path: string; mimeType: string; fileName: string; size?: number | null }[] | null }): Share {
  return { text: si.text, url: si.webUrl, title: si.meta?.title, files: si.files };
}

export default function ShareScreen() {
  const { ready, settings, keys, account, colors, pushRecent } = useApp();
  const { shareIntent, resetShareIntent } = useShareIntentContext();
  const readPage = usePageReader();
  const router = useRouter();
  const [result, setResult] = useState<Result | null>(null);
  const started = useRef(false);
  const openedAt = useRef(Date.now());
  const sending = useRef(false);

  // Get out of the way at once, before settings even load.
  useEffect(() => {
    sending.current = startSending('Sending to your inbox…');
    if (sending.current) moveToBack();
  }, []);

  useEffect(() => {
    if (!ready || started.current) return;
    started.current = true;
    const share = toShare(shareIntent);
    // A second share screen for an intent already taken gets nothing: leave quietly, and leave
    // the "Sending" service to the screen that's doing the work.
    if (!share.text && !share.url && !share.files?.length) {
      router.replace('/');
      return;
    }
    resetShareIntent();
    (async () => {
      const r = await runShare(share, { prefs: settings, keys, readPage, readFileBase64, summarize, sendMail });
      r.timings = { ...r.timings, total: Date.now() - openedAt.current };
      setResult(r);
      await pushRecent({ ...r, id: String(Date.now()), at: Date.now(), share });
      if (sending.current) {
        stopSending();
        if (r.status === 'failed') notify('✕ TL;DM: not sent', `${r.title}. ${r.note ?? ''}`.trim());
        else if (r.status === 'sent_fallback') notify('! TL;DM: sent without summary', `${r.title}. ${r.note ?? ''}`.trim());
        else if (settings.notifySent) notify(r.status === 'sent' ? '✓ TL;DM: sent' : '✓ TL;DM: sent as is', r.title, 'sent');
        router.replace('/');
      } else if (r.status !== 'failed') {
        setTimeout(() => BackHandler.exitApp(), 1800);
      }
    })();
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  const s = result ? STATUS[result.status] : null;
  return (
    <View style={{ flex: 1, padding: 16, paddingTop: 48 }}>
      <Masthead />
      <Card>
        {!result ? (
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <ActivityIndicator color={colors.brand} />
            <Text style={{ color: colors.fg, fontSize: 16 }}>Reading and sending{account ? ` from ${account}` : ''}…</Text>
          </View>
        ) : (
          <>
            <Text style={{ color: colors[s!.tone], fontSize: 18, fontWeight: '700' }}>{s!.sym} {s!.label}</Text>
            <Text style={{ color: colors.fg, marginTop: 6 }} numberOfLines={2}>{result.title}</Text>
            {result.note ? <Text style={{ color: colors.muted, marginTop: 6 }}>{result.note}</Text> : null}
            {result.status === 'failed' ? (
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
                <Button title="Open settings" onPress={() => router.replace('/settings')} />
                <Button title="Close" onPress={() => BackHandler.exitApp()} />
              </View>
            ) : null}
          </>
        )}
      </Card>
    </View>
  );
}
