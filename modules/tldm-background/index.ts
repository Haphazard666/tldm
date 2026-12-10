// Lets a share finish after the screen closes: moves TL;DM to the background and keeps the
// process alive with a short foreground service ("Sending to your inbox…" notification).
import { AppRegistry, Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

type Native = {
  moveToBack(): boolean;
  startSending(text: string): boolean;
  stopSending(): boolean;
  notify(title: string, text: string, kind: string): boolean;
};
const native = Platform.OS === 'android' ? requireOptionalNativeModule<Native>('TldmBackground') : null;

export const moveToBack = () => native?.moveToBack() ?? false;

// The native side starts this headless task while sending so JS timers keep running in the
// background (React Native pauses them otherwise). It ends when stopSending resolves it.
let release: (() => void) | null = null;
if (native) {
  AppRegistry.registerHeadlessTask('TldmKeepAlive', () => () =>
    new Promise<void>((resolve) => {
      release?.();
      release = resolve;
    }),
  );
}

export const startSending = (text: string) => native?.startSending(text) ?? false;
export const stopSending = () => {
  release?.();
  release = null;
  return native?.stopSending() ?? false;
};
export type NoticeKind = 'sent' | 'problem';
export const notify = (title: string, text: string, kind: NoticeKind = 'problem') => native?.notify(title, text, kind) ?? false;
