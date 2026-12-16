import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { useData } from '../data';
import { useT } from '../i18n';
import { theme } from '../theme';

/** Always visible: clock while work waits to send, a banner after 24 hours offline. */
export function SyncBar() {
  const t = useT();
  const { status, syncNow } = useData();
  const waiting = status.queued + status.photos;
  const needsYou = status.rejected + status.conflicts;
  const tone = needsYou > 0 ? theme.status.delayed : status.stale ? theme.status.atRisk : waiting > 0 ? theme.status.notStarted : theme.status.onTrack;
  const text = status.running
    ? t('sync.syncing')
    : needsYou > 0
      ? `${needsYou} · ${t('sync.conflict')}`
      : status.stale && waiting > 0
        ? t('sync.offlineLong')
        : waiting > 0
          ? `${waiting} · ${t('sync.queued')}`
          : t('sync.synced');
  // A shape as well as a colour, so the state reads without colour vision.
  const icon = needsYou > 0 ? 'close-circle' : status.stale && waiting > 0 ? 'alert-circle' : waiting > 0 ? 'time' : 'checkmark-circle';
  return (
    <View style={[s.bar, { backgroundColor: tone.fill }]} accessibilityRole="summary" accessibilityLiveRegion="polite">
      {status.running ? null : <Ionicons name={icon} size={22} color={tone.on} accessible={false} />}
      <Text style={[s.text, { color: tone.on }]} numberOfLines={2}>{text}</Text>
      {/* Icon-only so the bar never runs off a narrow screen; the label is read out by screen readers. */}
      <Pressable accessibilityRole="button" accessibilityLabel={t('sync.syncNow')} onPress={() => void syncNow()} disabled={status.running} style={[s.btn, { borderColor: tone.on }]}>
        <Spinner running={status.running} color={tone.on} />
      </Pressable>
    </View>
  );
}

/** ⟳ turns only while sending; still otherwise, and still for people who ask for reduced motion. */
function Spinner({ running, color }: { running: boolean; color: string }) {
  const turn = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!running) return;
    let loop: Animated.CompositeAnimation | null = null;
    let live = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (!live || reduce) return;
      loop = Animated.loop(Animated.timing(turn, { toValue: 1, duration: 900, easing: Easing.linear, useNativeDriver: true }));
      loop.start();
    });
    return () => {
      live = false;
      loop?.stop();
      turn.setValue(0);
    };
  }, [running, turn]);
  const rotate = turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  return <Animated.View style={{ transform: [{ rotate }] }}><Ionicons name="sync" size={24} color={color} /></Animated.View>;
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 6, minHeight: 48 },
  text: { flex: 1, fontFamily: theme.font.bodyBold, fontSize: theme.font.size.md },
  btn: { width: 48, height: 48, borderWidth: 1, borderRadius: theme.radius.md, alignItems: 'center', justifyContent: 'center' },
});
