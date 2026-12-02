import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut, ZoomIn, useReducedMotion } from 'react-native-reanimated';

import { AppText } from '@/components/ui/AppText';
import { useT, type TranslationKey } from '@/i18n';
import { haptics } from '@/services/haptics';
import { colors, radii, spacing } from '@/theme';
import { usePalette, useThemedStyles, type Palette } from '@/theme/appearance';

const STEPS = ['onb.plan.step.level', 'onb.plan.step.topics', 'onb.plan.step.goal', 'onb.plan.step.tutor'] as const satisfies readonly TranslationKey[];
/** Long enough to read each line as it ticks, short enough not to feel like a loading screen. */
const STEP_MS = 620;

interface PlanRevealProps {
  /** Called once every line has ticked, when the plan itself appears. */
  onReady: () => void;
  /** The plan card. */
  children: ReactNode;
}

/**
 * The last sign-up step builds the plan in front of the learner: four lines tick off one after
 * another, then the plan card rises in. A beat of anticipation makes the result feel made for them.
 */
export function PlanReveal({ onReady, children }: PlanRevealProps) {
  const t = useT();
  const home = usePalette();
  const styles = useThemedStyles(createStyles);
  const reduceMotion = useReducedMotion();
  const [done, setDone] = useState(0);
  const ready = done >= STEPS.length;
  const reported = useRef(false);

  useEffect(() => {
    if (ready) {
      if (!reported.current) {
        reported.current = true;
        onReady();
      }
      return;
    }
    const timer = setTimeout(
      () => {
        haptics.light();
        setDone((count) => count + 1);
      },
      reduceMotion ? STEP_MS / 3 : STEP_MS,
    );
    return () => clearTimeout(timer);
  }, [done, ready, reduceMotion, onReady]);

  if (ready) {
    return <Animated.View entering={FadeInDown.duration(520).springify().damping(16)}>{children}</Animated.View>;
  }

  return (
    <Animated.View exiting={FadeOut.duration(180)} style={styles.card} accessibilityLiveRegion="polite">
      {STEPS.map((key, index) => {
        const state = index < done ? 'done' : index === done ? 'active' : 'waiting';
        return (
          <View key={key} style={[styles.row, state === 'waiting' && styles.waiting]}>
            <View style={[styles.mark, state === 'done' && styles.markDone]}>
              {state === 'done' ? (
                <Animated.View entering={ZoomIn.springify().damping(12)}>
                  <Ionicons name="checkmark" size={16} color={colors.onPrimary} />
                </Animated.View>
              ) : state === 'active' ? (
                <ActivityIndicator size="small" color={home.accent} />
              ) : null}
            </View>
            <Animated.View entering={FadeIn.duration(240)} style={styles.flex}>
              <AppText variant="bodyStrong" color={state === 'done' ? home.text : home.textSecondary}>
                {t(key)}
              </AppText>
            </Animated.View>
          </View>
        );
      })}
    </Animated.View>
  );
}

const createStyles = (home: Palette) =>
  StyleSheet.create({
    card: {
      gap: spacing.lg,
      padding: spacing.lg,
      borderRadius: radii.xl,
      borderWidth: 2,
      borderBottomWidth: 6,
      borderColor: home.rim,
      borderBottomColor: home.rimBottom,
      backgroundColor: home.panel,
    },
    row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    waiting: { opacity: 0.45 },
    mark: {
      width: 30,
      height: 30,
      borderRadius: radii.pill,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 2,
      borderColor: home.rim,
    },
    markDone: { borderColor: '#58A700', backgroundColor: '#58CC02' },
    flex: { flex: 1 },
  });
