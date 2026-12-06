import Constants from 'expo-constants';

/** The version baked into this build, e.g. "0.1.2 (3)". */
export function appVersion(): { name: string; code: string; label: string } {
  const cfg = Constants.expoConfig;
  const name = cfg?.version ?? '?';
  const code = String(cfg?.android?.versionCode ?? '');
  return { name, code, label: code ? `${name} (${code})` : name };
}
