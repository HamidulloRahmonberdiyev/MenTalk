import { requestRecordingPermissionsAsync } from 'expo-audio';

import { endpoints, type ApiLiveExchange, type ApiLiveGrant } from '@/services/api/endpoints';
import { ApiError } from '@/services/api/http';
import type { ConversationEvent } from '@/services/conversation/ConversationService';
import type { AiMessage, VoiceState } from '@/types';

import { LiveAudio } from '../../../modules/live-audio';
import { GeminiLiveSocket, type LiveServerEvent } from './GeminiLiveSocket';

/**
 * Waits before each try to put a dropped call back. The first try reuses the token in hand, which
 * Google lets reopen the call it belongs to; the next ones ask the server for a new token.
 */
const RECONNECT_DELAYS_MS = [0, 1_000, 2_000, 4_000, 8_000];
/** Tries that resume the call where it stopped; after them it starts over, told what was said so far. */
const RESUME_TRIES = 2;
/** A token this close to its end is replaced before it is used again, and the call moved off it in time. */
const TOKEN_MARGIN_MS = 60_000;
/** Google says when it will close a connection; the move to a new one starts at least this much earlier. */
const MOVE_MARGIN_MS = 1_500;
/**
 * What the learner is heard saying this far into a tutor's line is no longer the end of the sentence the
 * line answers (its transcript can lag behind): it is the learner talking over the line, or answering it.
 */
const LATE_LEARNER_MS = 1_500;
/** The most exchanges the server stores in one request. */
const STORE_BATCH = 20;

interface Exchange {
  id: string;
  learner: string;
  tutor: string;
}

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
const newExchange = (learner = ''): Exchange => ({ id: newId(), learner, tutor: '' });
/** Transcript pieces carry their own spaces; joined, they can still leave doubles. */
const tidy = (text: string) => text.replace(/\s+/g, ' ').trim();
const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const msLeft = (grant: ApiLiveGrant) => Date.parse(grant.expires_at) - Date.now();

/** Failures that trying again cannot cure: Live is off or used up, or the conversation is not this learner's. */
function isFinal(error: unknown): boolean {
  return error instanceof ApiError && (error.type === 'live_unavailable' || [401, 403, 404, 422].includes(error.status));
}

export interface LiveCallOptions {
  conversationId: number;
  emit: (event: ConversationEvent) => void;
  /** The call is over for good (Live switched off, no connection for long); the conversation goes on without it. */
  onLost: (error: unknown) => void;
}

/**
 * One Gemini Live voice call of a conversation, held by the app itself: the microphone streams to
 * Google and the tutor's voice streams back, with the platform's echo cancellation in between, so the
 * learner can talk over the tutor like on a phone call. Google's server decides when the learner has
 * finished (VAD), and stops the tutor when the learner speaks (barge-in).
 *
 * The call moves to a new connection by itself (Google closes each one after about ten minutes) and
 * comes back after a drop. Everything said is stored on the MenTalk server as it goes, so hints,
 * the evaluation and a call that has to start over all know the conversation.
 */
export class LiveCall {
  private readonly emit: (event: ConversationEvent) => void;
  private socket: GeminiLiveSocket | null = null;
  /** A connection being opened, not yet the call's. */
  private connecting: GeminiLiveSocket | null = null;
  private grant: ApiLiveGrant | null = null;
  /** Where Google can resume the call; the latest one it gave. */
  private handle: string | null = null;
  private subscriptions: { remove(): void }[] = [];
  private disposed = false;
  private reconnecting = false;
  /** Google is closing the connection soon: move once the tutor's line is over (or the deadline is near). */
  private moving = false;
  private moveTimer: ReturnType<typeof setTimeout> | null = null;
  private expiryTimer: ReturnType<typeof setTimeout> | null = null;

  /** False: the platform cannot cancel the tutor's echo, so the microphone stays closed while the tutor speaks. */
  private echoCancellation = true;
  /** The learner turned the microphone off. */
  private muted = false;
  /** The screen holds the microphone closed (the keyboard or a sheet is up). */
  private held = false;
  private micOpen: boolean | null = null;
  /** The tutor's voice is playing. */
  private playing = false;
  /** The tutor's line is still arriving. */
  private replying = false;
  private replyStartedAt = 0;
  /** The learner stopped the tutor with a tap: what is still arriving of that line is dropped. */
  private discarding = false;
  /** The tutor owes an answer (to the opening, a typed text, or the learner who just stopped talking). */
  private awaiting = false;
  private state: VoiceState = 'idle';

  private exchange: Exchange = newExchange();
  /** Said by the learner well into the tutor's line: the start of the next exchange. */
  private nextLearner = '';
  private unsent: ApiLiveExchange[] = [];
  private storing: Promise<void> | null = null;

  constructor(private readonly options: LiveCallOptions) {
    this.emit = options.emit;
  }

  /** True when this build has the call audio module (builds made before it go on the classic way). */
  static get available(): boolean {
    return LiveAudio !== null;
  }

  /**
   * Opens the call audio and the connection, and has the tutor open the conversation. Rejects when the
   * call cannot be held (no microphone permission, no audio, Google refused); nothing is left running then.
   */
  async start(grant: ApiLiveGrant): Promise<void> {
    const audio = LiveAudio;
    if (!audio) throw new Error('This build has no live call audio');
    try {
      const { granted } = await requestRecordingPermissionsAsync();
      if (!granted) throw new Error('Microphone permission denied');
      if (this.disposed) throw new Error('Call closed');
      this.echoCancellation = (await audio.start()).echoCancellation;
      this.subscriptions = [
        audio.addListener('onMicData', ({ data }) => this.socket?.sendAudio(data)),
        audio.addListener('onPlaybackEnd', () => {
          this.playing = false;
          this.update();
        }),
        audio.addListener('onError', ({ message }) => this.audioFailed(message)),
      ];
      await this.connect(grant, null);
      if (grant.opening) this.say(grant.opening);
      this.update();
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  /** The orb: stops the tutor mid-line (and listens); otherwise turns the microphone off or back on. */
  tap(): void {
    if (this.playing || this.replying) {
      this.interrupt();
      this.muted = false;
    } else {
      this.muted = !this.muted;
    }
    this.update();
  }

  /** Keeps the microphone closed while the screen needs the learner elsewhere (keyboard, a sheet). */
  hold(held: boolean): void {
    this.held = held;
    this.update();
  }

  /** A typed answer: it stops the tutor, and the tutor answers it like a spoken one. */
  sendText(text: string): void {
    if (!this.socket?.isReady) return;
    this.interrupt();
    this.exchange.learner = tidy(`${this.exchange.learner} ${text}`);
    this.emit({ type: 'learnerMessage', text: this.exchange.learner });
    this.say(text);
  }

  /** Stores everything said so far. Rejects when the server could not be reached (what failed is kept for the next try). */
  flush(): Promise<void> {
    this.storing ??= this.sendUnsent().finally(() => {
      this.storing = null;
    });
    return this.storing;
  }

  /** Hangs up, keeping the end of the conversation, and stores the whole transcript before the evaluation reads it. */
  async end(): Promise<void> {
    this.interrupt();
    this.closeExchange();
    this.release();
    try {
      await this.flush();
    } catch {
      await this.flush();
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.release();
    // Left without finishing: what was said is still worth keeping, but nobody waits for it.
    this.flush().catch(() => undefined);
  }

  private release(): void {
    this.disposed = true;
    this.clearTimers();
    this.connecting?.close();
    this.socket?.close();
    this.connecting = null;
    this.socket = null;
    this.subscriptions.forEach((subscription) => subscription.remove());
    this.subscriptions = [];
    LiveAudio?.stop().catch(() => undefined);
  }

  private async sendUnsent(): Promise<void> {
    while (this.unsent.length) {
      const batch = this.unsent.slice(0, STORE_BATCH);
      await endpoints.liveTurns(this.options.conversationId, batch);
      this.unsent.splice(0, batch.length);
    }
  }

  /** Opens a connection; it becomes the call's once Google accepted the setup, and the previous one is closed. */
  private async connect(grant: ApiLiveGrant, handle: string | null): Promise<void> {
    const socket = new GeminiLiveSocket(
      (event) => {
        if (this.socket === socket) this.onServerEvent(event);
      },
      () => {
        if (this.socket === socket) this.dropped();
      },
    );
    this.connecting = socket;
    try {
      await socket.open(grant.url, grant.token, grant.setup, handle);
    } finally {
      if (this.connecting === socket) this.connecting = null;
    }
    if (this.disposed) {
      socket.close();
      throw new Error('Call closed');
    }
    const previous = this.socket;
    this.socket = socket;
    this.grant = grant;
    previous?.close();
    this.scheduleExpiry(grant);
  }

  private onServerEvent(event: LiveServerEvent): void {
    switch (event.type) {
      case 'audio':
        if (this.discarding) return;
        this.beginReply();
        this.playing = true;
        LiveAudio?.enqueue(event.data);
        this.update();
        return;
      case 'outputText':
        if (this.discarding) return;
        this.beginReply();
        this.exchange.tutor += event.text;
        this.showTutor(true);
        return;
      case 'inputText':
        this.heardLearner(event.text);
        return;
      case 'interrupted':
        // The learner spoke over the tutor: what is queued of the line is not said.
        LiveAudio?.flush();
        this.playing = false;
        this.discarding = false;
        this.endReply();
        return;
      case 'turnComplete':
        this.discarding = false;
        this.endReply();
        return;
      case 'activity':
        // The learner has finished: the tutor is preparing an answer.
        if (!event.speaking && !this.replying) {
          this.awaiting = true;
          this.update();
        }
        return;
      case 'resumption':
        if (!event.handle) return;
        this.handle = event.handle;
        if (this.moving && !this.replying) void this.reconnect(false);
        return;
      case 'goAway':
        this.moveSoon(event.timeLeftMs);
        return;
      case 'generationComplete':
        return;
    }
  }

  private beginReply(): void {
    if (this.replying) return;
    this.replying = true;
    this.awaiting = false;
    this.replyStartedAt = Date.now();
  }

  /** The tutor's line is over (said, or cut off): it is final and stored. */
  private endReply(): void {
    this.replying = false;
    this.awaiting = false;
    if (tidy(this.exchange.tutor)) {
      this.showTutor(false);
      this.closeExchange();
    }
    this.update();
  }

  private heardLearner(text: string): void {
    if (this.replying && Date.now() - this.replyStartedAt > LATE_LEARNER_MS) {
      this.nextLearner += text;
      this.emit({ type: 'learnerMessage', text: tidy(this.nextLearner) });
    } else {
      this.exchange.learner += text;
      this.emit({ type: 'learnerMessage', text: tidy(this.exchange.learner) });
    }
  }

  private showTutor(streaming: boolean): void {
    const message: AiMessage = { id: `live-${this.exchange.id}`, text: tidy(this.exchange.tutor), streaming, live: true };
    this.emit({ type: 'aiMessage', message });
  }

  /** Queues the exchange for the server and starts the next one. */
  private closeExchange(): void {
    const learner = tidy(this.exchange.learner);
    const tutor = tidy(this.exchange.tutor);
    if (learner || tutor) {
      this.unsent.push({ client_id: this.exchange.id, ...(learner ? { learner } : {}), ...(tutor ? { tutor } : {}) });
      this.flush().catch(() => undefined);
    }
    this.exchange = newExchange(this.nextLearner);
    this.nextLearner = '';
  }

  /** Stops the tutor at once: the voice already queued is dropped, and so is the rest of the line. */
  private interrupt(): void {
    LiveAudio?.flush();
    this.playing = false;
    if (!this.replying) return;
    this.replying = false;
    this.discarding = true;
    if (tidy(this.exchange.tutor)) {
      this.showTutor(false);
      this.closeExchange();
    }
  }

  private say(text: string): void {
    this.socket?.sendText(text);
    this.awaiting = true;
    this.update();
  }

  /** Opens or closes the microphone, and tells the screen what the call is doing, both only on a change. */
  private update(): void {
    if (this.disposed) return;
    const speaking = this.playing || this.replying;
    const open = !this.muted && !this.held && (this.echoCancellation || !speaking);
    if (open !== this.micOpen) {
      this.micOpen = open;
      LiveAudio?.setMicEnabled(open);
      if (!open) this.socket?.sendAudioEnd();
    }
    const state: VoiceState = speaking ? 'speaking' : this.awaiting || this.reconnecting ? 'thinking' : open ? 'listening' : 'idle';
    if (state === this.state) return;
    this.state = state;
    this.emit({ type: 'state', state });
  }

  private audioFailed(message: string): void {
    if (this.disposed) return;
    if (message === 'interrupted') {
      // A phone call took the audio: the tutor stops and the learner turns the microphone back on.
      this.interrupt();
      this.muted = true;
      this.update();
      return;
    }
    this.lose(new Error(`Call audio failed: ${message}`));
  }

  private dropped(): void {
    this.socket = null;
    // The line being said ends where the connection dropped; what was heard of it is kept.
    if (this.replying) {
      this.replying = false;
      if (tidy(this.exchange.tutor)) {
        this.showTutor(false);
        this.closeExchange();
      }
    }
    this.discarding = false;
    this.awaiting = false;
    void this.reconnect(true);
  }

  /** Google will close this connection: move once the tutor's line is over, but before the deadline. */
  private moveSoon(timeLeftMs: number): void {
    if (this.moving || this.reconnecting || this.disposed) return;
    this.moving = true;
    if (!this.replying && this.handle) {
      void this.reconnect(false);
      return;
    }
    this.moveTimer = setTimeout(() => void this.reconnect(false), Math.max(0, timeLeftMs - MOVE_MARGIN_MS));
  }

  /** The token runs out at `expires_at`, and the connection with it: move to a new token a minute before. */
  private scheduleExpiry(grant: ApiLiveGrant): void {
    if (this.expiryTimer) clearTimeout(this.expiryTimer);
    const wait = msLeft(grant) - TOKEN_MARGIN_MS;
    this.expiryTimer = Number.isFinite(wait) ? setTimeout(() => this.moveSoon(TOKEN_MARGIN_MS), Math.max(0, wait)) : null;
  }

  /**
   * Puts the call on a new connection. `dropped`: the old one is gone and the learner is told; otherwise
   * Google asked for the move and the old connection keeps working until the new one is ready.
   */
  private async reconnect(dropped: boolean): Promise<void> {
    if (this.reconnecting || this.disposed) return;
    this.reconnecting = true;
    this.moving = false;
    if (this.moveTimer) clearTimeout(this.moveTimer);
    this.moveTimer = null;
    if (dropped) {
      this.emit({ type: 'notice', code: 'reconnecting' });
      this.update();
    }
    try {
      for (let attempt = 0; attempt < RECONNECT_DELAYS_MS.length; attempt += 1) {
        await delay(RECONNECT_DELAYS_MS[attempt]);
        if (this.disposed) return;
        try {
          await this.reconnectOnce(attempt);
          return;
        } catch (error) {
          if (this.disposed) return;
          if (isFinal(error) || attempt === RECONNECT_DELAYS_MS.length - 1) throw error;
        }
      }
    } catch (error) {
      this.lose(error);
    } finally {
      this.reconnecting = false;
      this.update();
    }
  }

  private async reconnectOnce(attempt: number): Promise<void> {
    const handle = attempt < RESUME_TRIES ? this.handle : null;
    let grant = this.grant;
    // The expiry move comes a minute before the end; a little slack so it always takes a new token.
    if (attempt > 0 || !handle || !grant || msLeft(grant) < TOKEN_MARGIN_MS + 5_000) {
      // A call that starts over is told the conversation by the server, which must have all of it.
      if (!handle) await this.flush().catch(() => undefined);
      grant = await endpoints.liveSession(this.options.conversationId, handle !== null);
    }
    await this.connect(grant, handle);
    if (!handle) {
      this.handle = null;
      if (grant.opening) this.say(grant.opening);
    }
  }

  private lose(error: unknown): void {
    if (this.disposed) return;
    if (__DEV__) console.warn('Live call lost:', error);
    this.dispose();
    this.options.onLost(error);
  }

  private clearTimers(): void {
    if (this.moveTimer) clearTimeout(this.moveTimer);
    if (this.expiryTimer) clearTimeout(this.expiryTimer);
    this.moveTimer = null;
    this.expiryTimer = null;
  }
}
