import { NativeModule, requireOptionalNativeModule } from 'expo';

export type LiveAudioEvents = {
  /** 40 ms of microphone audio: base64 PCM16 little-endian mono 16 kHz, and its loudness 0..1. */
  onMicData: (event: { data: string; level: number }) => void;
  /** Loudness 0..1 of the voice being played, about 20 times a second; 0 when it stops. */
  onPlaybackLevel: (event: { level: number }) => void;
  /** Everything queued has been played, or was flushed. */
  onPlaybackEnd: () => void;
  /** The microphone or the speaker failed, or a phone call took the audio ("interrupted"). */
  onError: (event: { message: string }) => void;
};

declare class LiveAudioModule extends NativeModule<LiveAudioEvents> {
  /**
   * Opens the call audio: communication mode, microphone (needs the permission already granted) and
   * player. `echoCancellation`: the platform cancels the speaker's echo, so the learner can talk over
   * the tutor; without it the microphone should stay closed while the tutor speaks.
   */
  start(): Promise<{ echoCancellation: boolean }>;
  /** Closes everything and gives the audio back to the rest of the app. */
  stop(): Promise<void>;
  /** The microphone keeps running, but no `onMicData` is sent while disabled. */
  setMicEnabled(enabled: boolean): void;
  /** Queues a piece of the model's voice: base64 PCM16 little-endian mono 24 kHz. */
  enqueue(base64: string): void;
  /** Drops everything queued or buffered at once (the learner interrupted). */
  flush(): void;
  isPlaying(): boolean;
}

/** Null in builds made before this module existed (and on web): the app then stays on the classic chat. */
export default requireOptionalNativeModule<LiveAudioModule>('LiveAudio');
