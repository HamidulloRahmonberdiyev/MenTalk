/**
 * The Gemini Live wire protocol over one WebSocket: the setup, the learner's voice and typed text go
 * in; the tutor's voice, both transcripts and the turn signals come out. It knows nothing of the
 * conversation around it (`LiveCall` drives it). Reference: https://ai.google.dev/api/live
 */

/** Google answers a good setup within a second or two; past this the connection is given up. */
const SETUP_TIMEOUT_MS = 10_000;
const INPUT_MIME = 'audio/pcm;rate=16000';

export type LiveServerEvent =
  /** A piece of the tutor's voice: base64 PCM16 little-endian mono 24 kHz. */
  | { type: 'audio'; data: string }
  /** More of what the learner said (pieces, in order). */
  | { type: 'inputText'; text: string }
  /** More of what the tutor is saying (pieces, in order, close to the voice they belong to). */
  | { type: 'outputText'; text: string }
  /** The learner spoke over the tutor: the rest of the tutor's line is dropped. */
  | { type: 'interrupted' }
  | { type: 'generationComplete' }
  /** The tutor's turn is over (after `generationComplete`, or after `interrupted`). */
  | { type: 'turnComplete' }
  /** The server heard the learner start or stop talking. Not every model sends it. */
  | { type: 'activity'; speaking: boolean }
  /** The server will close this connection in `timeLeftMs`: time to move to a new one. */
  | { type: 'goAway'; timeLeftMs: number }
  /** Where the call can be resumed from on a new connection; null while it cannot (mid-reply). */
  | { type: 'resumption'; handle: string | null };

/** The connection ended. `beforeSetup`: it never got as far as `setupComplete` (bad token, refused setup, no network). */
export class LiveSocketClosed extends Error {
  constructor(
    readonly code: number,
    readonly reason: string,
    readonly beforeSetup: boolean,
  ) {
    super(`Live connection closed (${code}${reason ? `: ${reason}` : ''})`);
    this.name = 'LiveSocketClosed';
  }
}

interface ServerMessage {
  setupComplete?: object;
  serverContent?: {
    modelTurn?: { parts?: { inlineData?: { data?: string; mimeType?: string } }[] };
    inputTranscription?: { text?: string };
    outputTranscription?: { text?: string };
    interrupted?: boolean;
    generationComplete?: boolean;
    turnComplete?: boolean;
  };
  goAway?: { timeLeft?: string };
  sessionResumptionUpdate?: { newHandle?: string; resumable?: boolean };
  voiceActivity?: { type?: string };
}

const decoder = new TextDecoder();

/** Google sends its JSON in binary frames. */
function textOf(data: unknown): string | null {
  if (typeof data === 'string') return data;
  if (data instanceof ArrayBuffer) return decoder.decode(new Uint8Array(data));
  return null;
}

/** A protobuf Duration as JSON ("4.5s") in milliseconds. */
function durationMs(value: string | undefined): number {
  const seconds = Number.parseFloat(value ?? '');
  return Number.isFinite(seconds) ? seconds * 1000 : 0;
}

export class GeminiLiveSocket {
  private ws: WebSocket | null = null;
  private ready = false;
  /** Closed by us: the end is not reported as a drop. */
  private closedByUs = false;

  constructor(
    private readonly onEvent: (event: LiveServerEvent) => void,
    /** The connection dropped after it was set up (never called for `close()`). */
    private readonly onDrop: (error: LiveSocketClosed) => void,
  ) {}

  get isReady(): boolean {
    return this.ready;
  }

  /**
   * Connects and sends the setup; resolves once Google has accepted it. `handle` resumes an earlier
   * connection of the same call where it stopped.
   */
  open(url: string, token: string, setup: Record<string, unknown>, handle: string | null): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      let settled = false;
      let ended = false;
      const ws = new WebSocket(`${url}?access_token=${encodeURIComponent(token)}`);
      ws.binaryType = 'arraybuffer';
      this.ws = ws;

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        this.close();
        reject(new LiveSocketClosed(0, 'setup timed out', true));
      }, SETUP_TIMEOUT_MS);

      // React Native reports a failed socket as `error` followed by `close`; either one ends it, once.
      const end = (code: number, reason: string) => {
        if (ended) return;
        ended = true;
        clearTimeout(timer);
        const wasReady = this.ready && this.ws === ws;
        if (this.ws === ws) {
          this.ws = null;
          this.ready = false;
        }
        const error = new LiveSocketClosed(code, reason, !wasReady);
        if (__DEV__ && code !== 1000) console.warn('Gemini Live closed:', code, reason);
        if (!settled) {
          settled = true;
          reject(error);
        } else if (wasReady && !this.closedByUs) {
          this.onDrop(error);
        }
      };

      ws.onopen = () => {
        // The token already holds this setup, locked; only the resumption handle is the app's own.
        ws.send(JSON.stringify({ setup: { ...setup, sessionResumption: handle ? { handle } : {} } }));
      };
      ws.onmessage = (message) => {
        const text = textOf(message.data);
        if (text === null) return;
        let parsed: ServerMessage;
        try {
          parsed = JSON.parse(text) as ServerMessage;
        } catch {
          return;
        }
        if (parsed.setupComplete && !settled) {
          settled = true;
          clearTimeout(timer);
          this.ready = true;
          resolve();
        }
        this.dispatch(parsed);
      };
      ws.onerror = (event) => end(1006, (event as { message?: string }).message ?? 'connection failed');
      ws.onclose = (event) => end(event.code, event.reason);
    });
  }

  /** 40 ms of the learner's voice: base64 PCM16 little-endian mono 16 kHz. */
  sendAudio(data: string): void {
    this.send({ realtimeInput: { audio: { data, mimeType: INPUT_MIME } } });
  }

  /** The microphone went quiet on purpose (muted): the server should not wait for more of this sentence. */
  sendAudioEnd(): void {
    this.send({ realtimeInput: { audioStreamEnd: true } });
  }

  /** Something said for the learner in text (a typed answer, the instruction to open the call); the tutor answers it. */
  sendText(text: string): void {
    this.send({ clientContent: { turns: [{ role: 'user', parts: [{ text }] }], turnComplete: true } });
  }

  close(): void {
    this.closedByUs = true;
    this.ready = false;
    const ws = this.ws;
    this.ws = null;
    if (ws && ws.readyState !== WebSocket.CLOSED && ws.readyState !== WebSocket.CLOSING) ws.close(1000);
  }

  private send(message: object): void {
    if (!this.ready || this.ws?.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify(message));
  }

  private dispatch(message: ServerMessage): void {
    const content = message.serverContent;
    if (content) {
      // First, so the player is emptied before anything of the next line is queued.
      if (content.interrupted) this.onEvent({ type: 'interrupted' });
      for (const part of content.modelTurn?.parts ?? []) {
        const audio = part.inlineData;
        if (audio?.data && (audio.mimeType ?? 'audio/').startsWith('audio/')) this.onEvent({ type: 'audio', data: audio.data });
      }
      if (content.inputTranscription?.text) this.onEvent({ type: 'inputText', text: content.inputTranscription.text });
      if (content.outputTranscription?.text) this.onEvent({ type: 'outputText', text: content.outputTranscription.text });
      if (content.generationComplete) this.onEvent({ type: 'generationComplete' });
      if (content.turnComplete) this.onEvent({ type: 'turnComplete' });
    }
    const activity = message.voiceActivity?.type;
    if (activity === 'ACTIVITY_START' || activity === 'ACTIVITY_END') this.onEvent({ type: 'activity', speaking: activity === 'ACTIVITY_START' });
    const resumption = message.sessionResumptionUpdate;
    if (resumption) this.onEvent({ type: 'resumption', handle: resumption.resumable && resumption.newHandle ? resumption.newHandle : null });
    if (message.goAway) this.onEvent({ type: 'goAway', timeLeftMs: durationMs(message.goAway.timeLeft) });
  }
}
