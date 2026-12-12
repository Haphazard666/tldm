// First-run wizard: Gmail, who gets the emails, an AI key (Gemini first, it has a free tier),
// then a real test send. Each button opens exactly the page the step needs.
import { useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useRouter } from 'expo-router';
import { useApp } from '../components/AppState';
import { usePageReader } from '../components/PageReader';
import { Button, Card, Masthead } from '../components/ui';
import { MONO } from '../components/theme';
import { checkKey, KEY_PAGE, MODELS, PROVIDER_NAME, summarize, type Provider } from '../lib/ai';
import { ADDRESS_RE } from '../lib/mime';
import { sendMail, signIn } from '../lib/gmail';
import { readFileBase64 } from '../lib/files';
import { runShare } from '../lib/pipeline';
import { allowNotifications } from '../lib/notifyPermission';
import { DEMO, DEMO_ACCOUNT, demoRecent, wait } from '../lib/demo';

const STEPS = 5;

const KEY_STEPS: Record<Provider, string[]> = {
  gemini: ['Sign in with your Google account if asked.', 'Tap "Create API key", then copy it.', 'Come back here and tap "Paste key".'],
  claude: ['Sign in or create an Anthropic account.', 'Tap "Create Key", name it TL;DM, copy it.', 'Come back here and tap "Paste key".'],
  openai: ['Sign in or create an OpenAI account.', 'Tap "Create new secret key", copy it.', 'Come back here and tap "Paste key".'],
  xai: ['Sign in to the xAI console.', 'Open API Keys, tap "Create API key", copy it.', 'Come back here and tap "Paste key".'],
};
const KEY_NOTE: Record<Provider, string> = {
  gemini: 'Gemini has a free tier. On the free tier Google may use what you send to improve its models.',
  claude: 'This is a developer key from console.anthropic.com, not your Claude app subscription. It needs a few dollars of prepaid credit. A summary costs about a cent.',
  openai: 'This is a developer key from platform.openai.com, not your ChatGPT subscription. It needs prepaid credit. A summary costs about a cent. It can’t read PDFs or videos.',
  xai: 'Grok keys need prepaid credit. It can’t read PDFs or videos.',
};

const SAMPLE_TITLE = 'Why your read-later list never gets read';
const SAMPLE_TEXT = `Most of us keep a read-later list, and most of those lists only grow. We save an article because it looks useful, promise ourselves a quiet evening with it, and then the evening goes to something else. A month later the list holds two hundred links and opening it feels like homework.

The problem is rarely the articles. It is the gap between saving and reading. Saving takes one tap, while reading takes ten minutes and a decision about whether those ten minutes are worth it. Without knowing what an article says, that decision is hard, so it gets postponed again and again.

A short summary closes the gap. Three or four lines are enough to tell whether a piece deserves the full read, can be skimmed, or can be dropped without guilt. Sent to your inbox, the summary arrives where you already triage everything else, next to a link back to the original.

That is the whole idea behind TL;DM: share anything from any app, get the short version by email, and decide later with the facts in front of you. This sample was summarized with your own key and sent from your own Gmail, which means setup worked.`;

export default function Setup() {
  const { settings, update, keys, setKey, account, setAccount, colors, pushRecent } = useApp();
  const readPage = usePageReader();
  const router = useRouter();
  const [step, setStep] = useState(account ? 1 : 0);
  const [busy, setBusy] = useState(false);
  const [recipients, setRecipients] = useState<string[]>(settings.recipients.length ? settings.recipients : account ? [account] : []);
  const [extra, setExtra] = useState('');
  const [provider, setProvider] = useState<Provider>('gemini');
  const [keyMsg, setKeyMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [trial, setTrial] = useState<{ phase: string; done?: boolean; bad?: boolean } | null>(null);
  const input = { borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.field, color: colors.fg, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 15 } as const;
  const hasKey = Object.values(keys).some(Boolean);

  const finish = async () => {
    if (DEMO) for (const item of demoRecent().reverse()) await pushRecent(item);
    update({ setupDone: true });
    router.replace('/');
  };

  const connect = async () => {
    setBusy(true);
    try {
      const email = DEMO ? (await wait(500), DEMO_ACCOUNT) : await signIn();
      if (!email) return;
      setAccount(email);
      if (!recipients.length) setRecipients([email]);
      setStep(2);
    } catch (e) {
      Alert.alert('Gmail', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const addRecipient = () => {
    const a = extra.trim();
    if (!ADDRESS_RE.test(a)) return Alert.alert('Check the address', `"${a}" doesn't look like an email address.`);
    if (!recipients.includes(a)) setRecipients([...recipients, a]);
    setExtra('');
  };
  const saveRecipients = () => {
    if (!recipients.length) return Alert.alert('Who gets the emails?', 'Add at least one address.');
    update({ recipients });
    setStep(3);
  };

  const pasteKey = async () => {
    const key = DEMO ? 'AIzaSyDemoDemoDemoDemoDemoDemoDemo0000' : (await Clipboard.getStringAsync()).trim();
    if (!key) return setKeyMsg({ ok: false, text: 'The clipboard is empty. Copy the key first.' });
    setBusy(true);
    setKeyMsg(null);
    const problem = DEMO ? (await wait(700), null) : await checkKey(provider, key);
    setBusy(false);
    if (problem) return setKeyMsg({ ok: false, text: problem });
    await setKey(provider, key);
    update({ provider, model: MODELS[provider][0] });
    // Don't leave the key sitting on the clipboard for other apps.
    if (!DEMO) Clipboard.setStringAsync('').catch(() => null);
    setKeyMsg({ ok: true, text: `✓ Key works. Summaries will use ${PROVIDER_NAME[provider]}.` });
  };

  const tryIt = async () => {
    setTrial({ phase: 'Summarizing with your key…' });
    if (DEMO) {
      await wait(1800);
      setTrial({ phase: 'Sending from your Gmail…' });
      await wait(900);
      return setTrial({ phase: `✓ Sent to ${recipients.join(', ')}. Check your inbox.`, done: true });
    }
    const r = await runShare({ text: SAMPLE_TEXT, title: SAMPLE_TITLE }, {
      prefs: { ...settings, recipients },
      keys,
      readPage,
      readFileBase64,
      summarize: async (o) => { const out = await summarize(o); setTrial({ phase: 'Sending from your Gmail…' }); return out; },
      sendMail,
    });
    if (r.status === 'failed') setTrial({ phase: `✕ Not sent. ${r.note ?? ''}`, bad: true });
    else if (r.status === 'sent') setTrial({ phase: `✓ Sent to ${recipients.join(', ')}. Check your inbox.`, done: true });
    else setTrial({ phase: `! Sent without a summary. ${r.note ?? ''}`, done: true, bad: true });
  };

  const Steps = (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
      <Text style={{ color: colors.muted, fontFamily: MONO, fontSize: 11, letterSpacing: 0.9 }}>STEP {step + 1} OF {STEPS}</Text>
      <View style={{ flexDirection: 'row', gap: 6 }} accessibilityLabel={`Step ${step + 1} of ${STEPS}`}>
        {Array.from({ length: STEPS }, (_, i) => (
          <View key={i} style={{ width: i === step ? 18 : 8, height: 8, borderRadius: 4, backgroundColor: i <= step ? colors.brandDim : colors.lineStrong }} />
        ))}
      </View>
    </View>
  );
  const H = ({ children }: { children: string }) => <Text style={{ color: colors.fg, fontSize: 20, fontWeight: '700', marginBottom: 8 }}>{children}</Text>;
  const P = ({ children, muted }: { children: React.ReactNode; muted?: boolean }) => <Text style={{ color: muted ? colors.muted : colors.fg, fontSize: 15, lineHeight: 22, marginBottom: 10 }}>{children}</Text>;
  const Row = ({ children }: { children: React.ReactNode }) => <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>{children}</View>;
  const Back = () => (step > 0 ? <Button title="Back" onPress={() => setStep(step - 1)} /> : null);

  let body: React.ReactNode;
  if (step === 0) {
    body = (
      <>
        <H>Too long? Mail it.</H>
        <P>Share any link, text, PDF or YouTube video to TL;DM. A few seconds later a short summary lands in your inbox, with the link.</P>
        <P muted>Setup takes about two minutes: connect Gmail, pick who gets the emails, add a free AI key, and send yourself a test.</P>
        <Row><Button primary testID="start" title="Start" onPress={() => setStep(account ? 2 : 1)} /></Row>
      </>
    );
  } else if (step === 1) {
    body = (
      <>
        <H>Connect Gmail</H>
        <P>TL;DM sends from your own Gmail, so emails come from you and nothing passes through our servers.</P>
        <P muted>It asks only for permission to send. It can't read your mail.</P>
        <P muted>Google will show two screens. If it says the app isn't verified yet, tap Continue (the app is still in testing). Then tick "Send email on your behalf" and tap Continue. That's expected: TL;DM only sends the summaries you share, to the addresses you choose.</P>
        {account ? <P><Text style={{ color: colors.ok }}>✓ Connected as {account}</Text></P> : null}
        <Row>
          <Back />
          {account ? <Button primary testID="next" title="Next" onPress={() => setStep(2)} /> : <Button primary testID="connect" title={busy ? 'Connecting…' : 'Connect Gmail'} disabled={busy} onPress={connect} />}
        </Row>
      </>
    );
  } else if (step === 2) {
    body = (
      <>
        <H>Who gets the emails?</H>
        <P muted>Usually just you. You can change this later in Settings.</P>
        {recipients.map((a) => (
          <View key={a} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.line }}>
            <Text style={{ color: colors.fg, flex: 1 }}>{a}</Text>
            <Pressable onPress={() => setRecipients(recipients.filter((x) => x !== a))} accessibilityRole="button" accessibilityLabel={`Remove ${a}`} hitSlop={10}>
              <Text style={{ color: colors.muted }}>Remove</Text>
            </Pressable>
          </View>
        ))}
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
          <TextInput style={[input, { flex: 1 }]} value={extra} onChangeText={setExtra} onSubmitEditing={addRecipient} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" placeholder="+ Add another address" placeholderTextColor={colors.muted} />
          <Button title="Add" disabled={!extra.trim()} onPress={addRecipient} />
        </View>
        <Row><Back /><Button primary testID="next" title="Next" disabled={!recipients.length} onPress={saveRecipients} /></Row>
      </>
    );
  } else if (step === 3) {
    body = (
      <>
        <H>{provider === 'gemini' ? 'Get a free AI key (1 minute)' : `Add a ${PROVIDER_NAME[provider]} key`}</H>
        {provider === 'gemini' ? (
          <>
            <P>An AI key is a code that lets TL;DM ask an AI to write your summaries. Google gives one for free.</P>
            <P muted>It doesn't matter which AI you use day to day (ChatGPT, Claude or none). You don't need any AI subscription. Even if you use Claude or ChatGPT, take the free Gemini key: it's the easiest and the only one that also summarizes YouTube.</P>
          </>
        ) : (
          <P muted>The summaries come from an AI service, using a key that is yours. It stays encrypted on this phone.</P>
        )}
        {KEY_STEPS[provider].map((t, i) => (
          <View key={i} style={{ flexDirection: 'row', gap: 10, marginBottom: 8 }}>
            <Text style={{ color: colors.brandDim, fontFamily: MONO, fontWeight: '700', width: 18 }}>{i + 1}</Text>
            <Text style={{ color: colors.fg, flex: 1, lineHeight: 21 }}>{t}</Text>
          </View>
        ))}
        <Row>
          <Button primary title={`Open ${provider === 'gemini' ? 'Google AI Studio' : PROVIDER_NAME[provider]}`} onPress={() => (DEMO ? null : Linking.openURL(KEY_PAGE[provider]))} testID="open-key-page" />
          <Button testID="paste-key" title={busy ? 'Checking…' : 'Paste key'} disabled={busy} onPress={pasteKey} />
        </Row>
        {busy ? <ActivityIndicator color={colors.brand} style={{ marginTop: 10, alignSelf: 'flex-start' }} /> : null}
        {keyMsg ? <Text style={{ color: keyMsg.ok ? colors.ok : colors.bad, marginTop: 10 }}>{keyMsg.ok ? '' : '✕ '}{keyMsg.text}</Text> : null}
        <Text style={{ color: colors.muted, fontSize: 12, marginTop: 12 }}>{KEY_NOTE[provider]}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 12 }}>
          {(['gemini', 'claude', 'openai', 'xai'] as Provider[]).filter((p) => p !== provider).map((p) => (
            <Pressable key={p} onPress={() => { setProvider(p); setKeyMsg(null); }} accessibilityRole="button" hitSlop={8}>
              <Text style={{ color: colors.fg, textDecorationLine: 'underline' }}>{p === 'gemini' ? 'Back to the free Gemini key' : `I already pay for ${p === 'openai' ? 'an' : 'a'} ${PROVIDER_NAME[p]} API key`}</Text>
            </Pressable>
          ))}
        </View>
        <Row>
          <Back />
          <Button primary testID="next" title="Next" disabled={!hasKey} onPress={() => setStep(4)} />
          {!hasKey ? <Button title="Skip for now" onPress={() => setStep(4)} /> : null}
        </Row>
      </>
    );
  } else {
    body = (
      <>
        <H>Send yourself a test</H>
        <P muted>{hasKey ? 'TL;DM will summarize a short sample article and email it to you, exactly like a real share.' : 'Without an AI key the sample goes out as-is. Add a key later in Settings for summaries.'}</P>
        {trial ? (
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', marginBottom: 6 }}>
            {!trial.done && !trial.bad ? <ActivityIndicator color={colors.brand} /> : null}
            <Text style={{ color: trial.bad ? (trial.done ? colors.warn : colors.bad) : trial.done ? colors.ok : colors.fg, flex: 1 }}>{trial.phase}</Text>
          </View>
        ) : null}
        <Row>
          <Back />
          {!trial?.done ? <Button primary testID="send-sample" title={trial && !trial.bad ? 'Sending…' : trial?.bad ? 'Try again' : 'Send me a sample'} disabled={!!trial && !trial.bad} onPress={tryIt} /> : null}
        </Row>
        {trial?.done ? (
          <View style={{ marginTop: 18, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 14 }}>
            <P>From now on, tap Share in any app and pick TL;DM.</P>
            <P muted>Want a ping when each email is sent?</P>
            <Row>
              <Button primary testID="notify-yes" title="Yes, notify me" onPress={async () => { await allowNotifications(true); update({ notifySent: true }); finish(); }} />
              <Button title="No thanks" onPress={() => { update({ notifySent: false }); finish(); }} />
            </Row>
          </View>
        ) : (
          <Pressable onPress={finish} accessibilityRole="button" hitSlop={8} style={{ marginTop: 16 }}>
            <Text style={{ color: colors.muted, textDecorationLine: 'underline' }}>Skip the test</Text>
          </Pressable>
        )}
      </>
    );
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 48 }} keyboardShouldPersistTaps="handled">
      <Masthead />
      <Card>
        {Steps}
        {body}
      </Card>
      {step < 4 ? (
        <Pressable onPress={() => { update({ setupDone: true }); if (router.canGoBack()) router.back(); else router.replace('/'); }} accessibilityRole="button" hitSlop={8}>
          <Text style={{ color: colors.muted, textAlign: 'center', fontSize: 13 }}>Set up later</Text>
        </Pressable>
      ) : null}
    </ScrollView>
  );
}
