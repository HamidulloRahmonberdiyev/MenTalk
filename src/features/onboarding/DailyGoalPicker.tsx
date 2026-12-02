import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';

import { AppText } from '@/components/ui/AppText';
import { WheelGroup, WheelPicker, type WheelItem } from '@/components/ui/WheelPicker';
import { useT } from '@/i18n';
import { radii, spacing } from '@/theme';
import { usePalette, useThemedStyles, type Palette } from '@/theme/appearance';

import { Chip } from '../profile/Chip';
import { OptionCard } from './OptionCard';
import { DAILY, DAILY_MAX, DAILY_MIN, DAILY_STEP } from './options';

const CUSTOM_EMOJI = '✏️';

const isPreset = (minutes: number) => DAILY.some((option) => option.minutes === minutes);
const inRange = (minutes: number) => minutes >= DAILY_MIN && minutes <= DAILY_MAX;
/** The nearest value the custom wheel offers. */
const snap = (minutes: number) => Math.min(DAILY_MAX, Math.max(DAILY_MIN, Math.round(minutes / DAILY_STEP) * DAILY_STEP));

interface DailyGoalPickerProps {
  value: number;
  onChange: (minutes: number) => void;
  /** `tiles`: the sign-up grid with what the goal adds up to; `chips`: the compact row on the profile form. */
  variant?: 'tiles' | 'chips';
  /** Called when the custom wheel opens, so a scrolling parent can bring it into view. */
  onExpand?: () => void;
}

/**
 * The daily goal: five ready-made goals and "my own", which opens a minutes wheel (10–60). A goal
 * saved before that range existed (e.g. 5 minutes) shows as custom and is kept until changed.
 */
export function DailyGoalPicker({ value, onChange, variant = 'tiles', onExpand }: DailyGoalPickerProps) {
  const t = useT();
  const home = usePalette();
  const styles = useThemedStyles(createStyles);
  const [wheelOpen, setWheelOpen] = useState(() => !isPreset(value) && inRange(value));
  const customSelected = wheelOpen || !isPreset(value);

  const minutes = useMemo<WheelItem<number>[]>(
    () =>
      Array.from({ length: (DAILY_MAX - DAILY_MIN) / DAILY_STEP + 1 }, (_, index) => {
        const n = DAILY_MIN + index * DAILY_STEP;
        return { value: n, label: t('common.minutes', { n }) };
      }),
    [t],
  );

  const pickPreset = (next: number) => {
    setWheelOpen(false);
    onChange(next);
  };

  const openWheel = () => {
    setWheelOpen(true);
    if (snap(value) !== value) onChange(snap(value));
    onExpand?.();
  };

  const customTitle = t('onb.daily.custom');
  const customValue = customSelected ? t('common.minutes', { n: value }) : t('onb.daily.customRange', { min: DAILY_MIN, max: DAILY_MAX });

  return (
    <View style={styles.wrap}>
      {variant === 'tiles' ? (
        <View style={styles.grid}>
          {DAILY.map(({ minutes: n, emoji }) => (
            <View key={n} style={styles.cell}>
              <OptionCard
                tile
                emoji={emoji}
                title={t('common.minutes', { n })}
                description={t(`onb.daily.${n}`)}
                selected={!customSelected && value === n}
                onPress={() => pickPreset(n)}
              />
            </View>
          ))}
          <View style={styles.cell}>
            <OptionCard tile emoji={CUSTOM_EMOJI} title={customTitle} description={customValue} selected={customSelected} onPress={openWheel} />
          </View>
        </View>
      ) : (
        <View style={styles.chips}>
          {DAILY.map(({ minutes: n, emoji }) => (
            <Chip key={n} emoji={emoji} label={t('common.minutes', { n })} selected={!customSelected && value === n} onPress={() => pickPreset(n)} />
          ))}
          <Chip emoji={CUSTOM_EMOJI} label={customSelected ? customValue : customTitle} selected={customSelected} onPress={openWheel} />
        </View>
      )}

      {wheelOpen ? (
        <Animated.View entering={FadeInDown.duration(320)} style={styles.wheelCard}>
          <AppText variant="captionStrong" color={home.textMuted} style={styles.center}>
            {t('onb.daily.customHint')}
          </AppText>
          <WheelGroup>
            <WheelPicker items={minutes} value={snap(value)} onChange={onChange} accessibilityLabel={customTitle} />
          </WheelGroup>
        </Animated.View>
      ) : null}

      {variant === 'tiles' ? (
        // What the goal adds up to over a year: plain arithmetic, minutes × 365.
        <Animated.View key={value} entering={FadeIn.duration(260)} style={styles.yearly} accessibilityLiveRegion="polite">
          <AppText style={styles.yearlyEmoji}>⏱️</AppText>
          <AppText variant="caption" color={home.textSecondary} style={styles.flex}>
            {t('onb.daily.yearly', { n: value, h: Math.round((value * 365) / 60) })}
          </AppText>
        </Animated.View>
      ) : null}
    </View>
  );
}

const createStyles = (home: Palette) =>
  StyleSheet.create({
    wrap: { gap: spacing.md },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
    cell: { width: '47.5%', flexGrow: 1, flexDirection: 'row' },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    wheelCard: {
      gap: spacing.sm,
      paddingTop: spacing.md,
      paddingBottom: spacing.sm,
      borderRadius: radii.xl,
      borderWidth: 2,
      borderBottomWidth: 6,
      borderColor: home.rim,
      borderBottomColor: home.rimBottom,
      backgroundColor: home.panel,
    },
    center: { textAlign: 'center' },
    yearly: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.lg,
      borderRadius: radii.lg,
      backgroundColor: home.selected,
    },
    yearlyEmoji: { fontSize: 18, lineHeight: 24 },
    flex: { flex: 1 },
  });
