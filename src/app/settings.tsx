import { useEffect, useRef, useState } from 'react';
import { Alert, PermissionsAndroid, Platform, ScrollView, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useApp } from '../components/AppState';
import { Button, Card, Choice, Label, Masthead } from '../components/ui';
import { MODELS, PROVIDERS, PROVIDER_NAME, type Provider } from '../lib/ai';
import { ADDRESS_RE } from '../lib/mime';
import { signIn, signOut } from '../lib/gmail';
import { appVersion } from '../lib/version';
import { allowNotifications } from '../lib/notifyPermission';

const STYLES = [{ value: 'tldr_bullets', label: 'TL;DR + bullets' }, { value: 'bullets', label: 'Bullets' }, { value: 'paragraph', label: 'Paragraph' }];
const LENGTHS = [{ value: 'short', label: 'Short' }, { value: 'medium', label: 'Medium' }, { value: 'detailed', label: 'Detailed' }];
const LANGUAGES = [{ value: 'auto', label: 'Same as the content' }, { value: 'en', label: 'English' }, { value: 'he', label: 'עברית' }];
const KEY_HELP: Record<Provider, string> = {
  claude: 'console.anthropic.com → Settings → API keys → Create key',
  gemini: 'aistudio.google.com → Get API key → Create API key',
  openai: 'platform.openai.com → API keys → Create new secret key',
  xai: 'console.x.ai → API Keys → Create API key',
};

export default function SettingsScreen() {
  const { settings, update, keys, setKey, account, setAccount, colors } = useApp();
  const router = useRouter();
  const [recipients, setRecipients] = useState(settings.recipients.join(', '));
  const [subject, setSubject] = useState(settings.subjectPrefix);
  // A short "✓ Saved" next to the title after any change, so it's clear nothing needs pressing.
  const [savedFlash, setSavedFlash] = useState(false);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flashSaved = () => {
    setSavedFlash(true);
    if (flashTimer.current) clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setSavedFlash(false), 1800);
  };
  useEffect(() => () => { if (flashTimer.current) clearTimeout(flashTimer.current); }, []);
  const change = (patch: Parameters<typeof update>[0]) => { update(patch); flashSaved(); };
  const [keyDraft, setKeyDraft] = useState<Record<Provider, string>>({ claude: '', gemini: '', openai: '', xai: '' });
  const input = { borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.field, color: colors.fg, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 15 } as const;

  const parseRecipients = (text: string) => text.split(/[\s,;]+/).map((a) => a.trim()).filter(Boolean);
  const recipientsDirty = parseRecipients(recipients).join(',') !== settings.recipients.join(',');
  const subjectDirty = subject.slice(0, 40) !== settings.subjectPrefix;

  // Returns false (and says why) when an address doesn't look right.
  const saveRecipients = (): boolean => {
    const list = parseRecipients(recipients);
    const bad = list.filter((a) => !ADDRESS_RE.test(a));
    if (bad.length) {
      Alert.alert('Check the addresses', `These don't look like email addresses: ${bad.join(', ')}`);
      return false;
    }
    if (list.join(',') !== settings.recipients.join(',')) change({ recipients: list });
    setRecipients(list.join(', '));
    return true;
  };
  const saveSubject = () => {
    const v = subject.slice(0, 40);
    if (v !== settings.subjectPrefix) change({ subjectPrefix: v });
    setSubject(v);
  };
  const dirty = recipientsDirty || subjectDirty;
  // The Save button at the top saves typed fields. Returns false when an address needs fixing.
  const saveAll = (): boolean => {
    if (recipientsDirty && !saveRecipients()) return false;
    if (subjectDirty) saveSubject();
    return true;
  };
  // Leaving the screen keeps typed changes too, so nothing is lost by tapping Done first.
  const done = () => {
    if (!saveAll()) return;
    router.canGoBack() ? router.back() : router.replace('/');
  };

  const connect = async () => {
    try {
      const email = await signIn();
      // Lets TL;DM show "Sending…" and tell you when a share fails (Android 13+ asks once).
      if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
        await PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS').catch(() => null);
      }
      setAccount(email);
      if (email && settings.recipients.length === 0) {
        change({ recipients: [email] });
        setRecipients(email);
      }
    } catch (e) {
      Alert.alert('Gmail', (e as Error).message);
    }
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 48 }} keyboardShouldPersistTaps="handled">
      <Masthead />
      <Card>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={{ color: colors.fg, fontSize: 17, fontWeight: '700' }}>Settings {savedFlash ? <Text style={{ color: colors.ok, fontSize: 14, fontWeight: '600' }}>  ✓ Saved</Text> : null}</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button primary={dirty} disabled={!dirty} title={dirty ? 'Save' : '✓ Saved'} onPress={() => { saveAll(); }} testID="save" />
            <Button title="Done" onPress={done} />
          </View>
        </View>

        <Label>Gmail</Label>
        {account ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <Text style={{ color: colors.ok, flex: 1 }}>✓ Sending from {account}</Text>
            <Button title="Disconnect" onPress={async () => { await signOut(); setAccount(null); }} />
          </View>
        ) : (
          <>
            <Text style={{ color: colors.muted, marginBottom: 8 }}>TL;DM sends from your own Gmail. It asks only for permission to send, not to read your mail.</Text>
            <View style={{ alignSelf: 'flex-start' }}><Button primary title="Connect Gmail" onPress={connect} /></View>
          </>
        )}

        <Label>Send to</Label>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <TextInput style={[input, { flex: 1 }]} value={recipients} onChangeText={setRecipients} onSubmitEditing={saveRecipients} returnKeyType="done" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" placeholder="you@example.com, other@example.com" placeholderTextColor={colors.muted} testID="recipients" />
        </View>
        <Label>Subject starts with</Label>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <TextInput style={[input, { flex: 1 }]} value={subject} onChangeText={(v) => setSubject(v.slice(0, 40))} onSubmitEditing={saveSubject} returnKeyType="done" testID="subject" />
        </View>
        <Text style={{ color: colors.muted, fontSize: 12, marginTop: 6 }}>Type, then tap Save at the top. Switches and choices below save as soon as you tap them.</Text>

        <Label>Notifications</Label>
        <Text style={{ color: colors.muted, marginBottom: 6 }}>Tell me when an email is sent. Problems always notify.</Text>
        <Choice value={settings.notifySent ? 'on' : 'off'} onChange={(v) => { change({ notifySent: v === 'on' }); if (v === 'on') allowNotifications(true); }} options={[{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }]} />

        <Label>Look</Label>
        <Text style={{ color: colors.muted, marginBottom: 6 }}>App theme</Text>
        <Choice value={settings.appTheme} onChange={(v) => change({ appTheme: v })} options={[{ value: 'auto', label: 'Auto' }, { value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} />
        <Text style={{ color: colors.muted, marginVertical: 6 }}>Email theme</Text>
        <Choice value={settings.emailTheme} onChange={(v) => change({ emailTheme: v })} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} />

        <Label>Summaries</Label>
        <Choice value={settings.provider} onChange={(v) => change({ provider: v, model: '' })} options={PROVIDERS.map((p) => ({ value: p, label: PROVIDER_NAME[p] }))} />
        {PROVIDERS.map((p) => (
          <View key={p} style={{ marginTop: 12 }}>
            <Text style={{ color: colors.fg, fontWeight: '600' }}>{PROVIDER_NAME[p]} API key {keys[p] ? <Text style={{ color: colors.ok }}>✓ saved</Text> : null}</Text>
            <Text style={{ color: colors.muted, fontSize: 12, marginVertical: 4 }}>{KEY_HELP[p]}. Stored encrypted on this phone only.</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput style={[input, { flex: 1 }]} value={keyDraft[p]} onChangeText={(v) => setKeyDraft({ ...keyDraft, [p]: v })} secureTextEntry autoCapitalize="none" autoCorrect={false} placeholder={keys[p] ? '•••••••• (saved)' : 'Paste key'} placeholderTextColor={colors.muted} />
              <Button title={keyDraft[p] ? 'Save' : keys[p] ? 'Remove' : 'Save'} disabled={!keyDraft[p] && !keys[p]} onPress={async () => { await setKey(p, keyDraft[p]); setKeyDraft({ ...keyDraft, [p]: '' }); }} />
            </View>
          </View>
        ))}
        <Text style={{ color: colors.muted, marginTop: 12, marginBottom: 6 }}>Model</Text>
        <Choice value={MODELS[settings.provider].includes(settings.model) ? settings.model : MODELS[settings.provider][0]} onChange={(v) => change({ model: v })} options={MODELS[settings.provider].map((m) => ({ value: m, label: m }))} />
        <Text style={{ color: colors.muted, marginVertical: 6 }}>Style</Text>
        <Choice value={settings.style} onChange={(v) => change({ style: v })} options={STYLES} />
        <Text style={{ color: colors.muted, marginVertical: 6 }}>Length</Text>
        <Choice value={settings.length} onChange={(v) => change({ length: v })} options={LENGTHS} />
        <Text style={{ color: colors.muted, marginVertical: 6 }}>Language</Text>
        <Choice value={settings.language} onChange={(v) => change({ language: v })} options={LANGUAGES} />
        <Text style={{ color: colors.muted, fontSize: 12, marginTop: 12 }}>YouTube videos need a Gemini key, and PDFs a Claude or Gemini key. Everything goes only to the provider you pick (or your other key if it can't), using your key.</Text>

        <Label>Setup</Label>
        <View style={{ alignSelf: 'flex-start' }}><Button title="Run setup again" onPress={() => router.push('/setup')} /></View>

        <Label>About</Label>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <Text style={{ color: colors.muted, fontFamily: 'monospace', flex: 1 }}>TL;DM {appVersion().label}</Text>
          <Button title="About TL;DM" onPress={() => router.push('/about')} />
        </View>
      </Card>
    </ScrollView>
  );
}
