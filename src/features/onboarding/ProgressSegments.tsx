import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';

import { colors, radii } from '@/theme';
import { useThemedStyles, type Palette } from '@/theme/appearance';

interface ProgressSegmentsProps {
  count: number;
  /** Zero-based index of the current step. */
  step: number;
}

/**
 * Sign-up progress as one chunky bar, Duolingo style: it springs forward on every step, a glossy
 * stripe runs along its top, and a soft glow flashes when it grows.
 */
export function ProgressSegments({ count, step }: ProgressSegmentsProps) {
  const styles = useThemedStyles(createStyles);
  const target = count > 0 ? (step + 1) / count : 0;
  const progress = useSharedValue(target);
  const glow = useSharedValue(0);
  const previous = useRef(step);

  useEffect(() => {
    progress.set(withSpring(target, { damping: 18, stiffness: 140 }));
    if (step > previous.current) {
      glow.set(withSequence(withTiming(1, { duration: 160 }), withTiming(0, { duration: 520, easing: Easing.out(Easing.quad) })));
    }
    previous.current = step;
  }, [target, step, progress, glow]);

  const fill = useAnimatedStyle(() => ({ width: `${Math.min(Math.max(progress.get(), 0), 1) * 100}%` }));
  const flash = useAnimatedStyle(() => ({ opacity: glow.get() * 0.4 }));

  return (
    <View style={styles.track} accessibilityRole="progressbar" accessibilityValue={{ min: 1, max: count, now: step + 1 }}>
      <Animated.View style={[styles.fill, fill]}>
        <Animated.View style={[styles.flash, flash]} />
        <View style={styles.shine} />
      </Animated.View>
    </View>
  );
}

const createStyles = (home: Palette) =>
  StyleSheet.create({
    track: { flex: 1, height: 14, borderRadius: radii.pill, backgroundColor: home.rim, justifyContent: 'center' },
    fill: {
      height: '100%',
      minWidth: 14,
      borderRadius: radii.pill,
      backgroundColor: colors.primary,
      boxShadow: '0 0 8px rgba(42, 171, 238, 0.45)',
      overflow: 'hidden',
    },
    // Brightens the bar for a moment each time it grows.
    flash: { ...StyleSheet.absoluteFill, backgroundColor: '#FFFFFF' },
    // The highlight along the top that makes the bar look rounded and glossy.
    shine: {
      position: 'absolute',
      top: 3,
      left: 7,
      right: 7,
      height: 3,
      borderRadius: radii.pill,
      backgroundColor: 'rgba(255, 255, 255, 0.45)',
    },
  });
