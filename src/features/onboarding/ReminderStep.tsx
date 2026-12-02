import { Image } from 'expo-image';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';

import { AppText } from '@/components/ui/AppText';
import { WheelGroup, WheelPicker, type WheelItem } from '@/components/ui/WheelPicker';
import { useT } from '@/i18n';
import { radii, spacing } from '@/theme';
import { usePalette, useThemedStyles, type Palette } from '@/theme/appearance';

import { Chip } from '../profile/Chip';
import { formatTime, type ReminderTime } from '../reminders/remindersStore';

const APP_ICON = require('@/assets/images/icon.png');
const MINUTE_STEP = 5;

/** Quick picks over the wheel: morning, lunch, evening, late evening. */
const PRESETS: readonly { time: ReminderTime; emoji: string }[] = [
  { time: { hour: 8, minute: 0 }, emoji: '🌅' },
  { time: { hour: 12, minute: 30 }, emoji: '☀️' },
  { time: { hour: 19, minute: 30 }, emoji: '🌆' },
  { time: { hour: 21, minute: 0 }, emoji: '🌙' },
];

const pad = (value: number) => String(value).padStart(2, '0');

interface ReminderStepProps {
  time: ReminderTime;
  onChange: (time: ReminderTime) => void;
  name: string;
  dailyMinutes: number;
}

/**
 * "When shall I remind you?": quick picks, an hour and minute wheel, and a preview of the very
 * notification that will arrive, so the learner sees what they are turning on before the system asks.
 */
export function ReminderStep({ time, onChange, name, dailyMinutes }: ReminderStepProps) {
  const t = useT();
  const home = usePalette();
  const styles = useThemedStyles(createStyles);

  const hours = useMemo<WheelItem<number>[]>(() => Array.from({ length: 24 }, (_, hour) => ({ value: hour, label: pad(hour) })), []);
  const minutes = useMemo<WheelItem<number>[]>(
    () => Array.from({ length: 60 / MINUTE_STEP }, (_, index) => ({ value: index * MINUTE_STEP, label: pad(index * MINUTE_STEP) })),
    [],
  );

  return (
    <View style={styles.wrap}>
      <View style={styles.presets}>
        {PRESETS.map((preset) => (
          <Chip
            key={formatTime(preset.time)}
            emoji={preset.emoji}
            label={formatTime(preset.time)}
            selected={preset.time.hour === time.hour && preset.time.minute === time.minute}
            onPress={() => onChange(preset.time)}
          />
        ))}
      </View>

      <View style={styles.wheelCard}>
        <WheelGroup style={styles.wheels}>
          <WheelPicker items={hours} value={time.hour} onChange={(hour) => onChange({ ...time, hour })} accessibilityLabel={t('onb.reminder.hours')} />
          <View style={styles.colon} pointerEvents="none">
            <AppText style={styles.colonText} color={home.text}>
              :
            </AppText>
          </View>
          <WheelPicker
            items={minutes}
            value={time.minute - (time.minute % MINUTE_STEP)}
            onChange={(minute) => onChange({ ...time, minute })}
            accessibilityLabel={t('onb.reminder.minutes')}
          />
        </WheelGroup>
      </View>

      <Animated.View entering={FadeInUp.duration(420).delay(250)} style={styles.notice} accessibilityLabel={t('onb.reminder.previewLabel')}>
        <View style={styles.noticeHead}>
          <Image source={APP_ICON} style={styles.noticeIcon} contentFit="cover" />
          <AppText variant="captionStrong" color={home.textSecondary} style={styles.flex}>
            MenTalk
          </AppText>
          <AppText variant="caption" color={home.textMuted}>
            {formatTime(time)}
          </AppText>
        </View>
        <AppText variant="bodyStrong" color={home.text}>
          {t('onb.reminder.previewTitle')}
        </AppText>
        <AppText variant="caption" color={home.textSecondary}>
          {t('onb.reminder.previewBody', { name: name || t('onb.reminder.friend'), n: dailyMinutes })}
        </AppText>
      </Animated.View>
    </View>
  );
}

const createStyles = (home: Palette) =>
  StyleSheet.create({
    wrap: { gap: spacing.lg },
    presets: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.sm },
    wheelCard: {
      paddingVertical: spacing.sm,
      borderRadius: radii.xl,
      borderWidth: 2,
      borderBottomWidth: 6,
      borderColor: home.rim,
      borderBottomColor: home.rimBottom,
      backgroundColor: home.panel,
    },
    // Two narrow columns read as a clock; full width would spread the digits apart.
    wheels: { alignSelf: 'center', width: 220 },
    colon: { width: 18, alignItems: 'center', justifyContent: 'center' },
    colonText: { fontSize: 24, lineHeight: 30, fontWeight: '900' },
    notice: {
      gap: 4,
      padding: spacing.lg,
      borderRadius: radii.xl,
      backgroundColor: home.panel,
      borderWidth: 1,
      borderColor: home.rim,
      boxShadow: '0 10px 24px rgba(0, 0, 0, 0.12)',
    },
    noticeHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: 2 },
    noticeIcon: { width: 20, height: 20, borderRadius: 5 },
    flex: { flex: 1 },
  });
