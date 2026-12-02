import { memo, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';

import { AppText } from '@/components/ui/AppText';
import { spacing } from '@/theme';
import { usePalette, useThemedStyles, type Palette } from '@/theme/appearance';

import { NativeSoboFace } from '../face/loadSoboFace';
import type { FaceState } from '../face/types';
import { StepHero } from './StepHero';

const MASCOT = 104;
/** Typing speed, and a cap so long questions do not keep the learner waiting. */
const CHAR_MS = 22;
const MAX_TYPING_MS = 1100;

interface MascotBubbleProps {
  /** The question, typed out letter by letter. */
  text: string;
  /** A short line before it ("Nice to meet you, Ali!"), typed first. */
  lead?: string;
  /** Smaller text under the question, shown once it is typed. */
  note?: string;
  /** Shown instead of SOBO where the Rive runtime is missing (web, Expo Go) or fails. */
  emoji: string;
  /** A short happy bounce, e.g. when the plan is ready. */
  cheer?: boolean;
}

/**
 * SOBO asks each sign-up question from a speech bubble, Duolingo style: the words type out while
 * the mascot talks, then it settles. It stays mounted across steps, so the mascot never reloads.
 */
export const MascotBubble = memo(function MascotBubble({ text, lead = '', note, emoji, cheer = false }: MascotBubbleProps) {
  const home = usePalette();
  const styles = useThemedStyles(createStyles);
  const reduceMotion = useReducedMotion();
  const [riveFailed, setRiveFailed] = useState(false);
  const full = lead.length + text.length;
  const [shown, setShown] = useState(reduceMotion ? full : 0);

  // Restart the typing whenever the line changes.
  useEffect(() => {
    if (reduceMotion) {
      setShown(full);
      return;
    }
    setShown(0);
    const step = Math.max(8, Math.min(CHAR_MS, MAX_TYPING_MS / Math.max(full, 1)));
    const timer = setInterval(() => {
      setShown((count) => {
        if (count + 1 >= full) clearInterval(timer);
        return Math.min(count + 1, full);
      });
    }, step);
    return () => clearInterval(timer);
  }, [lead, text, full, reduceMotion]);

  const typing = shown < full;
  const state: FaceState = typing ? 'speaking' : cheer ? 'happy' : 'idle';
  const leadShown = lead.slice(0, Math.min(shown, lead.length));
  const textShown = text.slice(0, Math.max(0, shown - lead.length));

  return (
    <View style={styles.row}>
      <View style={styles.mascot}>
        {NativeSoboFace && !riveFailed ? (
          <NativeSoboFace state={state} size={MASCOT} onFailure={() => setRiveFailed(true)} />
        ) : (
          <StepHero emoji={emoji} />
        )}
      </View>

      <View style={styles.bubble} accessible accessibilityRole="header" accessibilityLabel={[lead, text, note].filter(Boolean).join('. ')}>
        <View style={styles.tail} />
        {/* The whole line, invisible, sizes the bubble so it does not grow while typing. */}
        <View style={styles.sizer} importantForAccessibility="no-hide-descendants">
          {lead ? <AppText variant="captionStrong">{lead}</AppText> : null}
          <AppText variant="heading">{text}</AppText>
          {note ? (
            <AppText variant="caption" style={styles.note}>
              {note}
            </AppText>
          ) : null}
        </View>
        <View style={styles.typed}>
          {lead ? (
            <AppText variant="captionStrong" color={home.accent}>
              {leadShown}
            </AppText>
          ) : null}
          <AppText variant="heading" color={home.text}>
            {textShown}
          </AppText>
          {note && !typing ? (
            <Animated.View entering={FadeIn.duration(260)}>
              <AppText variant="caption" color={home.textSecondary} style={styles.note}>
                {note}
              </AppText>
            </Animated.View>
          ) : null}
        </View>
      </View>
    </View>
  );
});

const createStyles = (home: Palette) =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    mascot: { width: MASCOT, height: MASCOT, alignItems: 'center', justifyContent: 'center' },
    bubble: {
      flex: 1,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.lg,
      borderRadius: 20,
      borderWidth: 2,
      borderBottomWidth: 4,
      borderColor: home.rim,
      borderBottomColor: home.rimBottom,
      backgroundColor: home.panel,
    },
    // A small diamond on the left edge points at the mascot.
    tail: {
      position: 'absolute',
      left: -8,
      top: '50%',
      width: 14,
      height: 14,
      marginTop: -7,
      borderLeftWidth: 2,
      borderBottomWidth: 2,
      borderColor: home.rim,
      backgroundColor: home.panel,
      transform: [{ rotate: '45deg' }],
    },
    sizer: { opacity: 0, gap: 2 },
    typed: { position: 'absolute', top: spacing.md, left: spacing.lg, right: spacing.lg, gap: 2 },
    note: { marginTop: spacing.xs },
  });
