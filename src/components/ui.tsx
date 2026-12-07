import { Image, Pressable, Text, View, type TextStyle, type ViewStyle } from 'react-native';
import { useApp } from './AppState';
import { MONO } from './theme';

export function Masthead() {
  const { colors } = useApp();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.void, borderRadius: 14, padding: 12, marginBottom: 14 }}>
      <Image source={require('../../assets/icon.png')} style={{ width: 52, height: 52, borderRadius: 12 }} accessibilityIgnoresInvertColors />
      <View>
        <Image source={require('../../assets/wordmark.png')} style={{ width: 120, height: 31 }} accessibilityLabel="TL;DM" />
        <Text style={{ color: colors.brandDim, fontFamily: MONO, fontSize: 10, letterSpacing: 0.8, marginTop: 4 }}>READ IT LATER. ALLEGEDLY.</Text>
      </View>
    </View>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const { colors } = useApp();
  return <View style={[{ backgroundColor: colors.card, borderColor: colors.line, borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 14 }, style]}>{children}</View>;
}

export function Label({ children }: { children: React.ReactNode }) {
  const { colors } = useApp();
  return <Text style={{ color: colors.muted, fontSize: 11, letterSpacing: 0.9, textTransform: 'uppercase', fontWeight: '600', marginTop: 16, marginBottom: 6 }}>{children}</Text>;
}

export function Button({ title, onPress, primary, disabled, testID }: { title: string; onPress: () => void; primary?: boolean; disabled?: boolean; testID?: string }) {
  const { colors } = useApp();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      testID={testID}
      accessibilityRole="button"
      style={({ pressed }) => ({
        minHeight: 40, paddingHorizontal: 16, borderRadius: 999, justifyContent: 'center', alignItems: 'center', opacity: disabled ? 0.5 : pressed ? 0.8 : 1,
        backgroundColor: primary ? colors.brand : colors.card, borderWidth: 1, borderColor: primary ? 'transparent' : colors.lineStrong,
      })}
    >
      <Text style={{ color: primary ? colors.void : colors.fg, fontWeight: primary ? '700' : '500' }}>{title}</Text>
    </Pressable>
  );
}

/** A row of choices, used instead of a dropdown. */
export function Choice<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  const { colors } = useApp();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: on ? colors.brandDim : colors.lineStrong, backgroundColor: on ? (colors.dark ? 'rgba(61,255,110,0.12)' : 'rgba(26,127,55,0.10)') : 'transparent' }}
          >
            <Text style={{ color: on ? (colors.dark ? colors.brand : colors.brandDim) : colors.fg, fontWeight: on ? '700' : '400' }}>{on ? '● ' : ''}{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export const textStyle = (c: { fg: string }): TextStyle => ({ color: c.fg, fontSize: 15, lineHeight: 22 });
