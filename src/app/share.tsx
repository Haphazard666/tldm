// Progress view for shares, used only when the background service can't run (the queue in
// ShareQueue normally sends everything with TL;DM out of sight). Shows what's queued and the
// last result.
import { ActivityIndicator, BackHandler, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useApp } from '../components/AppState';
import { useShareQueue } from '../components/ShareQueue';
import { Button, Card, Masthead } from '../components/ui';
import { STATUS } from '../components/theme';

export default function ShareScreen() {
  const { account, colors } = useApp();
  const { queue, working, last } = useShareQueue();
  const router = useRouter();
  const s = last ? STATUS[last.status] : null;
  return (
    <View style={{ flex: 1, padding: 16, paddingTop: 48 }}>
      <Masthead />
      <Card>
        {working || queue.length ? (
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <ActivityIndicator color={colors.brand} />
            <Text style={{ color: colors.fg, fontSize: 16, flex: 1 }}>
              Sending {queue.length > 1 ? `${queue.length} items` : ''}{account ? ` from ${account}` : ''}…
            </Text>
          </View>
        ) : null}
        {last && s ? (
          <View style={{ marginTop: working || queue.length ? 14 : 0 }}>
            <Text style={{ color: colors[s.tone], fontSize: 18, fontWeight: '700' }}>{s.sym} {s.label}</Text>
            <Text style={{ color: colors.fg, marginTop: 6 }} numberOfLines={2}>{last.title}</Text>
            {last.note ? <Text style={{ color: colors.muted, marginTop: 6 }}>{last.note}</Text> : null}
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
          <Button title="Home" onPress={() => router.replace('/')} />
          <Button title="Close" onPress={() => BackHandler.exitApp()} />
        </View>
      </Card>
    </View>
  );
}
