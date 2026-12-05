import { useCallback, useEffect, useRef, useState } from 'react';

import { useT } from '@/i18n';
import {
  ConnectError,
  conversationService,
  type ConversationSession,
  type NoticeCode,
  type RecordedAudio,
} from '@/services/conversation';
import { activeTutorTone, useSettingsStore } from '@/store/settingsStore';
import { useUserStore } from '@/store/userStore';
import { pushTutorPrefs } from '@/services/session/profileSync';
import type { AiMessage, ConversationResult, LearnerProfile, Scenario, TutorTone, VoiceState } from '@/types';

export type ConnectionStatus = 'connecting' | 'ready' | 'error';
export type HintState =
  | { status: 'hidden' }
  | { status: 'loading' }
  | { status: 'shown'; text: string };

const HIDDEN_HINT: HintState = { status: 'hidden' };

/** A turn that failed, or something the screen itself has to tell the learner. */
export type ScreenNotice = NoticeCode | 'voiceMissing' | 'handsFreeOn' | 'handsFreeOff';

function ageFrom(birthDate: string | null): number | null {
  if (!birthDate) return null;
  const born = new Date(birthDate);
  const now = new Date();
  let age = now.getFullYear() - born.getFullYear();
  if (now.getMonth() < born.getMonth() || (now.getMonth() === born.getMonth() && now.getDate() < born.getDate())) age -= 1;
  return age;
}

/** Only a connection problem is reported as one; a server or AI failure gets its own message. */
function connectErrorKey(error: unknown) {
  if (!(error instanceof ConnectError) || error.code === 'network') return 'error.connect' as const;
  return error.code === 'quota' ? ('notice.quota' as const) : ('error.connectServer' as const);
}

/** Snapshot of who is talking, taken when a session starts. */
function currentLearner(): LearnerProfile {
  const user = useUserStore.getState();
  const settings = useSettingsStore.getState();
  return {
    name: user.name,
    tone: activeTutorTone(settings),
    gender: user.gender,
    country: user.country,
    age: ageFrom(user.birthDate),
    level: user.level,
    goals: user.goals,
    uiLanguage: settings.language,
    studyLanguage: settings.studyLanguage,
    tutorVoiceId: settings.tutorVoice?.id ?? null,
  };
}

/** Binds a `ConversationSession` to React state. Contains no provider-specific code. */
export function useConversation(scenario: Scenario) {
  const t = useT();
  const sessionRef = useRef<ConversationSession | null>(null);
  /** Whether the learner has given at least one answer, so there is something to evaluate. */
  const answeredRef = useRef(false);
  const greetedRef = useRef(false);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [voiceState, setVoiceState] = useState<VoiceState>('idle');
  const [message, setMessage] = useState<AiMessage | null>(null);
  const [learnerText, setLearnerText] = useState<string | null>(null);
  const [hint, setHint] = useState<HintState>(HIDDEN_HINT);
  const [finishing, setFinishing] = useState(false);
  const [notice, setNotice] = useState<{ code: ScreenNotice; id: number } | null>(null);
  /** The conversation is a live call: the session plays the tutor and keeps the microphone open itself. */
  const [live, setLive] = useState(false);
  const tone = useSettingsStore(activeTutorTone);

  useEffect(() => {
    const session = conversationService.createSession(scenario, currentLearner());
    answeredRef.current = false;
    greetedRef.current = false;
    sessionRef.current = session;
    const unsubscribe = session.subscribe((event) => {
      switch (event.type) {
        case 'state':
          setVoiceState(event.state);
          // 'thinking' after the greeting means the learner's turn was submitted.
          if (event.state === 'thinking' && greetedRef.current) answeredRef.current = true;
          // A new turn starts: the previous sentence is no longer news.
          if (event.state === 'listening') setLearnerText(null);
          break;
        case 'learnerMessage':
          setLearnerText(event.text);
          // On a call the learner just speaks; no turn is submitted.
          if (greetedRef.current) answeredRef.current = true;
          break;
        case 'aiMessage':
          greetedRef.current = true;
          setMessage(event.message);
          setHint(HIDDEN_HINT);
          break;
        case 'notice':
          setNotice({ code: event.code, id: Date.now() });
          break;
        case 'error':
          setErrorMessage(event.message);
          setStatus('error');
          break;
        case 'live':
          setLive(event.on);
          break;
      }
    });

    session
      .connect()
      .then(() => setStatus((current) => (current === 'error' ? current : 'ready')))
      .catch((error: unknown) => {
        if (__DEV__) console.warn('Conversation failed to start:', error instanceof ConnectError ? error.cause : error);
        setErrorMessage(t(connectErrorKey(error)));
        setStatus('error');
      });

    return () => {
      unsubscribe();
      session.dispose();
      sessionRef.current = null;
    };
  }, [scenario, attempt, t]);

  const retry = useCallback(() => {
    setStatus('connecting');
    setErrorMessage(null);
    setVoiceState('idle');
    setMessage(null);
    setLearnerText(null);
    setHint(HIDDEN_HINT);
    setLive(false);
    setAttempt((value) => value + 1);
  }, []);

  const hasAnswered = useCallback(() => answeredRef.current, []);

  /** Changes the tutor's mood from the next reply on, and remembers it for the next chats. */
  const setTone = useCallback((next: TutorTone) => {
    useSettingsStore.getState().setTutorTone(next);
    sessionRef.current?.setTone(next);
    void pushTutorPrefs({ tone: next });
  }, []);

  const dismissNotice = useCallback(() => setNotice(null), []);
  const showNotice = useCallback((code: ScreenNotice) => setNotice({ code, id: Date.now() }), []);

  const startListening = useCallback(() => sessionRef.current?.startListening(), []);
  const stopListening = useCallback(() => sessionRef.current?.stopListening(), []);
  const sendAudio = useCallback((audio: RecordedAudio) => sessionRef.current?.sendAudio(audio), []);
  const cancelListening = useCallback(() => sessionRef.current?.cancelListening(), []);
  const sendText = useCallback((text: string) => sessionRef.current?.sendText(text), []);
  const tapLive = useCallback(() => sessionRef.current?.tapLive?.(), []);
  const holdLive = useCallback((held: boolean) => sessionRef.current?.holdLive?.(held), []);

  const fetchVoice = useCallback(
    async (turnId: number, text: string) => (await sessionRef.current?.fetchVoice?.(turnId, text)) ?? null,
    [],
  );

  const toggleHint = useCallback(async () => {
    const session = sessionRef.current;
    if (!session) return;
    if (hint.status !== 'hidden') {
      setHint(HIDDEN_HINT);
      return;
    }
    setHint({ status: 'loading' });
    try {
      const text = await session.requestHint();
      setHint({ status: 'shown', text });
    } catch {
      setHint(HIDDEN_HINT);
    }
  }, [hint.status]);

  const finish = useCallback(async (): Promise<ConversationResult | null> => {
    const session = sessionRef.current;
    if (!session || finishing) return null;
    setFinishing(true);
    try {
      return await session.end();
    } catch {
      setErrorMessage(t('error.finish'));
      setStatus('error');
      return null;
    } finally {
      setFinishing(false);
    }
  }, [finishing, t]);

  return {
    status,
    errorMessage,
    voiceState,
    message,
    learnerText,
    hint,
    finishing,
    tone,
    setTone,
    hasAnswered,
    notice,
    showNotice,
    dismissNotice,
    retry,
    startListening,
    stopListening,
    sendText,
    sendAudio,
    cancelListening,
    toggleHint,
    finish,
    live,
    tapLive,
    holdLive,
    /** Set when the tutor speaks with the server's voice: a missing voice is asked for again with it. */
    fetchVoice: conversationService.serverVoiced ? fetchVoice : undefined,
  };
}
