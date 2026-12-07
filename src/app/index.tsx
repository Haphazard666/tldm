import { FlatList, Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useApp } from '../components/AppState';
import { Button, Card, Masthead } from '../components/ui';
import { STATUS } from '../components/theme';
import { appVersion } from '../lib/version';

export default function Home() {
  const { recent, colors, account, keys, settings } = useApp();
  const router = useRouter();
  const setupNeeded = !account || settings.recipients.length === 0;
  return (
    <View style={{ flex: 1, padding: 16, paddingTop: 48 }}>
      <Masthead />
      {setupNeeded ? (
        <Card style={{ borderColor: colors.warn }}>
          <Text style={{ color: colors.warn, fontWeight: '700' }}>! Finish setup</Text>
          <Text style={{ color: colors.fg, marginTop: 6 }}>Connect Gmail and add who gets the emails. {Object.values(keys).some(Boolean) ? '' : 'Add an AI key (Claude, Gemini, OpenAI or Grok) for summaries.'}</Text>
          <View style={{ marginTop: 12, alignSelf: 'flex-start' }}>
            <Button primary title="Open settings" onPress={() => router.push('/settings')} />
          </View>
        </Card>
      ) : null}
      <Card style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <Text style={{ color: colors.fg, fontSize: 17, fontWeight: '700' }}>Recent</Text>
          <Button title="Settings" onPress={() => router.push('/settings')} />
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
