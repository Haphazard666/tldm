// Android 13+ needs the user's OK before any notification shows ("Sending…", "Sent", problems).
// Earlier builds asked only when Gmail was connected, so phones set up before that never got asked.
import { Linking, PermissionsAndroid, Platform } from 'react-native';

const PERM = 'android.permission.POST_NOTIFICATIONS' as const;
const needsAsk = () => Platform.OS === 'android' && Number(Platform.Version) >= 33;

export async function notificationsAllowed(): Promise<boolean> {
  if (!needsAsk()) return true;
  return PermissionsAndroid.check(PERM).catch(() => true);
}

/** Asks once; if Android won't show the prompt any more, opens TL;DM's system settings. */
export async function allowNotifications(openSettingsIfBlocked = false): Promise<boolean> {
  if (!needsAsk()) return true;
  const r = await PermissionsAndroid.request(PERM).catch(() => null);
  if (r === PermissionsAndroid.RESULTS.GRANTED) return true;
  if (openSettingsIfBlocked && r === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) await Linking.openSettings().catch(() => null);
  return false;
}
