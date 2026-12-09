import { useEffect, useState } from 'react';
import { Alert, AppState as RNAppState, FlatList, Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useApp } from '../components/AppState';
import { Button, Card, Masthead } from '../components/ui';
import { STATUS } from '../components/theme';
import { appVersion } from '../lib/version';
import type { Timings } from '../lib/pipeline';
import { allowNotifications, notificationsAllowed } from '../lib/notifyPermission';
import { useShareQueue } from '../components/ShareQueue';

const secs = (ms?: number) => (ms == null ? null : `${(ms / 1000).toFixed(1)}s`);
function formatTimings(t: Timings): string {
  return [['page', t.page], ['AI', t.ai], ['mail', t.mail], ['total', t.total]].filter(([, v]) => v != null).map(([k, v]) => `${k} ${secs(v as number)}`).join(' · ');
}

export default function Home() {
  const { ready, recent, colors, account, keys, settings, clearAllRecent } = useApp();
  const router = useRouter();
  const { queue } = useShareQueue();
  const setupNeeded = !account || settings.recipients.length === 0;
  const [notifOk, setNotifOk] = useState(true);
  // Brand-new install: go straight to the wizard. Phones set up before it existed are left alone.
  const fresh = ready && !settings.setupDone && !account && !settings.recipients.length && !recent.length && !Object.values(keys).some(Boolean);
  useEffect(() => {
    if (fresh) router.push('/setup');
  }, [fresh]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const check = () => notificationsAllowed().then(setNotifOk);
    // Ask on first open after setup; re-check when coming back from system settings.
    if (!setupNeeded && settings.notifySent) notificationsAllowed().then((ok) => (ok ? setNotifOk(true) : allowNotifications().then(setNotifOk)));
    const sub = RNAppState.addEventListener('change', (s) => s === 'active' && check());
    return () => sub.remove();
  }, [setupNeeded, settings.notifySent]);
  return (
    <View style={{ flex: 1, padding: 16, paddingTop: 48 }}>
      <Masthead />
      {setupNeeded ? (
        <Card style={{ borderColor: colors.warn }}>
          <Text style={{ color: colors.warn, fontWeight: '700' }}>! Finish setup</Text>
          <Text style={{ color: colors.fg, marginTop: 6 }}>Connect Gmail and add who gets the emails. {Object.values(keys).some(Boolean) ? '' : 'Add an AI key (Claude, Gemini, OpenAI or Grok) for summaries.'}</Text>
          <View style={{ marginTop: 12, alignSelf: 'flex-start' }}>
            <Button primary title="Finish setup" onPress={() => router.push('/setup')} />
          </View>
        </Card>
      ) : null}
      {!setupNeeded && !notifOk ? (
        <Card style={{ borderColor: colors.warn }}>
          <Text style={{ color: colors.warn, fontWeight: '700' }}>! Notifications are off</Text>
          <Text style={{ color: colors.fg, marginTop: 6 }}>TL;DM can't tell you when an email is sent or a share fails.</Text>
          <View style={{ marginTop: 12, alignSelf: 'flex-start' }}>
            <Button primary title="Allow notifications" onPress={() => allowNotifications(true).then(setNotifOk)} />
          </View>
        </Card>
      ) : null}
      {queue.length ? (
        <Card>
          <Text style={{ color: colors.fg }} accessibilityLiveRegion="polite">… Sending {queue.length === 1 ? '1 item' : `${queue.length} items`}. You can keep sharing.</Text>
        </Card>
      ) : null}
      <Card style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <Text style={{ color: colors.fg, fontSize: 17, fontWeight: '700' }}>Recent</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {recent.length ? (
              <Button title="Clear" onPress={() => Alert.alert('Clear Recent?', 'This only clears the list on this phone. Sent emails stay in Gmail.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Clear', style: 'destructive', onPress: () => clearAllRecent() }])} />
            ) : null}
            <Button testID="settings" title="Settings" onPress={() => router.push('/settings')} />
          </View>
        </View>
        <FlatList
          data={recent}
          keyExtractor={(r) => r.id}
          ListEmptyComponent={<Text style={{ color: colors.muted }}>Nothing sent yet. Share a link, text, PDF or YouTube video to TL;DM from any app.</Text>}
          renderItem={({ item, index }) => {
            const s = STATUS[item.status];
            return (
              <View style={{ flexDirection: 'row', gap: 10, paddingVertical: 10, borderTopWidth: index ? 1 : 0, borderTopColor: colors.line }}>
                <Text style={{ color: colors[s.tone], fontWeight: '700', width: 18, textAlign: 'center' }} accessibilityLabel={s.label}>{s.sym}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.fg }} numberOfLines={2}>{item.title}</Text>
                  <Text style={{ color: colors.muted, fontSize: 12, marginTop: 2 }}>{s.label} · {new Date(item.at).toLocaleString()}</Text>
                  {item.note ? <Text style={{ color: colors.muted, fontSize: 12, marginTop: 2 }}>{item.note}</Text> : null}
                  {item.timings ? <Text style={{ color: colors.muted, fontSize: 11, marginTop: 2, fontFamily: 'monospace' }}>{formatTimings(item.timings)}</Text> : null}
                </View>
              </View>
            );
          }}
        />
      </Card>
      <Pressable onPress={() => router.push('/about')} accessibilityRole="button" accessibilityLabel="About TL;DM" hitSlop={12}>
        <Text style={{ textAlign: 'center', color: colors.muted, fontFamily: 'monospace', fontSize: 10, letterSpacing: 0.8 }}>A HAPHAZARD THING · v{appVersion().name} · ABOUT</Text>
      </Pressable>
    </View>
  );
}
