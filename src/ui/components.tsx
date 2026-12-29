import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, fonts } from './theme';

export function Screen({ children, dark, bottomInset }: { children: ReactNode; dark?: boolean; bottomInset?: boolean }) {
  return (
    <SafeAreaView
      edges={bottomInset ? ['top', 'bottom'] : ['top']}
      style={{ flex: 1, backgroundColor: dark ? colors.ink : colors.bg }}
    >
      <ScrollView
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.screen}
      >
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

type Tone = 'ink' | 'muted' | 'light' | 'lightMuted' | 'green' | 'lime';
const toneColor: Record<Tone, string> = {
  ink: colors.ink, muted: colors.muted, light: '#FFFFFF', lightMuted: colors.darkMuted, green: colors.green, lime: colors.lime,
};

export function T({ children, size = 14, weight = 'body', tone = 'ink', style }: {
  children: ReactNode;
  size?: number;
  weight?: keyof typeof fonts;
  tone?: Tone;
  style?: StyleProp<TextStyle>;
}) {
  return (
    <Text style={[{ fontFamily: fonts[weight], fontSize: size, lineHeight: Math.round(size * 1.35), color: toneColor[tone] }, style]}>
      {children}
    </Text>
  );
}

export function Card({ children, dark, style }: { children: ReactNode; dark?: boolean; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, dark && { backgroundColor: colors.ink }, style]}>{children}</View>;
}

export function Button({ label, onPress, kind = 'green', disabled, style, accessibilityLabel }: {
  label: string;
  onPress: () => void;
  kind?: 'green' | 'lime' | 'outline' | 'link';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const fill = { green: colors.green, lime: colors.lime, outline: colors.card, link: 'transparent' }[kind];
  const text = { green: '#FFFFFF', lime: colors.ink, outline: colors.ink, link: colors.green }[kind];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: fill, opacity: disabled ? 0.4 : pressed ? 0.75 : 1 },
        kind === 'outline' && { borderWidth: 1, borderColor: colors.border },
        style,
      ]}
    >
      <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: text, textAlign: 'center' }}>{label}</Text>
    </Pressable>
  );
}

/** A selectable pill. `dark` is the style used on the setup screens. */
export function Choice({ label, selected, onPress, dark, style }: {
  label: string;
  selected: boolean;
  onPress: () => void;
  dark?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      aria-pressed={selected}
      onPress={onPress}
      style={[
        styles.choice,
        dark
          ? { borderColor: selected ? colors.lime : colors.darkLine, backgroundColor: selected ? colors.darkSelected : 'transparent' }
          : { borderColor: selected ? colors.green : colors.line, backgroundColor: selected ? colors.tint : colors.card },
        style,
      ]}
    >
      <Text style={{ fontFamily: fonts.semi, fontSize: 14, color: dark ? '#FFFFFF' : colors.ink, textAlign: 'center' }}>{label}</Text>
    </Pressable>
  );
}

export function Choices<V extends string | number>({ options, value, onChange, dark }: {
  options: readonly (readonly [V, string])[];
  value: V | null | undefined;
  onChange: (v: V) => void;
  dark?: boolean;
}) {
  return (
    <View style={styles.row}>
      {options.map(([v, label]) => (
        <Choice key={v} label={label} selected={value === v} onPress={() => onChange(v)} dark={dark} style={{ flexGrow: 1 }} />
      ))}
    </View>
  );
}

export function Segmented<V extends string>({ options, value, onChange }: {
  options: readonly (readonly [V, string])[];
  value: V;
  onChange: (v: V) => void;
}) {
  return (
    <View style={styles.segmented}>
      {options.map(([v, label]) => (
        <Pressable
          key={v}
          accessibilityRole="button"
          accessibilityState={{ selected: v === value }}
          onPress={() => onChange(v)}
          style={[styles.segment, v === value && { backgroundColor: colors.card }]}
        >
          <Text style={{ fontFamily: fonts.semi, fontSize: 13, color: colors.ink }}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function Field({ label, dark, style, ...props }: TextInputProps & { label: string; dark?: boolean }) {
  return (
    <View style={{ flexGrow: 1, flexBasis: 90, gap: 4 }}>
      <T size={13} weight="semi" tone={dark ? 'lightMuted' : 'muted'}>{label}</T>
      <TextInput accessibilityLabel={label} placeholderTextColor={colors.muted} {...props} style={[styles.input, style]} />
    </View>
  );
}

/** Reads a typed number. A comma can be the decimal mark (70,5) or group thousands (1,200). */
export function toNumber(text: string): number | null {
  const n = Number(/^[1-9]\d{0,2},\d{3}$/.test(text.trim()) ? text.trim().replace(',', '') : text.trim().replace(',', '.'));
  return text.trim() && Number.isFinite(n) && n >= 0 ? n : null;
}

export function Bar({ share, dark }: { share: number; dark?: boolean }) {
  const width = `${Math.max(0, Math.min(1, share || 0)) * 100}%` as const;
  return (
    <View style={{ height: 10, borderRadius: 5, backgroundColor: dark ? colors.darkTrack : colors.soft }}>
      <View style={{ width, height: 10, borderRadius: 5, backgroundColor: dark ? colors.lime : colors.green }} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { padding: 20, gap: 14, paddingBottom: 32, width: '100%', maxWidth: 560, alignSelf: 'center', flexGrow: 1 },
  card: { backgroundColor: colors.card, borderRadius: 20, padding: 16, gap: 10 },
  button: { minHeight: 48, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, alignItems: 'center', justifyContent: 'center' },
  choice: { minHeight: 48, borderRadius: 14, borderWidth: 2, paddingHorizontal: 12, paddingVertical: 8, justifyContent: 'center', alignItems: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  segmented: { flexDirection: 'row', gap: 4, backgroundColor: colors.soft, borderRadius: 14, padding: 4 },
  segment: { flex: 1, minHeight: 44, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  input: { minHeight: 48, borderWidth: 1, borderColor: colors.border, borderRadius: 14, paddingHorizontal: 14, fontFamily: fonts.body, fontSize: 15, backgroundColor: colors.card, color: colors.ink },
});
