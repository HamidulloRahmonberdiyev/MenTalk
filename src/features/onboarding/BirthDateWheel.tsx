import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';

import { AppText } from '@/components/ui/AppText';
import { WheelGroup, WheelPicker, type WheelItem } from '@/components/ui/WheelPicker';
import { useT, type Translate, type TranslationKey } from '@/i18n';
import { radii, spacing } from '@/theme';
import { usePalette, useThemedStyles, type Palette } from '@/theme/appearance';

import { birthYears, clampBirth, daysInMonth, parseBirth, type BirthDate } from './birthDate';

/** The calendar's month names, already translated for the activity screen. */
const MONTH_KEYS = [
  'activity.month.1',
  'activity.month.2',
  'activity.month.3',
  'activity.month.4',
  'activity.month.5',
  'activity.month.6',
  'activity.month.7',
  'activity.month.8',
  'activity.month.9',
  'activity.month.10',
  'activity.month.11',
  'activity.month.12',
] as const satisfies readonly TranslationKey[];

/** The same months as they read inside a date ("15 июня"). */
const MONTH_OF_KEYS = [
  'activity.monthOf.1',
  'activity.monthOf.2',
  'activity.monthOf.3',
  'activity.monthOf.4',
  'activity.monthOf.5',
  'activity.monthOf.6',
  'activity.monthOf.7',
  'activity.monthOf.8',
  'activity.monthOf.9',
  'activity.monthOf.10',
  'activity.monthOf.11',
  'activity.monthOf.12',
] as const satisfies readonly TranslationKey[];

/** "15 June 2001", in the interface language. */
export const formatBirth = (t: Translate, { day, month, year }: BirthDate): string => `${day} ${t(MONTH_OF_KEYS[month - 1])} ${year}`;

interface BirthDateWheelProps {
  value: BirthDate;
  onChange: (value: BirthDate) => void;
  /** Whether the learner has turned a wheel yet; until then a hint replaces the age. */
  touched?: boolean;
}

/** Day, month name and year on three drum wheels in a card, with the resulting age shown live underneath. */
export function BirthDateWheel({ value, onChange, touched = true }: BirthDateWheelProps) {
  const t = useT();
  const home = usePalette();
  const styles = useThemedStyles(createStyles);

  const days = useMemo<WheelItem<number>[]>(
    () => Array.from({ length: daysInMonth(value.year, value.month) }, (_, index) => ({ value: index + 1, label: String(index + 1) })),
    [value.year, value.month],
  );
  const months = useMemo<WheelItem<number>[]>(() => MONTH_KEYS.map((key, index) => ({ value: index + 1, label: t(key) })), [t]);
  const years = useMemo<WheelItem<number>[]>(() => birthYears().map((year) => ({ value: year, label: String(year) })), []);

  // A shorter month or a non-leap February pulls the day back into range.
  const change = (part: Partial<BirthDate>) => onChange(clampBirth({ ...value, ...part }));
  const parsed = parseBirth(value);

  return (
    <View style={styles.wrap}>
      <View style={styles.card}>
        <WheelGroup>
          <WheelPicker items={days} value={value.day} onChange={(day) => change({ day })} accessibilityLabel={t('onb.birth.dayLabel')} style={styles.day} />
          <WheelPicker items={months} value={value.month} onChange={(month) => change({ month })} accessibilityLabel={t('onb.birth.monthLabel')} style={styles.month} />
          <WheelPicker items={years} value={value.year} onChange={(year) => change({ year })} accessibilityLabel={t('onb.birth.yearLabel')} style={styles.year} />
        </WheelGroup>
      </View>

      <View style={styles.footer} accessibilityLiveRegion="polite">
        {!touched ? (
          <AppText variant="caption" color={home.textMuted} style={styles.center}>
            {t('onb.birth.hint')}
          </AppText>
        ) : parsed ? (
          // Re-keyed on the age, so it pops each time the age changes.
          <Animated.View key={parsed.age} entering={ZoomIn.springify().damping(14)} style={styles.age}>
            <AppText style={styles.ageEmoji}>🎂</AppText>
            <AppText variant="bodyStrong" color={home.accent}>
              {t('onb.birth.age', { n: parsed.age })}
            </AppText>
          </Animated.View>
        ) : (
          <AppText variant="caption" color={home.dangerInk} style={styles.center}>
            {t('onb.birth.invalid')}
          </AppText>
        )}
      </View>
    </View>
  );
}

const createStyles = (home: Palette) =>
  StyleSheet.create({
    wrap: { gap: spacing.md },
    card: {
      paddingVertical: spacing.sm,
      borderRadius: radii.xl,
      borderWidth: 2,
      borderBottomWidth: 6,
      borderColor: home.rim,
      borderBottomColor: home.rimBottom,
      backgroundColor: home.panel,
    },
    day: { flex: 0.8 },
    month: { flex: 1.6 },
    year: { flex: 1.1 },
    footer: { minHeight: 40, alignItems: 'center', justifyContent: 'center' },
    center: { textAlign: 'center' },
    age: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingVertical: spacing.sm,
      paddingHorizontal: spacing.lg,
      borderRadius: radii.pill,
      backgroundColor: home.selected,
    },
    ageEmoji: { fontSize: 18, lineHeight: 24 },
  });
