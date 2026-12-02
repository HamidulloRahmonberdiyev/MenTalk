import { LinearGradient } from 'expo-linear-gradient';
import { memo, useCallback, useEffect, useRef, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type AccessibilityActionEvent, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  interpolateColor,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { haptics } from '@/services/haptics';
import { radii, spacing } from '@/theme';
import { usePalette, useThemedStyles, type Palette } from '@/theme/appearance';

/** Row height of every wheel; a group's wheels must share it so their rows line up. */
export const WHEEL_ROW = 46;
/** Rows on show: the chosen one in the middle and two either side. */
const VISIBLE_ROWS = 5;
const WHEEL_HEIGHT = WHEEL_ROW * VISIBLE_ROWS;
/** How far a row turns away per row of distance from the middle, like a drum. */
const TILT_PER_ROW = 23;

export interface WheelItem<T extends string | number> {
  value: T;
  label: string;
}

interface WheelPickerProps<T extends string | number> {
  items: readonly WheelItem<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Read by screen readers, which turn the wheel with swipe up / down. */
  accessibilityLabel: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * One drum-style column, iOS picker style: rows snap into the middle, tilt and fade away from it,
 * and every row that passes the middle ticks a haptic. Turning it reports each value it passes, so a
 * parent can show the result live (an age, a time). Use it inside a `WheelGroup`, which draws the
 * selection band and the faded edges once for all its columns.
 *
 * Plain React Native scrolling and Reanimated only, so it runs everywhere, Expo Go included.
 */
export function WheelPicker<T extends string | number>({ items, value, onChange, accessibilityLabel, style }: WheelPickerProps<T>) {
  const styles = useThemedStyles(createStyles);
  const scroll = useAnimatedRef<Animated.ScrollView>();
  const index = Math.max(0, items.findIndex((item) => item.value === value));
  const offset = useSharedValue(index * WHEEL_ROW);
  const count = useSharedValue(items.length);
  /** The row in the middle, as the scroll position last left it. Starts on the value, so mounting never ticks. */
  const current = useSharedValue(index);
  /** The row this wheel itself last reported: a parent echoing it back must not move the wheel mid-turn. */
  const reported = useRef(-1);
  /** Scrolling only works once the view is laid out, so the first value is applied again then. */
  const placed = useRef(false);
  const latest = useRef({ items, onChange });

  useEffect(() => {
    latest.current = { items, onChange };
    count.set(items.length);
  }, [items, onChange, count]);

  const report = useCallback((next: number) => {
    const item = latest.current.items[next];
    if (!item) return;
    reported.current = next;
    haptics.selection();
    latest.current.onChange(item.value);
  }, []);

  /** Moves the wheel to `target` without reporting it: the value came from outside. */
  const jumpTo = useCallback(
    (target: number) => {
      reported.current = target;
      current.set(target);
      offset.set(target * WHEEL_ROW);
      scroll.current?.scrollTo({ y: target * WHEEL_ROW, animated: false });
    },
    [current, offset, scroll],
  );

  // A value set from outside (the first one, a day cut to fit a shorter month, a preset) moves the wheel.
  useEffect(() => {
    if (index !== reported.current) jumpTo(index);
  }, [index, jumpTo]);

  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      offset.set(event.contentOffset.y);
      const next = Math.min(Math.max(Math.round(event.contentOffset.y / WHEEL_ROW), 0), count.get() - 1);
      if (next === current.get()) return;
      current.set(next);
      scheduleOnRN(report, next);
    },
  });

  const onAccessibilityAction = ({ nativeEvent }: AccessibilityActionEvent) => {
    const step = nativeEvent.actionName === 'increment' ? 1 : nativeEvent.actionName === 'decrement' ? -1 : 0;
    const next = Math.min(Math.max(index + step, 0), items.length - 1);
    if (!step || next === index) return;
    jumpTo(next);
    report(next);
  };

  return (
    <View
      style={[styles.column, style]}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ text: items[index]?.label ?? '' }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={onAccessibilityAction}
    >
      <Animated.ScrollView
        ref={scroll}
        onScroll={onScroll}
        scrollEventThrottle={16}
        snapToInterval={WHEEL_ROW}
        decelerationRate="fast"
        showsVerticalScrollIndicator={false}
        // Inside the sign-up step's own scroll view: Android hands the gesture to the inner one only with this.
        nestedScrollEnabled
        overScrollMode="never"
        contentOffset={{ x: 0, y: index * WHEEL_ROW }}
        onLayout={() => {
          if (placed.current) return;
          placed.current = true;
          jumpTo(index);
        }}
        contentContainerStyle={styles.content}
      >
        {items.map((item, row) => (
          <WheelRow
            key={String(item.value)}
            row={row}
            label={item.label}
            offset={offset}
            onPress={() => scroll.current?.scrollTo({ y: row * WHEEL_ROW, animated: true })}
          />
        ))}
      </Animated.ScrollView>
    </View>
  );
}

const WheelRow = memo(function WheelRow({
  row,
  label,
  offset,
  onPress,
}: {
  row: number;
  label: string;
  offset: SharedValue<number>;
  onPress: () => void;
}) {
  const home = usePalette();
  const styles = useThemedStyles(createStyles);
  const ink = home.text;
  const faded = home.textMuted;

  const turn = useAnimatedStyle(() => {
    // Positive above the middle, negative below, in rows.
    const distance = (offset.get() - row * WHEEL_ROW) / WHEEL_ROW;
    const away = Math.abs(distance);
    return {
      opacity: interpolate(away, [0, 1, 2, 3], [1, 0.62, 0.3, 0.1], Extrapolation.CLAMP),
      transform: [
        { perspective: 520 },
        { rotateX: `${Math.max(-70, Math.min(70, distance * TILT_PER_ROW))}deg` },
        { scale: interpolate(away, [0, 1, 2.5], [1, 0.9, 0.78], Extrapolation.CLAMP) },
      ],
    };
  });

  const color = useAnimatedStyle(() => {
    const away = Math.min(Math.abs((offset.get() - row * WHEEL_ROW) / WHEEL_ROW), 1);
    return { color: interpolateColor(away, [0, 1], [ink, faded]) };
  });

  return (
    <Pressable onPress={onPress} importantForAccessibility="no">
      <Animated.View style={[styles.row, turn]}>
        <Animated.Text numberOfLines={1} adjustsFontSizeToFit style={[styles.label, color]}>
          {label}
        </Animated.Text>
      </Animated.View>
    </Pressable>
  );
});

interface WheelGroupProps {
  children: ReactNode;
  /** What the faded edges blend into: the colour right behind the wheels. */
  fadeColor?: string;
  style?: StyleProp<ViewStyle>;
}

/** Wheels side by side over one shared selection band, with their top and bottom faded out. */
export function WheelGroup({ children, fadeColor, style }: WheelGroupProps) {
  const home = usePalette();
  const styles = useThemedStyles(createStyles);
  const edge = fadeColor ?? home.panel;
  // The same colour fully see-through: fading to plain 'transparent' greys out on iOS.
  const clear = /^#[0-9a-f]{6}$/i.test(edge) ? `${edge}00` : 'rgba(0,0,0,0)';
  return (
    <View style={[styles.group, style]}>
      <View pointerEvents="none" style={styles.band} />
      <View style={styles.columns}>{children}</View>
      <LinearGradient pointerEvents="none" colors={[edge, clear]} style={[styles.fade, styles.fadeTop]} />
      <LinearGradient pointerEvents="none" colors={[clear, edge]} style={[styles.fade, styles.fadeBottom]} />
    </View>
  );
}

const createStyles = (home: Palette) =>
  StyleSheet.create({
    group: { height: WHEEL_HEIGHT, justifyContent: 'center' },
    columns: { ...StyleSheet.absoluteFill, flexDirection: 'row', paddingHorizontal: spacing.sm },
    column: { flex: 1, height: WHEEL_HEIGHT },
    content: { paddingVertical: (WHEEL_HEIGHT - WHEEL_ROW) / 2 },
    band: {
      height: WHEEL_ROW,
      marginHorizontal: spacing.sm,
      borderRadius: radii.md,
      borderWidth: 2,
      borderColor: home.accent,
      backgroundColor: home.selected,
    },
    row: { height: WHEEL_ROW, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xs },
    label: { fontSize: 21, lineHeight: 28, fontWeight: '800', textAlign: 'center' },
    fade: { position: 'absolute', left: 0, right: 0, height: WHEEL_ROW * 1.6 },
    fadeTop: { top: 0 },
    fadeBottom: { bottom: 0 },
  });
