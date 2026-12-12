// The quick "it's on its way" moment after a share: the shared item, as a little envelope,
// drops into the robot's mail slot, then TL;DM gets out of the way (about 1.2 s, tap to skip).
import { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, Text, View } from 'react-native';
import { useApp } from './AppState';
import { useShareQueue } from './ShareQueue';
import { MONO } from './theme';

const ICON = require('../../assets/icon.png');

export function SendFlash() {
  const { flash, flashDone } = useShareQueue();
  if (!flash) return null;
  return <Flash key={flash.id} title={flash.title} count={flash.count} onDone={flashDone} />;
}

function Flash({ title, count, onDone }: { title: string; count: number; onDone: () => void }) {
  const { colors } = useApp();
  const bg = useRef(new Animated.Value(0)).current;
  const bot = useRef(new Animated.Value(0)).current;
  const env = useRef(new Animated.Value(0)).current;
  const done = useRef(new Animated.Value(0)).current;
  const finished = useRef(false);
  const finish = () => {
    if (finished.current) return;
    finished.current = true;
    onDone();
  };

  useEffect(() => {
    const anim = Animated.sequence([
      Animated.parallel([
        Animated.timing(bg, { toValue: 1, duration: 120, useNativeDriver: true }),
        Animated.spring(bot, { toValue: 1, friction: 5, tension: 120, useNativeDriver: true }),
      ]),
      Animated.timing(env, { toValue: 1, duration: 480, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
      Animated.timing(done, { toValue: 1, duration: 160, useNativeDriver: true }),
      Animated.delay(380),
    ]);
    anim.start(finish);
    return () => anim.stop();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // The envelope starts low and large, then shrinks into the slot near the robot's middle.
  const envStyle = {
    opacity: env.interpolate({ inputRange: [0, 0.85, 1], outputRange: [1, 1, 0] }),
    transform: [
      { translateY: env.interpolate({ inputRange: [0, 1], outputRange: [150, -6] }) },
      { scale: env.interpolate({ inputRange: [0, 1], outputRange: [1, 0.18] }) },
      { rotate: env.interpolate({ inputRange: [0, 0.5, 1], outputRange: ['-4deg', '3deg', '0deg'] }) },
    ],
  };
  // A small hop when the envelope lands.
  const botStyle = {
    opacity: bot,
    transform: [
      { scale: bot.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] }) },
      { translateY: done.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, -10, 0] }) },
    ],
  };

  return (
    <Animated.View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.void, opacity: bg }}>
      <Pressable onPress={finish} style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }} accessibilityRole="button" accessibilityLabel="Sending to your inbox. Tap to close.">
        <View style={{ alignItems: 'center', justifyContent: 'center', height: 260 }}>
          <Animated.Image source={ICON} style={[{ width: 170, height: 170 }, botStyle]} resizeMode="contain" />
          <Animated.View style={[{ position: 'absolute', top: 120, width: 230, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 12, backgroundColor: '#F2F4F3', borderWidth: 2, borderColor: colors.brand }, envStyle]}>
            <Text style={{ color: colors.void, fontSize: 13, fontWeight: '700' }} numberOfLines={2}>✉ {title}</Text>
          </Animated.View>
        </View>
        <Animated.View style={{ opacity: done, marginTop: 18, alignItems: 'center' }}>
          <Text style={{ color: colors.brand, fontFamily: MONO, fontSize: 15, letterSpacing: 0.6 }}>
            {count > 1 ? `${count} ITEMS ON THEIR WAY` : 'ON ITS WAY TO YOUR INBOX'}<Text style={{ color: colors.brand }}> ▌</Text>
          </Text>
          <Text style={{ color: '#8A9490', fontSize: 12, marginTop: 8 }}>You'll get the summary by email in a few seconds.</Text>
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

