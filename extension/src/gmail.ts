// Sends from the Google account Chrome is signed in to, with the send-only scope.
// chrome.identity needs the manifest's oauth2 client (a "Chrome extension" client in Google Cloud).
import { buildMime, type Attachment } from '../../src/lib/mime.ts';

async function token(interactive: boolean): Promise<string> {
  try {
    const r = await chrome.identity.getAuthToken({ interactive });
    if (!r?.token) throw new Error('no token');
    return r.token;
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    if (/client id|oauth2/i.test(msg)) throw new Error("Gmail isn't set up in this build yet.");
    throw new Error('Not connected to Gmail. Open TL;DM options and connect Gmail.');
  }
}

/** Interactive: shows Google's consent screen. Returns true when connected. */
export async function connect(): Promise<boolean> {
  await token(true);
  return true;
}
export async function isConnected(): Promise<boolean> {
  return token(false).then(() => true, () => false);
}
export async function disconnect() {
  const t = await token(false).catch(() => null);
  if (t) await chrome.identity.removeCachedAuthToken({ token: t });
}

export async function sendMail(m: { to: string[]; subject: string; text: string; html: string; attachments?: Attachment[] }) {
  const t = await token(false);
  const res = await fetch('https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=media', {
    method: 'POST',
    headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'message/rfc822' },
    body: buildMime(m),
  });
  if (res.ok) return;
  if (res.status === 401 || res.status === 403) {
    await chrome.identity.removeCachedAuthToken({ token: t }).catch(() => {});
    throw new Error('Gmail refused the send. Reconnect Gmail in TL;DM options.');
  }
  throw new Error(`Gmail returned ${res.status}.`);
}
