import type { StudyLanguage } from '@/services/learning';
import type { LearnerExperience, LevelSource, LocalizedText, NativeLanguage, ReferralSource, ReviewRating, TutorCharacter, TutorTone, WordSource, WordStatus } from '@/types';

import { AI_TIMEOUT_MS, UPLOAD_TIMEOUT_MS, api, apiBody, apiPage } from './http';
import { streamEvents } from './stream';

export interface ApiUser {
  id: number;
  name: string;
  /** Null for an account made with Telegram. */
  email: string | null;
  /** Missing on servers that predate Telegram sign-in. */
  telegram_username?: string | null;
  /** E.164, verified by Telegram at the last sign-in; null for a Google account, missing on older servers. */
  phone?: string | null;
  avatar_url: string | null;
  avatar_custom: boolean;
  gender: 'male' | 'female' | null;
  country: string | null;
  birth_date: string | null;
  level: 'beginner' | 'elementary' | 'intermediate' | 'advanced' | null;
  /** Missing on servers that predate the placement test. */
  level_source?: LevelSource | null;
  placement_score?: number | null;
  experience?: LearnerExperience | null;
  referral_source?: ReferralSource | null;
  /** Missing on servers that predate the question. */
  native_language?: NativeLanguage | null;
  goals: string[];
  focus?: string[];
  ui_language: 'uz' | 'ru' | 'en' | null;
  /** The language being learned; null on servers that predate English. */
  target_language: StudyLanguage | null;
  timezone: string | null;
  daily_goal_minutes: number;
  xp: number;
  streak: number;
  /** Tutor preferences; missing on servers that predate them. */
  tutor_character?: TutorCharacter | null;
  tutor_tone?: TutorTone | null;
}

export interface ApiTelegramLogin {
  id: string;
  secret: string;
  bot_username: string;
  /** `tg://resolve?…`: opens the Telegram app directly. */
  app_url: string;
  /** `https://t.me/…`: the fallback when Telegram is not installed. */
  bot_url: string;
  expires_at: string;
  poll_interval_ms: number;
}

export type ApiTelegramCheck =
  | { status: 'pending' | 'opened' | 'declined' | 'expired' }
  | { status: 'approved'; token: string; user: ApiUser };

export type ApiProfilePatch = Partial<
  Pick<
    ApiUser,
    | 'name'
    | 'gender'
    | 'country'
    | 'birth_date'
    | 'level'
    | 'level_source'
    | 'placement_score'
    | 'experience'
    | 'referral_source'
    | 'native_language'
    | 'goals'
    | 'focus'
    | 'ui_language'
    | 'target_language'
    | 'timezone'
    | 'daily_goal_minutes'
    | 'tutor_character'
    | 'tutor_tone'
  >
>;

/** A conversation topic. `title` and `subtitle` carry every interface language. */
export interface ApiScenario {
  id: string;
  icon: string;
  tint: string;
  gradient: string[] | null;
  image_url: string | null;
  title: Partial<LocalizedText> | null;
  subtitle: Partial<LocalizedText> | null;
  languages?: string[];
}

export interface ApiCertificate {
  serial: string;
  language: string;
  level: string;
  cefr: string;
  holder_name: string;
  /** Null when no activity measured the skill (no conversation yet); never shown as a zero. */
  speaking: number | null;
  vocabulary: number | null;
  grammar: number | null;
  overall: number;
  issued_at: string;
  verify_url: string;
  /** What the level rests on. Missing on servers from before any-activity certificates. */
  placement_score?: number | null;
  conversations?: number;
  words?: number;
}

export interface ApiCertificateStatus {
  language: string;
  level: string | null;
  cefr: string | null;
  /** Whether the placement test was taken; a hand-picked level counts for nothing. */
  placed: boolean;
  conversations: number;
  /** Rated conversations the top level (B2+) needs. */
  required_conversations: number;
  /** Words on the learner's list in this language. */
  words?: number;
  /** Any activity at all (a saved word, a rated chat, the test); `level` is what it supports. */
  eligible: boolean;
  /** The latest one issued in this language, which may be for an earlier level. */
  certificate: ApiCertificate | null;
}

export interface ApiStats {
  daily_goal_minutes: number;
  today_minutes: number;
  today_xp: number;
  streak: number;
  xp: number;
}

/** One day of `GET /progress/calendar`; only days with some practice are listed. */
export interface ApiCalendarDay {
  /** `YYYY-MM-DD` in the learner's time zone. */
  date: string;
  minutes: number;
  xp: number;
  conversations: number;
  goal_met: boolean;
}

export interface ApiCalendar {
  /** `YYYY-MM`. */
  month: string;
  /** The server's today in the learner's time zone, `YYYY-MM-DD`. */
  today: string;
  /** First day the learner ever practised; null before that. */
  since: string | null;
  goal_minutes: number;
  streak: number;
  best_streak: number;
  days: ApiCalendarDay[];
  totals: { active_days: number; minutes: number; xp: number; conversations: number };
}

export type LeaderboardPeriod = 'week' | 'all';

/** One learner on `GET /leaderboard`. Other learners' surnames are cut to an initial by the server. */
export interface ApiLeaderboardEntry {
  rank: number;
  name: string;
  avatar_url: string | null;
  xp: number;
  is_me: boolean;
}

export interface ApiLeaderboard {
  period: LeaderboardPeriod;
  /** Monday the week started, `YYYY-MM-DD`; null for all time. */
  since: string | null;
  top: ApiLeaderboardEntry[];
  /**
   * A learner with no XP in the period is placed right after everyone who has some. Older servers
   * sent null for them instead.
   */
  me: { rank: number | null; xp: number };
}

export type SupportCategory = 'bug' | 'idea' | 'question' | 'other';
export type SupportStatus = 'new' | 'in_progress' | 'resolved';

export interface ApiSupportTicketInput {
  category: SupportCategory;
  message: string;
  contact?: string;
  /** Filled in by the app, so a bug report says which build and phone it came from. */
  app_version?: string;
  platform?: 'ios' | 'android' | 'web';
  os_version?: string;
  ui_language?: 'uz' | 'ru' | 'en';
}

export interface ApiSupportTicket {
  id: number;
  category: SupportCategory;
  message: string;
  status: SupportStatus;
  created_at: string;
}

export interface ApiHistoryItem {
  id: number;
  scenario_id: string;
  target_language?: StudyLanguage;
  state: 'active' | 'finished';
  score: number | null;
  learner_turns: number;
  duration_sec: number | null;
  started_at: string;
  ended_at: string | null;
}

export interface ApiPathStage {
  stage: number;
  scenario_id: string;
  status: 'passed' | 'open' | 'locked';
  best_score: number | null;
  attempts: number;
  stars: number;
  last_played_at: string | null;
}

export interface ApiPath {
  language: string;
  pass_score: number;
  passed: number;
  stages: ApiPathStage[];
}

export interface ApiTurn {
  id: number;
  transcript: string | null;
  reply: string;
  emotion: string;
  audio_url: string | null;
  audio_ms: number | null;
}

/**
 * What the app needs to open a Gemini Live call itself: a one-call token with the setup locked into it,
 * the same setup to send, and what to say for the learner so the tutor speaks first (null when the
 * call resumes where it was).
 */
export interface ApiLiveGrant {
  token: string;
  url: string;
  /** ISO time after which the token no longer works, not even to resume the call. */
  expires_at: string;
  setup: Record<string, unknown>;
  opening: string | null;
}

/** One exchange of a live call as heard: what the learner said (if anything) and the tutor's line. */
export interface ApiLiveExchange {
  client_id: string;
  learner?: string;
  tutor?: string;
}

/**
 * A started conversation. Asked with `deferOpening`, the server answers at once with the conversation
 * only and the tutor's first line is streamed (`opening`); an older server still sends that line here.
 * `mode` "live" (only when the app asked for it): `live` holds the call to open instead.
 */
export type ApiStartedConversation = { conversation_id: number; mode?: 'classic' | 'live'; live?: ApiLiveGrant } & Partial<ApiTurn>;

/** A tutor line's voice, made again after it failed to arrive the first time. */
export interface ApiSpeech {
  url: string;
  ms: number;
}

/** A tutor voice the learner can pick (Settings → Tutor). Admins keep the list in the panel. */
export interface ApiTutorVoice {
  id: number;
  /** As the app shows it, per UI language. */
  name: Partial<Record<'uz' | 'ru' | 'en', string>>;
  gender: 'female' | 'male';
  /** The voice a conversation in the asked language gets when the learner picked none. */
  default: boolean;
}

export interface ApiMistake {
  said: string;
  correct: string;
  note?: string;
}

export interface ApiNewWord {
  word: string;
  translation: string;
  form?: string;
  example?: string;
}

export interface ApiResult {
  conversation_id: number;
  speech: number;
  vocabulary: number;
  grammar: number;
  overall: number;
  mistakes: ApiMistake[];
  new_words: ApiNewWord[];
}

/** A word on the learner's list as the server keeps it: a dictionary word plus this learner's schedule. */
export interface ApiUserWord {
  id: string;
  /** The dictionary spelling, which may differ from how this device wrote it. */
  word: string;
  language: StudyLanguage;
  pos: string | null;
  transcription: string | null;
  translation: string | null;
  translation_language: string | null;
  form: string | null;
  context_sentence: string | null;
  source: WordSource;
  status: WordStatus;
  ease: number;
  interval_days: number;
  repetitions: number;
  lapses: number;
  due_at: string;
  last_reviewed_at: string | null;
  updated_at: string;
  deleted: boolean;
}

/** A word as this device last saw it, for `POST /vocabulary/sync`. `id` is null until the server has assigned one. */
export type ApiUserWordChange = Omit<ApiUserWord, 'id' | 'pos' | 'transcription'> & { id: string | null };

export interface ApiReviewAnswer {
  id: string | null;
  word: string;
  language: StudyLanguage;
  rating: ReviewRating;
  answered_at: string;
  duration_ms: number | null;
}

export type MistakeCategory =
  | 'verb_form'
  | 'case_ending'
  | 'agreement'
  | 'word_order'
  | 'preposition'
  | 'article'
  | 'pronoun'
  | 'word_choice'
  | 'spelling'
  | 'other';

/** One entry of the mistakes notebook: a correction the tutor made, merged each time it is made again. */
export interface ApiNotebookMistake {
  id: string;
  language: StudyLanguage;
  said: string;
  correct: string;
  note: string | null;
  note_language: 'uz' | 'ru' | 'en' | null;
  category: MistakeCategory;
  occurrences: number;
  status: 'new' | 'learning' | 'known';
  repetitions: number;
  lapses: number;
  due_at: string;
  first_seen_at: string;
  last_seen_at: string;
  last_reviewed_at: string | null;
  conversation_id: string | null;
  /** The topic of the chat it was last made in; null once that chat is deleted, missing on older servers. */
  scenario_id?: string | null;
}

export interface ApiMistakeSummary {
  total: number;
  due: number;
  learning: number;
  mastered: number;
  next_due_at: string | null;
  /** Count per category, largest first. */
  categories: Partial<Record<MistakeCategory, number>>;
}

export type MistakeExercise = 'choice' | 'spot' | 'build';

export interface ApiMistakeAnswer {
  id: string;
  correct: boolean;
  exercise: MistakeExercise;
  answered_at: string;
  duration_ms: number | null;
}

/** `POST /pronunciation/assess`. `error_type` follows Azure: None, Mispronunciation, Omission, Insertion. */
export interface ApiPronunciation {
  score: number;
  words: { word: string; score: number; error_type: string }[];
  tips: { word: string; sound: string | null; problem: string; how_to: string }[];
  /** Words scored below 80, in dictionary form with a meaning in `ui_language`. Missing on older servers. */
  new_words?: { word: string; form: string | null; translation: string }[];
}

/** `POST /translations`: a translator answer, from the server's store when anyone asked it before. */
export interface ApiTranslation {
  source_language: string;
  target_language: string;
  translation: string;
  reading: string;
  stressed: string;
  corrected_input: string;
  meanings: { translation: string; part_of_speech: string; example: { source: string; target: string } | null }[];
  alternatives: { text: string; register: string }[];
  note: string;
}

export interface ApiTranslationQuery {
  text: string;
  /** A language code, or 'auto' to have it detected. */
  source: string;
  target: string;
  ui_language: 'uz' | 'ru' | 'en';
  uz_script: 'latin' | 'cyrillic';
}

/** A read-aloud line from the server's shared pool. */
export interface ApiPhrase {
  id: number;
  text: string;
  level: 'easy' | 'medium' | 'hard';
}

/** A notification already put into words by the server, in the language asked for. */
export interface ApiNotification {
  id: string;
  type: string;
  kind: string;
  title: string;
  body: string;
  /** `target` names a screen, not a path; unknown ones are ignored. */
  action: { target: string; label: string } | null;
  read: boolean;
  created_at: string;
}

/** Either the listed notifications or all of them (up to `before`, when given). */
export type ApiNotificationSelection = { ids: string[] } | { all: true; before?: string };

/** `opening`: the tutor's first line of a conversation started with `deferOpening` (streamed turns only). */
export type TurnPayload = ({ text: string } | { audio: string; mime: string } | { opening: true }) & {
  tone?: TutorTone;
  /** Streamed turns: the voice may come as several `audio` events (with `text` and `last`). */
  clips?: boolean;
  /** Streamed turns: the same id on every retry of one turn, so the server answers (and charges) it once. */
  client_id?: string;
};

/**
 * Events of `POST /conversations/{id}/turns/stream`, in the order they arrive:
 * `transcript` (voice turns), `delta`… (the reply as it is written; none when a retry is answered from
 * what was saved), `reply` (final text), `audio` (once the voice is recorded; absent if that failed),
 * `saved` (the turn's id, once stored), `done`. `error` may replace any of them.
 */
export type TurnStreamEvent =
  | { event: 'transcript'; data: { text: string } }
  | { event: 'delta'; data: { text: string } }
  | { event: 'reply'; data: { id?: number | null; reply: string; emotion: string } }
  /** With `clips`: one per piece, `url` null for a piece that failed. Without: once, for the whole reply. */
  | { event: 'audio'; data: { url: string | null; ms: number | null; text?: string; last?: boolean } }
  | { event: 'saved'; data: { id: number } }
  | { event: 'error'; data: { type?: string; status?: number } }
  | { event: 'done'; data: { id?: number } | null };

export const endpoints = {
  /** Public, and answered without the `{ data }` envelope. */
  bootstrap: () => apiBody<{ scenarios: ApiScenario[] }>('/bootstrap'),

  /** `uiLanguage` becomes the language of a newly created profile; an existing one keeps its own. */
  signInWithGoogle: (idToken: string, device: string, uiLanguage: 'uz' | 'ru' | 'en') =>
    api<{ token: string; user: ApiUser }>('POST', '/auth/google', { body: { id_token: idToken, device, ui_language: uiLanguage } }),
  /** Opens a Telegram sign-in: the deep links into the bot, and the secret to poll with. */
  startTelegramLogin: (device: string, uiLanguage: 'uz' | 'ru' | 'en') =>
    api<ApiTelegramLogin>('POST', '/auth/telegram', { body: { device, ui_language: uiLanguage } }),
  /** Not idempotent: an approved attempt hands out its session token exactly once. */
  checkTelegramLogin: (id: string, secret: string, signal?: AbortSignal) =>
    api<ApiTelegramCheck>('POST', `/auth/telegram/${encodeURIComponent(id)}`, { body: { secret }, signal, timeoutMs: 10_000 }),
  signOut: () => api<void>('DELETE', '/auth/session'),

  me: () => api<ApiUser>('GET', '/me'),
  updateMe: (patch: ApiProfilePatch) => api<ApiUser>('PUT', '/me', { body: patch }),
  uploadAvatar: (photo: FormData) => api<ApiUser>('POST', '/me/avatar', { body: photo, timeoutMs: UPLOAD_TIMEOUT_MS, idempotent: true }),
  deleteAvatar: () => api<ApiUser>('DELETE', '/me/avatar'),
  stats: () => api<ApiStats>('GET', '/stats'),
  certificateStatus: () => api<ApiCertificateStatus>('GET', '/certificate'),
  /** Safe to repeat: the server hands back the certificate already issued for this level. */
  issueCertificate: () => api<ApiCertificate>('POST', '/certificate', { idempotent: true }),
  certificateDocument: (serial: string) => api<{ html: string }>('GET', `/certificate/${serial}/document`),
  history: () => api<ApiHistoryItem[]>('GET', '/history'),
  /** Links set by the admin (the Telegram channel); null when there is none. */
  supportLinks: () => api<{ telegram_url: string | null }>('GET', '/support'),
  supportTickets: () => api<ApiSupportTicket[]>('GET', '/support/tickets'),
  sendSupportTicket: (ticket: ApiSupportTicketInput) => api<{ id: number; status: SupportStatus }>('POST', '/support/tickets', { body: ticket }),
  /** `month` is `YYYY-MM`; the current month when left out. */
  calendar: (month?: string) => api<ApiCalendar>('GET', month ? `/progress/calendar?month=${month}` : '/progress/calendar'),
  path: (language: StudyLanguage) => api<ApiPath>('GET', `/path?language=${language}`),
  leaderboard: (period: LeaderboardPeriod, limit: number) => api<ApiLeaderboard>('GET', `/leaderboard?period=${period}&limit=${limit}`),

  /** Creates the conversation without waiting for the model; its first line is then streamed with `opening`. */
  /** `voice`: a tutor voice id, or null for the language's default (so is one the server no longer has). */
  /** `live`: this app can hold a Gemini Live call; the server decides (`mode`) whether it gets one. */
  startConversation: (scenarioId: string, targetLanguage: StudyLanguage, tone: TutorTone, voice: number | null, live: boolean, signal?: AbortSignal) =>
    api<ApiStartedConversation>('POST', '/conversations', {
      body: { scenario_id: scenarioId, target_language: targetLanguage, tone, defer_opening: true, voice, live },
      // An older server ignores `defer_opening` and writes the first line before it answers.
      timeoutMs: AI_TIMEOUT_MS,
      signal,
    }),
  sendTurn: (conversationId: number, payload: TurnPayload, signal?: AbortSignal) =>
    api<ApiTurn>('POST', `/conversations/${conversationId}/turns`, { body: payload, timeoutMs: AI_TIMEOUT_MS, signal }),
  /** Same turn as `sendTurn`, answered as a stream. Throws `StreamUnsupportedError` on servers without it. */
  streamTurn: (conversationId: number, payload: TurnPayload, onEvent: (event: TurnStreamEvent) => void, signal?: AbortSignal) =>
    streamEvents(`/conversations/${conversationId}/turns/stream`, {
      body: payload,
      // Between events, not for the whole reply: a long answer keeps the stream alive by itself.
      idleTimeoutMs: AI_TIMEOUT_MS,
      signal,
      onEvent: (event, data) => onEvent({ event, data } as TurnStreamEvent),
    }),
  /** Voices a tutor line again, or `text` (a part of it, e.g. what is left after a piece already heard). */
  turnSpeech: (conversationId: number, turnId: number, text: string, signal?: AbortSignal) =>
    api<ApiSpeech>('POST', `/conversations/${conversationId}/turns/${turnId}/speech`, {
      body: { text },
      timeoutMs: AI_TIMEOUT_MS,
      idempotent: true,
      signal,
    }),
  tutorVoices: (language: StudyLanguage, signal?: AbortSignal) =>
    api<ApiTutorVoice[]>('GET', `/tutor-voices?language=${encodeURIComponent(language)}`, { signal }),
  /** The tutor greeting the learner in that voice and language; the same text each time, so it is cached. */
  voiceSample: (voiceId: number, language: StudyLanguage, signal?: AbortSignal) =>
    api<ApiSpeech>('POST', `/tutor-voices/${voiceId}/sample`, {
      body: { language },
      timeoutMs: AI_TIMEOUT_MS,
      idempotent: true,
      signal,
    }),
  /**
   * A new token for a live call under way. `resumable`: the app holds Google's resumption handle, so the
   * call goes on where it was. 503 `live_unavailable`: no more live calls now; go on the classic way.
   */
  liveSession: (conversationId: number, resumable: boolean) =>
    api<ApiLiveGrant>('POST', `/conversations/${conversationId}/live`, { body: { resumable }, timeoutMs: AI_TIMEOUT_MS }),
  /** Stores what was said on the call. Each exchange is stored once by its `client_id`, so resending is safe. */
  liveTurns: (conversationId: number, turns: ApiLiveExchange[]) =>
    api<{ stored: number }>('POST', `/conversations/${conversationId}/live/turns`, { body: { turns }, idempotent: true }),
  hint: (conversationId: number) =>
    api<{ hint: string }>('POST', `/conversations/${conversationId}/hint`, { timeoutMs: AI_TIMEOUT_MS, idempotent: true }),
  finish: (conversationId: number) =>
    api<ApiResult>('POST', `/conversations/${conversationId}/finish`, { timeoutMs: AI_TIMEOUT_MS, idempotent: true }),

  /** Multipart: `audio` (m4a), `reference`, `language`, `ui_language`. Stateless, so safe to retry. */
  assessPronunciation: (form: FormData, signal?: AbortSignal) =>
    api<ApiPronunciation>('POST', '/pronunciation/assess', { body: form, timeoutMs: AI_TIMEOUT_MS, idempotent: true, signal }),

  lookup: (word: string, sentence: string, language: string, targetLanguage: StudyLanguage, signal?: AbortSignal) =>
    api<{ form: string; translation: string }>('POST', '/vocabulary/lookup', {
      body: { word, sentence, language, target_language: targetLanguage },
      timeoutMs: AI_TIMEOUT_MS,
      idempotent: true,
      signal,
    }),
  /** Stored answers come back at once; the server only asks the AI (and charges the quota) for new text. */
  translate: (query: ApiTranslationQuery, signal?: AbortSignal) =>
    api<ApiTranslation>('POST', '/translations', { body: query, timeoutMs: AI_TIMEOUT_MS, idempotent: true, signal }),
  /**
   * Lines to read aloud that this learner was never given (repeats only once the pool is exhausted
   * and the AI may not write more). Handing them out marks them seen, so never retried blindly.
   */
  nextPhrases: (language: StudyLanguage, level: 'easy' | 'medium' | 'hard', limit: number) =>
    api<ApiPhrase[]>('POST', '/pronunciation/phrases/next', { body: { language, level, limit }, timeoutMs: AI_TIMEOUT_MS }),
  syncWords: (cursor: string | null, changes: ApiUserWordChange[]) =>
    api<{ words: ApiUserWord[]; cursor: string }>('POST', '/vocabulary/sync', { body: { cursor, changes } }),
  /** The server ignores answers it has already logged, so a round is safe to resend. */
  reviewWords: (answers: ApiReviewAnswer[]) => api<{ xp: number }>('POST', '/vocabulary/reviews', { body: { answers }, idempotent: true }),

  mistakes: (language: StudyLanguage, options: { category?: MistakeCategory; cursor?: string | null } = {}) => {
    const query = new URLSearchParams({ language });
    if (options.category) query.set('category', options.category);
    if (options.cursor) query.set('cursor', options.cursor);
    return apiPage<ApiNotebookMistake>(`/mistakes?${query.toString()}`);
  },
  mistakeSummary: (language: StudyLanguage) => api<ApiMistakeSummary>('GET', `/mistakes/summary?language=${language}`),
  /** Due mistakes first, topped up with the ones not mastered yet. Reading it changes nothing. */
  mistakePractice: (language: StudyLanguage, limit = 10) => api<ApiNotebookMistake[]>('GET', `/mistakes/practice?language=${language}&limit=${limit}`),
  /** The server ignores answers it has already logged, so a round is safe to resend. */
  reviewMistakes: (answers: ApiMistakeAnswer[]) => api<{ xp: number }>('POST', '/mistakes/reviews', { body: { answers }, idempotent: true }),
  /** "Not a mistake": hidden for good, also when made again. Idempotent. */
  dismissMistake: (id: string) => api<void>('DELETE', `/mistakes/${id}`),
  restoreMistake: (id: string) => api<ApiNotebookMistake>('POST', `/mistakes/${id}/restore`, { idempotent: true }),

  notifications: (language: 'uz' | 'ru' | 'en', limit = 50) =>
    apiPage<ApiNotification, { unread_count: number }>(`/notifications?limit=${limit}&lang=${language}`),
  /** Both are idempotent on the server: ids already read, deleted or unknown are skipped. */
  readNotifications: (selection: ApiNotificationSelection) =>
    api<{ unread_count: number }>('POST', '/notifications/read', { body: selection, idempotent: true }),
  deleteNotifications: (selection: ApiNotificationSelection) =>
    api<{ unread_count: number }>('POST', '/notifications/delete', { body: selection, idempotent: true }),
  /** Registering the same device again changes nothing, so it is safe to resend. */
  registerPushToken: (token: string, platform: 'android' | 'ios') =>
    api<void>('POST', '/me/push-token', { body: { token, platform }, idempotent: true }),
};
