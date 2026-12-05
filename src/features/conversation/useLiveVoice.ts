import { useEffect } from 'react';
import { useSharedValue } from 'react-native-reanimated';

import type { LipSync } from '@/features/face';
import type { VoiceState } from '@/types';

import { LiveAudio } from '../../../modules/live-audio';

/**
 * The mouth shapes the lips move through on a call. The words are not known ahead of the voice, so any
 * ordinary speech does: the real loudness opens and closes the mouth, these only vary its shape.
 */
const MOUTH_TRACK = Array.from({ length: 30 }, () => 'So tell me a little more about it, and we will work it out together.').join(' ');

/**
 * Live calls: the microphone's loudness for the orb and the tutor's for the face, straight from the call
 * audio about twenty times a second, without a React render.
 */
export function useLiveVoice(live: boolean, voiceState: VoiceState, lipSync: LipSync) {
  const micLevel = useSharedValue(0);
  const speaking = live && voiceState === 'speaking';

  useEffect(() => {
    if (!live || !LiveAudio) return;
    const subscription = LiveAudio.addListener('onMicData', ({ level }) => micLevel.set(level));
    return () => {
      subscription.remove();
      micLevel.set(0);
    };
  }, [live, micLevel]);

  useEffect(() => {
    if (!speaking || !LiveAudio) return;
    lipSync.load(MOUTH_TRACK);
    lipSync.start();
    const subscription = LiveAudio.addListener('onPlaybackLevel', ({ level }) => lipSync.level(level));
    return () => {
      subscription.remove();
      lipSync.stop();
    };
  }, [speaking, lipSync]);

  return { micLevel };
}
