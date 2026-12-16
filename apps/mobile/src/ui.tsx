/** Field primitives: 56 px targets, icon + word on actions, status colour always paired with a label. */
import Ionicons from '@expo/vector-icons/Ionicons';
import type { MessageKey } from '@msingi/shared';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { useT } from './i18n';
import { theme } from './theme';

export const TextScale = createContext(1);
const useSize = (k: keyof typeof theme.font.size) => theme.font.size[k] * useContext(TextScale);
const c = theme.colors;

/** `scroll={false}` when the content is its own virtualised list (a FlatList inside a ScrollView renders every row). */
export function Screen({ title, children, footer, scroll = true }: { title?: string; children: ReactNode; footer?: ReactNode; scroll?: boolean }) {
  const content = (
    <>
      {title ? <H1>{title}</H1> : null}
      {children}
    </>
  );
  return (
    <View style={s.screen}>
      {scroll ? (
        <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">{content}</ScrollView>
      ) : (
        <View style={[s.body, s.fill]}>{content}</View>
      )}
      {footer ? <View style={s.footer}>{footer}</View> : null}
    </View>
  );
}

export function H1({ children }: { children: ReactNode }) {
  return <Text accessibilityRole="header" style={[s.h1, { fontSize: useSize('2xl') }]}>{children}</Text>;
}
export function H2({ children }: { children: ReactNode }) {
  return <Text accessibilityRole="header" style={[s.h2, { fontSize: useSize('xl') }]}>{children}</Text>;
}
export function Body({ children, muted, bold, tone }: { children: ReactNode; muted?: boolean; bold?: boolean; tone?: 'onTrack' | 'atRisk' | 'delayed' }) {
  const color = tone ? theme.status[tone].textLight : muted ? c.textMuted : c.text;
  return <Text style={{ fontFamily: bold ? theme.font.bodyBold : theme.font.body, fontSize: useSize('lg'), color }}>{children}</Text>;
}

/** Bundled vector icons: the same on every phone, unlike text symbols and emoji. */
export type IconName = keyof typeof Ionicons.glyphMap;
export function Icon({ name, size = 22, color = c.text }: { name: IconName; size?: number; color?: string }) {
  return <Ionicons name={name} size={size * useContext(TextScale)} color={color} accessible={false} />;
}

export function Button({ label, icon, onPress, kind = 'primary', disabled }: { label: string; icon?: IconName; onPress: () => void; kind?: 'primary' | 'secondary'; disabled?: boolean }) {
  const primary = kind === 'primary';
  const color = primary ? c.onAction : c.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [s.button, primary ? s.primary : s.secondary, (pressed || disabled) && { opacity: disabled ? 0.45 : 0.8 }]}
    >
      <View style={s.row}>
        {icon ? <Icon name={icon} color={color} /> : null}
        <Text style={[s.buttonText, { fontSize: useSize('lg'), color }]}>{label}</Text>
      </View>
    </Pressable>
  );
}

export function Chips<T extends string>({ options, value, onChange, label }: { options: [T, string][]; value: T | undefined; onChange: (v: T) => void; label: string }) {
  const size = useSize('md');
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={s.chips}>
      {options.map(([v, text]) => {
        const on = v === value;
        return (
          <Pressable key={v} accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={() => onChange(v)} style={[s.chip, on && s.chipOn]}>
            <Text style={{ fontFamily: on ? theme.font.bodyBold : theme.font.body, fontSize: size, color: on ? c.onAction : c.text }}>{on ? '✓ ' : ''}{text}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Tap-first number entry: − and + with a typed value for big quantities. */
export function Stepper({ label, value, onChange, step = 1, max = 1_000_000 }: { label: string; value: number; onChange: (v: number) => void; step?: number; max?: number }) {
  const size = useSize('xl');
  const set = (v: number) => onChange(Math.min(max, Math.max(0, Math.round(v * 100) / 100)));
  return (
    <View style={s.stepper}>
      <Text style={[s.label, { fontSize: useSize('md') }]}>{label}</Text>
      <View style={s.stepRow}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${label} −`} onPress={() => set(value - step)} style={s.stepBtn}><Text style={[s.stepSign, { fontSize: size }]}>−</Text></Pressable>
        <TextInput accessibilityLabel={label} keyboardType="decimal-pad" value={String(value)} onChangeText={(t) => set(Number(t.replace(',', '.')) || 0)} style={[s.stepValue, { fontSize: size }]} />
        <Pressable accessibilityRole="button" accessibilityLabel={`${label} +`} onPress={() => set(value + step)} style={s.stepBtn}><Text style={[s.stepSign, { fontSize: size }]}>+</Text></Pressable>
      </View>
    </View>
  );
}

export function Field({ label, ...props }: { label: string } & TextInputProps) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={[s.label, { fontSize: useSize('md') }]}>{label}</Text>
      <TextInput accessibilityLabel={label} placeholderTextColor={c.textMuted} style={[s.input, { fontSize: useSize('lg') }, props.multiline && { minHeight: 96, textAlignVertical: 'top' }]} {...props} />
    </View>
  );
}

export function Card({ children, tone }: { children: ReactNode; tone?: 'atRisk' | 'delayed' | 'onTrack' }) {
  return <View style={[s.card, tone && { borderLeftWidth: 6, borderLeftColor: theme.status[tone].fill }]}>{children}</View>;
}

/** Status badge: colour, icon and word together, never colour alone. */
export function Badge({ tone, label }: { tone: keyof typeof theme.status; label: string }) {
  const icon = { onTrack: '✓', atRisk: '!', delayed: '✕', notStarted: '○', info: 'i' }[tone];
  return <Text style={[s.badge, { backgroundColor: theme.status[tone].fill, color: theme.status[tone].on, fontSize: useSize('sm') }]}>{icon} {label}</Text>;
}

/** Big square action for the home screen: icon over a word, at least 96 px tall. */
export function Tile({ label, icon, onPress, tone = 'plain' }: { label: string; icon: IconName; onPress: () => void; tone?: 'action' | 'danger' | 'plain' }) {
  const bg = tone === 'action' ? c.action : tone === 'danger' ? theme.status.delayed.fill : c.surfaceRaised;
  const fg = tone === 'plain' ? c.text : tone === 'action' ? c.onAction : theme.status.delayed.on;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [s.tile, { backgroundColor: bg, borderColor: tone === 'plain' ? c.border : bg }, pressed && { opacity: 0.8 }]}>
      <Icon name={icon} size={30} color={fg} />
      <Text style={[s.buttonText, { fontSize: useSize('md'), color: fg, textAlign: 'center' }]}>{label}</Text>
    </Pressable>
  );
}

/** Where the person is in a multi-step form: one bar per step, done steps filled. */
export function StepBar({ count, at, label }: { count: number; at: number; label: string }) {
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 1, max: count, now: at + 1 }} style={s.steps}>
      {Array.from({ length: count }, (_, i) => <View key={i} style={[s.stepSeg, { backgroundColor: i <= at ? c.action : c.border }]} />)}
    </View>
  );
}

/** Full-screen sheet with a close button; works the same on phones and in the browser preview. */
export function Sheet({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const t = useT();
  return (
    <Modal visible={open} animationType="slide" onRequestClose={onClose}>
      <View style={[s.screen, { paddingTop: 8 }]}>
        <View style={s.sheetHead}>
          <View style={{ flex: 1 }}><H2>{title}</H2></View>
          <Pressable accessibilityRole="button" accessibilityLabel={t('log.close')} onPress={onClose} style={s.iconBtn}><Icon name="close" size={28} /></Pressable>
        </View>
        {children}
      </View>
    </Modal>
  );
}

/** Pick one item from a long list: search box on top, big rows, virtualised. */
export function Picker({ open, title, items, onPick, onClose }: { open: boolean; title: string; items: { id: string; label: string; sub?: string }[]; onPick: (id: string) => void; onClose: () => void }) {
  const t = useT();
  const [q, setQ] = useState('');
  const size = useSize('lg');
  const needle = q.trim().toLowerCase();
  const shown = needle ? items.filter((i) => `${i.label} ${i.sub ?? ''}`.toLowerCase().includes(needle)) : items;
  return (
    <Sheet open={open} title={title} onClose={() => { setQ(''); onClose(); }}>
      <View style={{ paddingHorizontal: 16 }}><SearchBox value={q} onChange={setQ} placeholder={t('log.search')} /></View>
      <FlatList
        data={shown}
        keyExtractor={(i) => i.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, gap: 8 }}
        renderItem={({ item }) => (
          <Pressable accessibilityRole="button" onPress={() => { setQ(''); onPick(item.id); }} style={({ pressed }) => [s.pickRow, pressed && { opacity: 0.7 }]}>
            <Text style={{ fontFamily: theme.font.bodyBold, fontSize: size, color: c.text }}>{item.label}</Text>
            {item.sub ? <Text style={{ fontFamily: theme.font.body, fontSize: size * 0.85, color: c.textMuted }}>{item.sub}</Text> : null}
          </Pressable>
        )}
      />
    </Sheet>
  );
}

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <View style={[s.input, s.row, { paddingHorizontal: 12 }]}>
      <Icon name="search" color={c.textMuted} />
      <TextInput accessibilityLabel={placeholder} placeholder={placeholder} placeholderTextColor={c.textMuted} value={value} onChangeText={onChange}
        style={{ flex: 1, minHeight: theme.touch - 4, fontFamily: theme.font.body, fontSize: useSize('lg'), color: c.text }} autoCorrect={false} />
    </View>
  );
}

export function useLabel() {
  const t = useT();
  return (key: string) => t(key as MessageKey);
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.surface },
  body: { padding: 16, gap: 16, paddingBottom: 32 },
  fill: { flex: 1, paddingBottom: 0 },
  footer: { padding: 12, gap: 8, borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.surface },
  h1: { fontFamily: theme.font.heading, color: c.text },
  h2: { fontFamily: theme.font.heading, color: c.text },
  button: { minHeight: theme.touch, borderRadius: theme.radius.md, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 20 },
  primary: { backgroundColor: c.action },
  secondary: { borderWidth: 2, borderColor: c.border, backgroundColor: c.surface },
  buttonText: { fontFamily: theme.font.bodyBold },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: theme.touch, paddingHorizontal: 16, borderRadius: theme.radius.md, borderWidth: 2, borderColor: c.border, justifyContent: 'center' },
  chipOn: { backgroundColor: theme.charcoal[900], borderColor: theme.charcoal[900] },
  stepper: { gap: 4 },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepBtn: { width: theme.touch, height: theme.touch, borderRadius: theme.radius.md, borderWidth: 2, borderColor: c.border, alignItems: 'center', justifyContent: 'center' },
  stepSign: { fontFamily: theme.font.bodyBold, color: c.text },
  stepValue: { flex: 1, minHeight: theme.touch, borderWidth: 2, borderColor: c.border, borderRadius: theme.radius.md, textAlign: 'center', fontFamily: theme.font.bodyBold, color: c.text },
  label: { fontFamily: theme.font.bodyBold, color: c.textMuted },
  input: { minHeight: theme.touch, borderWidth: 2, borderColor: c.border, borderRadius: theme.radius.md, paddingHorizontal: 12, fontFamily: theme.font.body, color: c.text },
  card: { borderWidth: 1, borderColor: c.border, borderRadius: theme.radius.lg, padding: 16, gap: 8, backgroundColor: c.surfaceRaised },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  tile: { flexBasis: '47%', flexGrow: 1, minHeight: 104, borderRadius: theme.radius.lg, borderWidth: 2, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 12 },
  steps: { flexDirection: 'row', gap: 4 },
  stepSeg: { flex: 1, height: 6, borderRadius: 3 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8, gap: 8 },
  iconBtn: { width: theme.touch, height: theme.touch, alignItems: 'center', justifyContent: 'center' },
  pickRow: { minHeight: theme.touch, justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 10, borderWidth: 1, borderColor: c.border, borderRadius: theme.radius.md, backgroundColor: c.surfaceRaised },
  badge: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2, borderRadius: theme.radius.sm, fontFamily: theme.font.bodyBold, overflow: 'hidden' },
});
