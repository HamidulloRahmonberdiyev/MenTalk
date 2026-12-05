import type { AiMessage, ConversationResult, LearnerProfile, Scenario, TutorTone, VoiceState } from '@/types';

export type ConversationEvent =
  | { type: 'state'; state: VoiceState }
  /** A tutor line. The same `id` arrives again as it grows (streaming) and when its audio is ready. */
  | { type: 'aiMessage'; message: AiMessage }
  /** What the learner said, as recognised from their voice. Arrives just before the tutor's reply. */
  | { type: 'learnerMessage'; text: string }
  | { type: 'error'; message: string }
  /** A single turn failed; the conversation goes on. */
  | { type: 'notice'; code: NoticeCode }
  /**
   * The conversation became a live call (`on`), or the call ended and it goes on turn by turn. On a
   * call the session plays the tutor's voice and keeps the microphone open itself.
   */
  | { type: 'live'; on: boolean };

/** One spoken turn captured from the microphone. */
export interface RecordedAudio {
  uri: string;
  durationMs: number;
}

/**
 * `slow`: the reply is taking unusually long, still waiting. `busy`: the server is still finishing the
 * previous turn (usually after a timeout), so this one was not taken. `reconnecting`: the connection
 * dropped before the reply came, and the turn is being sent again. `liveLost`: the live call could not
 * be kept, and the conversation goes on turn by turn.
 */
export type NoticeCode = 'turnFailed' | 'network' | 'quota' | 'slow' | 'busy' | 'reconnecting' | 'liveLost';

/** Why `connect()` failed, so the UI only blames the connection when the connection is at fault. */
export class ConnectError extends Error {
  constructor(
    readonly code: NoticeCode,
    readonly cause: unknown,
  ) {
    super(cause instanceof Error ? cause.message : String(cause));
    this.name = 'ConnectError';
  }
}

export type ConversationListener = (event: ConversationEvent) => void;
export type Unsubscribe = () => void;

/**
 * A single live voice conversation. Implementations own the transport
 * (mock timers, Gemini Live, …); the UI only talks to this interface.
 */
export interface ConversationSession {
  subscribe(listener: ConversationListener): Unsubscribe;
  /** Opens the connection. The tutor greets the user once it resolves. */
  connect(): Promise<void>;
  startListening(): void;
  /** The user finished speaking; the tutor should reply. */
  stopListening(): void;
  /** The captured voice of the finished turn. The backend analyses it and the tutor replies. */
  sendAudio(audio: RecordedAudio): void;
  /** Listening ended without any speech: go back to idle without a reply. */
  cancelListening(): void;
  /** Keyboard input as an alternative to voice. */
  sendText(text: string): void;
  requestHint(): Promise<string>;
  /** The tutor's mood from the next reply on. */
  setTone(tone: TutorTone): void;
  /** Ends the conversation and returns the evaluation. */
  end(): Promise<ConversationResult>;
  /**
   * Server-voiced sessions only: the voice of `text` (a stored line, or part of it) asked for again
   * after it failed to arrive. Resolves to a playable URL, or null when there is still none.
   */
  fetchVoice?(turnId: number, text: string): Promise<string | null>;
  /** Live calls: the mic button. Stops the tutor mid-line; otherwise turns the microphone off or on. */
  tapLive?(): void;
  /** Live calls: keeps the microphone closed while the learner is busy elsewhere (keyboard, a sheet). */
  holdLive?(held: boolean): void;
  /** Releases all resources. Safe to call multiple times. */
  dispose(): void;
}

export interface ConversationService {
  /**
   * The tutor speaks with the server's voice. A line whose voice is missing is then asked for again
   * (`fetchVoice`) and never read by the device, so the tutor never changes voice mid-conversation.
   */
  readonly serverVoiced?: boolean;
  createSession(scenario: Scenario, learner: LearnerProfile): ConversationSession;
}
