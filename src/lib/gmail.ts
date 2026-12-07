// Sends from the user's own Gmail with the send-only scope. Google Sign-In gives a short-lived
// access token; the message goes up as raw RFC 822 (media upload allows up to 35 MB).
import { GoogleSignin, isSuccessResponse } from '@react-native-google-signin/google-signin';
import Constants from 'expo-constants';
import { buildMime, type Attachment } from './mime';

export const GMAIL_SEND = 'https://www.googleapis.com/auth/gmail.send';

export function configureGoogle() {
  // The web client ID comes from app.json "extra" (Google Cloud > Credentials). The Android
  // client is matched by package name + signing SHA-1, so it needs no ID here.
  const webClientId = Constants.expoConfig?.extra?.googleWebClientId as string | undefined;
  GoogleSignin.configure({ scopes: [GMAIL_SEND], ...(webClientId ? { webClientId } : {}) });
}

export async function signIn(): Promise<string | null> {
  await GoogleSignin.hasPlayServices();
  const res = await GoogleSignin.signIn();
  return isSuccessResponse(res) ? res.data.user.email : null;
}

// Google Sign-In rejects a second signInSilently while one is running, so share one call.
let silentCall: ReturnType<typeof GoogleSignin.signInSilently> | null = null;
const signInSilently = () => (silentCall ??= GoogleSignin.signInSilently().finally(() => { silentCall = null; }));

export async function currentAccount(): Promise<string | null> {
  const res = await signInSilently();
  return res.type === 'success' ? res.data.user.email : null;
}

export const signOut = () => GoogleSignin.signOut();

export async function sendMail(m: { to: string[]; subject: string; text: string; html: string; attachments?: Attachment[] }) {
  const silent = await signInSilently();
  if (silent.type !== 'success') throw new Error('Not signed in to Gmail. Open TL;DM settings and connect Gmail.');
  const { accessToken } = await GoogleSignin.getTokens();
  const raw = buildMime(m);
  const res = await fetch('https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=media', {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'message/rfc822' },
    body: raw,
  });
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      await GoogleSignin.clearCachedAccessToken(accessToken).catch(() => {});
      throw new Error('Gmail refused the send. Reconnect Gmail in settings.');
    }
    throw new Error(`Gmail returned ${res.status}.`);
  }
}
