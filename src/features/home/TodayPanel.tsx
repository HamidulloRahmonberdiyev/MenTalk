import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { AppText } from '@/components/ui/AppText';
import { Pressable3D } from '@/components/ui/Pressable3D';
import { useT } from '@/i18n';
import { haptics } from '@/services/haptics';
import { radii, spacing } from '@/theme';
import { easing } from '@/theme/motion';

import { useWeek } from '../activity/useWeek';

interface TodayPanelProps {
  minutes: number;
  goalMinutes: number;
}

const RADIUS = 28;
const DEPTH = 6;
/** Ember, as on the calendar card: the warm face the 3D calendar was drawn for. */
const FACE = ['#FFB648', '#FF6B3D'] as const;
const EDGE = '#C8481E';
/** Browns on the white goal pill. */
const INK = '#4A1D08';
const INK_SOFT = '#7A3410';
const TRACK = '#FFE1CC';
const DONE = '#22B573';
/** A short drop under the big white figure, so it stays crisp on the bright orange. */
const LIFT = { textShadowColor: 'rgba(160, 50, 10, 0.25)', textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 0 };
const CALENDAR_ART = require('@/assets/icons3d/calendar-card.png');
const ART = 118;

const clamp = (value: number) => Math.min(Math.max(value, 0), 1);

/**
 * The top of home, in the same chunky gradient family as the cards below: the streak in big white
 * figures, today's goal on a white pill with its bar, and the 3D calendar in the corner. A tap opens
 * the full calendar.
 */
export function TodayPanel({ minutes, goalMinutes }: TodayPanelProps) {
  const t = useT();
  const { streak } = useWeek();
  const progress = clamp(goalMinutes > 0 ? minutes / goalMinutes : 0);
  const done = goalMinutes > 0 && progress >= 1;
  const hot = streak > 0;
  const goalValue = `${minutes} / ${t('common.minutes', { n: goalMinutes })}`;

  const fill = useSharedValue(0);
  useEffect(() => {
    fill.set(withDelay(200, withTiming(progress, { duration: 900, easing: easing.out })));
  }, [fill, progress]);
  // A short stub stays visible at 0%, so the groove reads as a bar.
  const bar = useAnimatedStyle(() => ({ width: `${Math.max(fill.get(), 0.05) * 100}%` }));

  return (
    <Pressable3D
      accessibilityRole="button"
      accessibilityLabel={[
        hot ? `${t('home.stats.streak')}: ${streak} ${t('home.streakDays')}` : t('activity.card.noStreak'),
        `${t('home.goalTitle')}: ${minutes}/${goalMinutes} ${t('home.min')}`,
        t('activity.open'),
      ].join('. ')}
      onPress={() => {
        haptics.light();
        router.push('/activity');
      }}
      edgeColor={EDGE}
      depth={DEPTH}
      radius={RADIUS}
    >
      <LinearGradient colors={FACE} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.face}>
        <View pointerEvents="none" style={styles.orb} />

        <View style={styles.texts}>
          <AppText color="rgba(255, 255, 255, 0.9)" style={styles.overline} numberOfLines={1}>
            {t('home.stats.streak').toUpperCase()}
          </AppText>

          {hot ? (
            <View style={styles.streakRow}>
              <AppText color="#FFFFFF" style={[styles.streakNumber, LIFT]}>
                {streak}
              </AppText>
              <AppText color="#FFFFFF" style={styles.streakLabel} numberOfLines={1}>
                {t('home.streakDays')}
              </AppText>
            </View>
          ) : (
            <AppText color="#FFFFFF" style={[styles.noStreak, LIFT]} numberOfLines={2}>
              {t('activity.card.noStreak')}
            </AppText>
          )}

          <View style={styles.pill}>
            <View style={styles.pillRow}>
              {/* Longer in Russian ("Сегодняшняя цель"): it shrinks a little rather than cut off. */}
              <AppText
                color={done ? DONE : INK_SOFT}
                style={styles.pillLabel}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
              >
                {done ? t('home.goalDone') : t('home.goalTitle')}
              </AppText>
              <View style={styles.pillValue}>
                {done ? <Ionicons name="checkmark-circle" size={14} color={DONE} /> : null}
                <AppText color={INK} style={styles.pillValueText} numberOfLines={1}>
                  {goalValue}
                </AppText>
              </View>
            </View>
            <View style={styles.track}>
              <Animated.View style={[styles.fill, bar]}>
                <LinearGradient
                  colors={done ? ['#4ADE80', DONE] : FACE}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={StyleSheet.absoluteFill}
                />
              </Animated.View>
            </View>
          </View>
        </View>

        {/* The 3D calendar in the corner, glowing on the ember face like the art on the other cards. */}
        <View style={styles.art} pointerEvents="none">
          <View style={styles.halo} />
          <Image source={CALENDAR_ART} style={styles.artImage} contentFit="contain" transition={150} />
        </View>
      </LinearGradient>
    </Pressable3D>
  );
}

const styles = StyleSheet.create({
  face: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.lg,
    paddingLeft: spacing.xl,
    paddingRight: spacing.lg,
    borderRadius: RADIUS,
    overflow: 'hidden',
  },
  // A pale sun rising behind the top-right corner.
  orb: {
    position: 'absolute',
    width: 190,
    height: 190,
    top: -95,
    right: -40,
    borderRadius: 95,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
  },

  texts: { flex: 1, gap: spacing.sm + 2 },
  overline: { fontSize: 12, lineHeight: 16, fontWeight: '800', letterSpacing: 1 },
  streakRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  streakNumber: { fontSize: 44, lineHeight: 48, fontWeight: '900', letterSpacing: -1 },
  streakLabel: { flexShrink: 1, fontSize: 17, lineHeight: 22, fontWeight: '800' },
  noStreak: { fontSize: 22, lineHeight: 27, fontWeight: '900', letterSpacing: -0.3 },

  pill: {
    gap: 6,
    paddingVertical: 9,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
  },
  pillRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  pillLabel: { flexShrink: 1, fontSize: 13, lineHeight: 16, fontWeight: '700' },
  pillValue: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  pillValueText: { fontSize: 13, lineHeight: 16, fontWeight: '900' },
  track: { height: 7, borderRadius: radii.pill, backgroundColor: TRACK, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radii.pill, overflow: 'hidden' },

  // Taller than the texts beside it; the negative margins keep the card from growing around it.
  art: {
    width: ART,
    height: ART,
    marginVertical: -spacing.sm - 2,
    marginRight: -spacing.xs - 2,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '8deg' }],
  },
  halo: {
    position: 'absolute',
    width: ART * 0.72,
    height: ART * 0.72,
    borderRadius: ART,
    backgroundColor: 'rgba(255, 255, 255, 0.3)',
    boxShadow: '0 0 30px 12px rgba(255, 240, 220, 0.45)',
  },
  artImage: { width: ART, height: ART },
});
