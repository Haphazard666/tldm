import { Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useApp } from '../components/AppState';
import { Button, Card, Label, Masthead } from '../components/ui';
import { MONO } from '../components/theme';
import { appVersion } from '../lib/version';

type LinkItem = { title: string; note: string; url: string };

const LINKS: { section: string; items: LinkItem[] }[] = [
  {
    section: 'TL;DM',
    items: [
      { title: 'Web version', note: 'tldm.haphazard.one', url: 'https://tldm.haphazard.one' },
      { title: 'Report a problem', note: 'Opens a new issue on GitHub', url: 'https://github.com/Haphazard666/tldm/issues/new' },
      { title: 'Privacy policy', note: 'tldm.haphazard.one/app/privacy.html', url: 'https://tldm.haphazard.one/app/privacy.html' },
      { title: 'Source code', note: 'github.com/Haphazard666/tldm', url: 'https://github.com/Haphazard666/tldm' },
    ],
  },
  {
    section: 'Haphazard',
    items: [
      { title: "Yuval's website", note: 'yuval.haphazard.one', url: 'https://yuval.haphazard.one' },
    ],
  },
  {
    section: 'Your accounts',
    items: [
      { title: 'Get a Claude API key', note: 'console.anthropic.com', url: 'https://console.anthropic.com/settings/keys' },
      { title: 'Get a Gemini API key', note: 'aistudio.google.com', url: 'https://aistudio.google.com/apikey' },
      { title: 'Get an OpenAI API key', note: 'platform.openai.com', url: 'https://platform.openai.com/api-keys' },
      { title: 'Get a Grok API key', note: 'console.x.ai', url: 'https://console.x.ai' },
      { title: "Review TL;DM's Gmail access", note: 'Google account → Third-party connections', url: 'https://myaccount.google.com/connections' },
    ],
  },
  {
    section: 'Built with',
    items: [
      { title: 'Mozilla Readability', note: 'Page reader · Apache-2.0', url: 'https://github.com/mozilla/readability' },
      { title: 'Expo and React Native', note: 'App framework · MIT', url: 'https://expo.dev' },
    ],
  },
];

export default function About() {
  const { colors } = useApp();
  const router = useRouter();
  const v = appVersion();
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 48 }}>
      <Masthead />
      <Card>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={{ color: colors.fg, fontSize: 17, fontWeight: '700' }}>About</Text>
          <Button title="Done" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
        </View>
        <Text style={{ color: colors.fg, marginTop: 12, lineHeight: 21 }}>
          Too Long; Did Mail. Share a link, text, PDF or YouTube video to TL;DM and it emails you a short summary, from your own Gmail.
        </Text>
        <Text style={{ color: colors.muted, fontFamily: MONO, marginTop: 10 }} selectable>Version {v.label}</Text>

        <Label>Privacy, in short</Label>
        <Text style={{ color: colors.muted, lineHeight: 20 }}>
          No accounts and no TL;DM server. Your API keys stay encrypted on this phone. What you share goes only to the AI provider you picked, using your key, and the email goes out through your Gmail. TL;DM can send mail but cannot read it.
        </Text>

        {LINKS.map((g) => (
          <View key={g.section}>
            <Label>{g.section}</Label>
            {g.items.map((l, i) => (
              <Pressable
                key={l.url}
                onPress={() => Linking.openURL(l.url)}
                accessibilityRole="link"
                style={({ pressed }) => ({ paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: colors.line, opacity: pressed ? 0.7 : 1 })}
              >
                <Text style={{ color: colors.fg, fontWeight: '600' }}>{l.title} ↗</Text>
                <Text style={{ color: colors.muted, fontSize: 12, marginTop: 2 }}>{l.note}</Text>
              </Pressable>
            ))}
          </View>
        ))}
      </Card>
      <Text style={{ textAlign: 'center', color: colors.muted, fontFamily: MONO, fontSize: 10, letterSpacing: 0.8 }}>A HAPHAZARD THING · v{v.name}</Text>
    </ScrollView>
  );
}
