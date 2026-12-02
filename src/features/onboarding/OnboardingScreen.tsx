import { FontAwesome6, Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/AppText';
import { BackButton } from '@/components/ui/BackButton';
import { Button } from '@/components/ui/Button';
import { ConfettiBurst } from '@/components/ui/ConfettiBurst';
import { PressableScale } from '@/components/ui/PressableScale';
import { Pressable3D } from '@/components/ui/Pressable3D';
import { useT, type Language } from '@/i18n';
import { haptics } from '@/services/haptics';
import type { StudyLanguage } from '@/services/learning';
import { pushOnboarding } from '@/services/session';
import { useSettingsStore } from '@/store/settingsStore';
import { useUserStore } from '@/store/userStore';
import { colors, radii, spacing, typography } from '@/theme';
import { usePalette, useThemedStyles, type Palette } from '@/theme/appearance';
import type { CountryCode, Gender, LearnerExperience, LearnerLevel, LearningFocus, LearningGoal, LevelSource, NativeLanguage, ReferralSource } from '@/types';

import { usePath } from '../path/usePath';
import { formatTime, useRemindersStore, type ReminderTime } from '../reminders/remindersStore';
import { requestReminderPermission } from '../reminders/scheduler';
import { openConversation } from '../scenarios/navigation';
import { BirthDateWheel } from './BirthDateWheel';
import { defaultBirth, parseBirth, type BirthDate } from './birthDate';
import { CountryPicker } from './CountryPicker';
import { DailyGoalPicker } from './DailyGoalPicker';
import { MascotBubble } from './MascotBubble';
import { OptionCard } from './OptionCard';
import {
  EXPERIENCES,
  FOCUS,
  GENDERS,
  GOALS,
  INTERFACE_OPTIONS,
  LEVELS,
  NATIVE_OPTIONS,
  REFERRAL_SOURCES,
  STUDY_OPTIONS,
  isInterfaceLanguage,
  levelLook,
} from './options';
import type { PlacementResult } from './placement/placement';
import { PlacementTest } from './placement/PlacementTest';
import { PlanReveal } from './PlanReveal';
import { ProgressSegments } from './ProgressSegments';
import { ReminderStep } from './ReminderStep';
import { Reveal } from './Reveal';

const SOURCE_ICON_SIZE = 26;

/** Long enough to see the choice light up, short enough to feel instant. */
const AUTO_ADVANCE_MS = 380;
/** "Start my first conversation" waits this long at most for the answers to reach the server. */
const SAVE_WAIT_MS = 4000;

type StepId =
  | 'study'
  | 'native'
  | 'name'
  | 'gender'
  | 'country'
  | 'birth'
  | 'source'
  | 'experience'
  | 'level'
  | 'goals'
  | 'focus'
  | 'daily'
  | 'reminder'
  | 'plan';

const STEPS: readonly { id: StepId; emoji: string }[] = [
  { id: 'study', emoji: '💬' },
  { id: 'native', emoji: '🏡' },
  { id: 'name', emoji: '👋' },
  { id: 'gender', emoji: '🙋' },
  { id: 'country', emoji: '🌍' },
  { id: 'birth', emoji: '🎂' },
  { id: 'source', emoji: '📣' },
  { id: 'experience', emoji: '📖' },
  { id: 'level', emoji: '📊' },
  { id: 'goals', emoji: '🧭' },
  { id: 'focus', emoji: '🎯' },
  { id: 'daily', emoji: '🔥' },
  { id: 'reminder', emoji: '🔔' },
  { id: 'plan', emoji: '🎉' },
];

/** A short line SOBO says before some questions, so the sign-up feels like a conversation. */
const LEADS: Partial<Record<StepId, 'onb.lead.gender' | 'onb.lead.experience' | 'onb.lead.daily' | 'onb.lead.reminder'>> = {
  gender: 'onb.lead.gender',
  experience: 'onb.lead.experience',
  daily: 'onb.lead.daily',
  reminder: 'onb.lead.reminder',
};

export function OnboardingScreen() {
  const home = usePalette();
  const styles = useThemedStyles(createStyles);
  const t = useT();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const initialName = useUserStore((state) => state.name);
  const completeOnboarding = useUserStore((state) => state.completeOnboarding);
  const setStudyLanguage = useSettingsStore((state) => state.setStudyLanguage);
  const uiLanguage = useSettingsStore((state) => state.language);
  const setUiLanguage = useSettingsStore((state) => state.setLanguage);

  const [step, setStep] = useState(0);
  const [forward, setForward] = useState(true);
  const [study, setStudy] = useState<StudyLanguage | null>(null);
  const [native, setNative] = useState<NativeLanguage | null>(null);
  const [name, setName] = useState(initialName);
  const [gender, setGender] = useState<Gender | null>(null);
  const [country, setCountry] = useState<CountryCode | null>(null);
  const [birth, setBirth] = useState<BirthDate>(defaultBirth);
  /** The wheels start on a placeholder date; it only counts once the learner has turned one. */
  const [birthTouched, setBirthTouched] = useState(false);
  const [source, setSource] = useState<ReferralSource | null>(null);
  const [experience, setExperience] = useState<LearnerExperience | null>(null);
  const [level, setLevel] = useState<LearnerLevel | null>(null);
  const [levelSource, setLevelSource] = useState<LevelSource | null>(null);
  const [placement, setPlacement] = useState<PlacementResult | null>(null);
  const [placing, setPlacing] = useState(false);
  const [goals, setGoals] = useState<LearningGoal[]>([]);
  const [focus, setFocus] = useState<LearningFocus[]>([]);
  const [daily, setDaily] = useState<number>(10);
  const [reminderTime, setReminderTime] = useState<ReminderTime>(() => useRemindersStore.getState().time);
  /** Whether the learner turned reminders on at the reminder step; null until they answer. */
  const [remindersOn, setRemindersOn] = useState<boolean | null>(null);
  const [planReady, setPlanReady] = useState(false);
  const [finishing, setFinishing] = useState(false);
  /** Pending move to the next step after a one-tap answer (see `autoAdvance`). */
  const autoAdvanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollRef = useRef<ScrollView>(null);

  // Someone who never studied the language is a beginner; asking them to test or rate themselves is noise.
  const steps = useMemo(() => STEPS.filter(({ id }) => id !== 'level' || experience !== 'none'), [experience]);
  const parsedBirth = useMemo(() => parseBirth(birth), [birth]);
  const stages = usePath();
  const firstStage = stages.find((stage) => stage.status === 'open') ?? stages[0];
  const current = steps[step];
  const direction = forward ? 'forward' : 'back';
  const isLast = step === steps.length - 1;
  const trimmedName = name.trim();

  const canContinue = {
    study: study !== null,
    native: native !== null,
    name: trimmedName.length >= 2,
    gender: gender !== null,
    country: country !== null,
    birth: birthTouched && parsedBirth !== null,
    source: source !== null,
    experience: experience !== null,
    level: level !== null,
    goals: goals.length > 0,
    focus: focus.length > 0,
    daily: true,
    reminder: true,
    plan: planReady,
  }[current.id];

  // The back button gives its own tap feedback; Android's hardware back needs none.
  const goBack = useCallback(() => {
    if (autoAdvanceTimer.current) clearTimeout(autoAdvanceTimer.current);
    autoAdvanceTimer.current = null;
    if (step === 0) {
      router.back();
      return;
    }
    // Coming back to the plan builds it again.
    setPlanReady(false);
    setForward(false);
    setStep((value) => value - 1);
  }, [step]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (step === 0) return false;
      goBack();
      return true;
    });
    return () => subscription.remove();
  }, [step, goBack]);

  const advance = () => {
    cancelAutoAdvance();
    setForward(true);
    setStep((value) => value + 1);
  };

  // One-answer steps move on by themselves: the tap is the answer. A short beat lets the chosen
  // card light up first, and a second tap within it (changing one's mind) restarts the wait.
  const cancelAutoAdvance = () => {
    if (autoAdvanceTimer.current) clearTimeout(autoAdvanceTimer.current);
    autoAdvanceTimer.current = null;
  };
  const autoAdvance = () => {
    cancelAutoAdvance();
    autoAdvanceTimer.current = setTimeout(() => {
      autoAdvanceTimer.current = null;
      haptics.light();
      setForward(true);
      setStep((value) => value + 1);
    }, AUTO_ADVANCE_MS);
  };
  useEffect(() => cancelAutoAdvance, []);

  const goNext = () => {
    if (!canContinue) return;
    if (!isLast) {
      advance();
      return;
    }
    void finish(false);
  };

  /**
   * Saves the answers and leaves for home, or straight into the first conversation. That one waits
   * (briefly) for the server to have the profile, so the tutor already knows the learner's level.
   */
  const finish = async (startFirst: boolean) => {
    if (finishing || !study || !native || !gender || !country || !level || !levelSource || !experience || !parsedBirth || !source) return;
    haptics.success();
    const answers = {
      studyLanguage: study,
      nativeLanguage: native,
      name: trimmedName,
      gender,
      country,
      birthDate: parsedBirth.iso,
      experience,
      level,
      levelSource,
      placementScore: levelSource === 'placement' ? (placement?.score ?? null) : null,
      goals,
      focus,
      dailyGoalMinutes: daily,
    };
    completeOnboarding(answers);
    const saving = pushOnboarding(answers, source);
    const scenarioId = startFirst ? firstStage?.scenario.id : undefined;
    if (scenarioId) {
      setFinishing(true);
      await Promise.race([saving, new Promise((resolve) => setTimeout(resolve, SAVE_WAIT_MS))]);
    }
    router.replace('/home');
    if (scenarioId) openConversation(scenarioId);
  };

  /** Keeps the chosen time either way, so turning reminders on later uses it. */
  const answerReminders = (enable: boolean) => {
    const reminders = useRemindersStore.getState();
    reminders.setTime(reminderTime);
    setRemindersOn(enable);
    if (enable) {
      haptics.success();
      reminders.setEnabled(true);
      // Asked here, where the learner just chose a time, so the home screen does not ask again.
      reminders.markPrompted();
      void requestReminderPermission();
    }
    advance();
  };

  const onPlanReady = useCallback(() => {
    setPlanReady(true);
    haptics.celebrate();
  }, []);

  // Applied at once, so the next steps already name the right tutor and language.
  const chooseStudy = (language: StudyLanguage) => {
    if (language !== study) setPlacement(null);
    // Nobody learns their own mother tongue here: that answer no longer stands.
    if (native === language) setNative(null);
    setStudy(language);
    setStudyLanguage(language);
    autoAdvance();
  };

  // The app switches to the mother tongue at once when it speaks it, so every following screen
  // is already in that language. Otherwise the learner confirms which language explains things,
  // preset to the one their speakers most often read.
  const chooseNative = (value: NativeLanguage) => {
    setNative(value);
    if (isInterfaceLanguage(value)) {
      setUiLanguage(value);
      autoAdvance();
      return;
    }
    cancelAutoAdvance();
    const preset = NATIVE_OPTIONS.find(({ id }) => id === value)?.explainIn;
    if (preset) setUiLanguage(preset);
  };

  const chooseExplainLanguage = (value: Language) => {
    haptics.selection();
    setUiLanguage(value);
  };

  const chooseExperience = (value: LearnerExperience) => {
    setExperience(value);
    if (value === 'none') {
      setLevel('beginner');
      setLevelSource('self');
      setPlacement(null);
    } else if (experience === 'none') {
      // The automatic "beginner" was never the learner's choice.
      setLevel(null);
      setLevelSource(null);
    }
    autoAdvance();
  };

  const chooseLevel = (value: LearnerLevel) => {
    setLevel(value);
    setLevelSource(placement?.level === value ? 'placement' : 'self');
    autoAdvance();
  };

  const chooseGender = (value: Gender) => {
    setGender(value);
    autoAdvance();
  };

  const chooseCountry = (value: CountryCode) => {
    setCountry(value);
    autoAdvance();
  };

  const chooseSource = (value: ReferralSource) => {
    setSource(value);
    autoAdvance();
  };

  // A wheel never knows when the learner is done, so the date waits for "Continue".
  const changeBirth = (value: BirthDate) => {
    setBirth(value);
    setBirthTouched(true);
  };

  const finishPlacement = (result: PlacementResult) => {
    setPlacement(result);
    setLevel(result.level);
    setLevelSource('placement');
    setPlacing(false);
    advance();
  };

  const toggle = <T,>(list: T[], item: T): T[] => (list.includes(item) ? list.filter((value) => value !== item) : [...list, item]);

  if (placing && study) {
    return <PlacementTest language={study} onFinish={finishPlacement} onExit={() => setPlacing(false)} />;
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'web' ? undefined : 'padding'} style={styles.root}>
      <LinearGradient colors={[home.primarySoft, home.background]} style={styles.backdrop} pointerEvents="none" />

      <View style={[styles.top, { paddingTop: insets.top + spacing.sm }]}>
        <BackButton onPress={goBack} />
        <ProgressSegments count={steps.length} step={step} />
      </View>

      {/* SOBO asks every question; it stays mounted across steps, so the mascot never reloads. */}
      <View style={styles.mascot}>
        <MascotBubble
          emoji={current.emoji}
          lead={LEADS[current.id] ? t(LEADS[current.id]!, { name: trimmedName }) : undefined}
          text={current.id === 'plan' ? (planReady ? t('onb.plan.ready', { name: trimmedName }) : t('onb.plan.building')) : t(`onb.${current.id}.title`)}
          note={current.id === 'plan' ? (planReady ? t('onb.plan.subtitle') : undefined) : t(`onb.${current.id}.subtitle`)}
          cheer={current.id === 'plan' && planReady}
        />
      </View>

      {current.id === 'country' ? (
        <View key="country" style={styles.countryStep}>
          <Reveal index={0} direction={direction} style={styles.countryPicker}>
            <CountryPicker value={country} onChange={chooseCountry} />
          </Reveal>
        </View>
      ) : (
        <ScrollView ref={scrollRef} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
          <View key={current.id} style={styles.step}>
            <View style={styles.body}>
              {current.id === 'study'
                ? STUDY_OPTIONS.map(({ id, emoji }, index) => (
                    <Reveal key={id} index={2 + index}>
                      <OptionCard
                        emoji={emoji}
                        title={t(`study.${id}`)}
                        description={t(`study.${id}.desc`)}
                        selected={study === id}
                        onPress={() => chooseStudy(id)}
                      />
                    </Reveal>
                  ))
                : null}

              {current.id === 'native' ? (
                <>
                  <View style={styles.grid}>
                    {NATIVE_OPTIONS.filter(({ id }) => id !== study).map(({ id, emoji, endonym }, index) => (
                      <Reveal key={id} index={2 + index} style={styles.cell}>
                        <OptionCard
                          tile
                          emoji={emoji}
                          title={endonym ?? t('native.other')}
                          // The name in the screen's language, unless it would only repeat the title.
                          description={endonym && id !== uiLanguage ? t(`native.${id}`) : undefined}
                          selected={native === id}
                          onPress={() => chooseNative(id)}
                        />
                      </Reveal>
                    ))}
                  </View>
                  {native && !isInterfaceLanguage(native) ? (
                    <Reveal index={0}>
                      <ExplainLanguagePicker value={uiLanguage} onChange={chooseExplainLanguage} />
                    </Reveal>
                  ) : null}
                </>
              ) : null}

              {current.id === 'name' ? (
                <Reveal index={2}>
                  <TextInput
                    value={name}
                    onChangeText={setName}
                    onSubmitEditing={goNext}
                    placeholder={t('onb.name.placeholder')}
                    placeholderTextColor={home.textMuted}
                    selectionColor={colors.primary}
                    autoFocus
                    autoCapitalize="words"
                    autoCorrect={false}
                    maxLength={30}
                    returnKeyType="next"
                    accessibilityLabel={t('onb.name.placeholder')}
                    style={styles.nameInput}
                  />
                </Reveal>
              ) : null}

              {current.id === 'gender'
                ? GENDERS.map(({ id, emoji }, index) => (
                    <Reveal key={id} index={2 + index}>
                      <OptionCard emoji={emoji} title={t(`onb.gender.${id}`)} selected={gender === id} onPress={() => chooseGender(id)} />
                    </Reveal>
                  ))
                : null}

              {current.id === 'birth' ? (
                <Reveal index={2}>
                  <BirthDateWheel value={birth} onChange={changeBirth} touched={birthTouched} />
                </Reveal>
              ) : null}

              {current.id === 'source' ? (
                <View style={styles.grid}>
                  {REFERRAL_SOURCES.map(({ id, icon, color }, index) => (
                    <Reveal key={id} index={2 + index} style={styles.cell}>
                      <OptionCard
                        tile
                        icon={<FontAwesome6 name={icon} size={SOURCE_ICON_SIZE} color={color ?? home.text} />}
                        title={t(`onb.source.${id}`)}
                        selected={source === id}
                        onPress={() => chooseSource(id)}
                      />
                    </Reveal>
                  ))}
                </View>
              ) : null}

              {current.id === 'experience'
                ? EXPERIENCES.map(({ id, emoji }, index) => (
                    <Reveal key={id} index={2 + index}>
                      <OptionCard
                        emoji={emoji}
                        title={t(`onb.experience.${id}`)}
                        description={t(`onb.experience.${id}.desc`)}
                        selected={experience === id}
                        onPress={() => chooseExperience(id)}
                      />
                    </Reveal>
                  ))
                : null}

              {current.id === 'level' ? (
                <>
                  <Reveal index={2}>
                    {placement ? (
                      <PlacementBadge result={placement} onRetry={() => setPlacing(true)} />
                    ) : (
                      <PlacementCta onPress={() => setPlacing(true)} />
                    )}
                  </Reveal>
                  <Reveal index={3}>
                    <View style={styles.divider}>
                      <View style={styles.rule} />
                      <AppText variant="captionStrong" color={home.textMuted}>
                        {t('onb.level.manual')}
                      </AppText>
                      <View style={styles.rule} />
                    </View>
                  </Reveal>
                  {LEVELS.map(({ id, emoji, cefr }, index) => (
                    <Reveal key={id} index={4 + index}>
                      <OptionCard
                        emoji={emoji}
                        tag={cefr}
                        title={t(`onb.level.${id}`)}
                        description={t(`onb.level.${id}.desc`)}
                        selected={level === id}
                        onPress={() => chooseLevel(id)}
                      />
                    </Reveal>
                  ))}
                </>
              ) : null}

              {current.id === 'goals' ? (
                <View style={styles.grid}>
                  {GOALS.map(({ id, emoji }, index) => (
                    <Reveal key={id} index={2 + index} style={styles.cell}>
                      <OptionCard
                        tile
                        multi
                        emoji={emoji}
                        title={t(`onb.goal.${id}`)}
                        selected={goals.includes(id)}
                        onPress={() => setGoals((list) => toggle(list, id))}
                      />
                    </Reveal>
                  ))}
                </View>
              ) : null}

              {current.id === 'focus' ? (
                <View style={styles.grid}>
                  {FOCUS.map(({ id, emoji }, index) => (
                    <Reveal key={id} index={2 + index} style={styles.cell}>
                      <OptionCard
                        tile
                        multi
                        emoji={emoji}
                        title={t(`onb.focus.${id}`)}
                        selected={focus.includes(id)}
                        onPress={() => setFocus((list) => toggle(list, id))}
                      />
                    </Reveal>
                  ))}
                </View>
              ) : null}

              {current.id === 'daily' ? (
                <Reveal index={2}>
                  <DailyGoalPicker
                    value={daily}
                    onChange={setDaily}
                    // The wheel opens under the grid: bring it into view once it has room.
                    onExpand={() => setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 350)}
                  />
                </Reveal>
              ) : null}

              {current.id === 'reminder' ? (
                <Reveal index={2}>
                  <ReminderStep time={reminderTime} onChange={setReminderTime} name={trimmedName} dailyMinutes={daily} />
                </Reveal>
              ) : null}

              {current.id === 'plan' && study && level ? (
                <PlanReveal onReady={onPlanReady}>
                  <View style={styles.plan}>
                    <PlanRow emoji={STUDY_OPTIONS.find(({ id }) => id === study)?.emoji ?? '🗣️'} label={t('onb.plan.language')} value={t(`study.${study}`)} />
                    {native ? (
                      <PlanRow emoji={NATIVE_OPTIONS.find(({ id }) => id === native)?.emoji ?? '🌐'} label={t('onb.plan.native')} value={t(`native.${native}`)} />
                    ) : null}
                    <PlanRow
                      emoji={levelLook(level).emoji}
                      label={t('onb.plan.level')}
                      value={`${t(`onb.level.${level}`)} · ${levelLook(level).cefr}`}
                      note={levelSource === 'placement' && placement ? t('onb.plan.tested', { n: placement.score }) : undefined}
                    />
                    <PlanRow emoji="🔥" label={t('onb.plan.daily')} value={t('common.minutes', { n: daily })} />
                    <PlanRow
                      emoji="🔔"
                      label={t('onb.plan.reminder')}
                      value={remindersOn ? formatTime(reminderTime) : t('onb.plan.reminderOff')}
                    />
                    <PlanRow emoji="🧭" label={t('onb.plan.goals')} value={goals.map((goal) => t(`onb.goal.${goal}`)).join(', ')} />
                    <PlanRow emoji="🎯" label={t('onb.plan.focus')} value={focus.map((item) => t(`onb.focus.${item}`)).join(', ')} last />
                  </View>
                </PlanReveal>
              ) : null}
            </View>
          </View>
        </ScrollView>
      )}

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, spacing.lg) }]}>
        {current.id === 'reminder' ? (
          <>
            <Button title={t('onb.reminder.enable')} icon="notifications" onPress={() => answerReminders(true)} />
            <Button title={t('onb.reminder.skip')} variant="soft" onPress={() => answerReminders(false)} />
          </>
        ) : isLast && firstStage ? (
          // The first conversation right away: the app's real value, before anything else.
          <>
            <Button
              title={t('onb.startFirst')}
              icon="mic"
              iconPosition="right"
              loading={finishing}
              disabled={!canContinue}
              onPress={() => void finish(true)}
            />
            <Button title={t('onb.toHome')} variant="soft" disabled={!canContinue || finishing} onPress={() => void finish(false)} />
          </>
        ) : (
          <Button
            title={isLast ? t('onb.finish') : t('onb.continue')}
            icon={isLast ? 'rocket' : 'arrow-forward'}
            iconPosition="right"
            disabled={!canContinue}
            onPress={goNext}
          />
        )}
      </View>

      {current.id === 'plan' && planReady ? <ConfettiBurst origin={{ x: width / 2, y: insets.top + 140 }} /> : null}
    </KeyboardAvoidingView>
  );
}

/** The recommended path on the level step: a blue card that starts the test. */
function PlacementCta({ onPress }: { onPress: () => void }) {
  const t = useT();
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable3D
      accessibilityRole="button"
      accessibilityLabel={t('onb.level.test')}
      onPress={() => {
        haptics.medium();
        onPress();
      }}
      edgeColor="#1A84BF"
      radius={radii.xl}
      faceStyle={styles.ctaFace}
    >
      <LinearGradient colors={[colors.primaryLight, colors.primary]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.cta}>
        <View style={styles.ctaIcon}>
          <AppText style={styles.ctaEmoji}>🎯</AppText>
        </View>
        <View style={styles.ctaTexts}>
          <View style={styles.ctaBadge}>
            <AppText variant="captionStrong" color={colors.onPrimary}>
              {t('onb.level.recommended')}
            </AppText>
          </View>
          <AppText variant="subheading" color={colors.onPrimary}>
            {t('onb.level.test')}
          </AppText>
          <AppText variant="caption" color="rgba(255,255,255,0.9)">
            {t('onb.level.test.desc')}
          </AppText>
        </View>
        <Ionicons name="chevron-forward" size={22} color={colors.onPrimary} />
      </LinearGradient>
    </Pressable3D>
  );
}

/** Replaces the call to action once the test is taken. */
function PlacementBadge({ result, onRetry }: { result: PlacementResult; onRetry: () => void }) {
  const t = useT();
  const home = usePalette();
  const styles = useThemedStyles(createStyles);
  const look = levelLook(result.level);
  return (
    <View style={styles.badge}>
      <View style={[styles.badgeIcon, { backgroundColor: home.successFill }]}>
        <Ionicons name="checkmark-circle" size={26} color={home.successInk} />
      </View>
      <View style={styles.ctaTexts}>
        <AppText variant="caption" color={home.textMuted}>
          {t('onb.level.tested')}
        </AppText>
        <AppText variant="bodyStrong" color={home.text}>
          {t(`onb.level.${result.level}`)} · {look.cefr} · {result.score}%
        </AppText>
      </View>
      <PressableScale accessibilityRole="button" hitSlop={8} onPress={onRetry}>
        <AppText variant="captionStrong" color={home.accent}>
          {t('placement.retry')}
        </AppText>
      </PressableScale>
    </View>
  );
}

/**
 * Shown when the mother tongue is not one the app speaks: which of its languages explains things.
 * Switching it re-renders the whole screen in that language right away, which is the preview.
 */
function ExplainLanguagePicker({ value, onChange }: { value: Language; onChange: (value: Language) => void }) {
  const t = useT();
  const home = usePalette();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.explain}>
      <View style={styles.explainHead}>
        <Ionicons name="chatbubble-ellipses" size={18} color={home.accent} />
        <AppText variant="bodyStrong" color={home.text} style={styles.ctaTexts}>
          {t('onb.native.explain')}
        </AppText>
      </View>
      <View style={styles.segments} accessibilityRole="radiogroup">
        {INTERFACE_OPTIONS.map(({ id, label }) => {
          const active = value === id;
          return (
            <Pressable3D
              key={id}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              accessibilityLabel={label}
              onPress={() => onChange(id)}
              edgeColor={active ? '#1A84BF' : home.rimBottom}
              depth={4}
              radius={radii.md}
              style={styles.segmentOuter}
              faceStyle={[styles.segment, active && styles.segmentActive]}
            >
              <AppText variant="captionStrong" color={active ? home.accent : home.text} numberOfLines={1}>
                {label}
              </AppText>
            </Pressable3D>
          );
        })}
      </View>
      <AppText variant="caption" color={home.textMuted}>
        {t('onb.native.explain.hint')}
      </AppText>
    </View>
  );
}

function PlanRow({ emoji, label, value, note, last = false }: { emoji: string; label: string; value: string; note?: string; last?: boolean }) {
  const home = usePalette();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={[styles.planRow, !last && styles.planRule]}>
      <View style={styles.planIcon}>
        <AppText style={styles.planEmoji}>{emoji}</AppText>
      </View>
      <View style={styles.ctaTexts}>
        <AppText variant="caption" color={home.textMuted}>
          {label}
        </AppText>
        <AppText variant="bodyStrong" color={home.text}>
          {value}
        </AppText>
      </View>
      {note ? (
        <View style={[styles.planNote, { backgroundColor: home.successFill }]}>
          <AppText variant="captionStrong" color={home.successInk}>
            {note}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

const createStyles = (home: Palette) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: home.background },
    backdrop: { position: 'absolute', top: 0, left: 0, right: 0, height: 360 },
    top: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      paddingHorizontal: spacing.xl,
    },
    mascot: { paddingHorizontal: spacing.xl, paddingTop: spacing.lg },
    scroll: { flexGrow: 1, gap: spacing.xxl, paddingHorizontal: spacing.xl, paddingTop: spacing.xl, paddingBottom: spacing.xl },
    step: { gap: spacing.xxl },
    countryStep: { flex: 1, gap: spacing.lg, paddingHorizontal: spacing.xl, paddingTop: spacing.lg },
    countryPicker: { flex: 1 },
    body: { gap: spacing.md },
    nameInput: {
      ...typography.heading,
      height: 64,
      paddingHorizontal: spacing.xl,
      textAlign: 'center',
      borderRadius: radii.lg,
      borderWidth: 2,
      borderBottomWidth: 5,
      borderColor: colors.primary,
      borderBottomColor: '#1A84BF',
      backgroundColor: home.panel,
      color: home.text,
    },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
    cell: { width: '47.5%', flexGrow: 1, flexDirection: 'row' },
    divider: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginVertical: spacing.xs },
    rule: { flex: 1, height: 2, borderRadius: 1, backgroundColor: home.rim },
    ctaFace: { overflow: 'hidden' },
    cta: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg },
    ctaIcon: {
      width: 56,
      height: 56,
      borderRadius: radii.lg,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(255,255,255,0.22)',
    },
    ctaEmoji: { fontSize: 30, lineHeight: 36 },
    ctaTexts: { flex: 1, gap: 2 },
    ctaBadge: {
      alignSelf: 'flex-start',
      paddingHorizontal: spacing.sm,
      paddingVertical: 1,
      marginBottom: 2,
      borderRadius: radii.pill,
      backgroundColor: 'rgba(255,255,255,0.25)',
    },
    badge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      padding: spacing.lg,
      borderRadius: radii.xl,
      borderWidth: 2,
      borderBottomWidth: 5,
      borderColor: home.rim,
      borderBottomColor: home.rimBottom,
      backgroundColor: home.panel,
    },
    badgeIcon: { width: 48, height: 48, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center' },
    plan: {
      paddingHorizontal: spacing.lg,
      borderRadius: radii.xl,
      borderWidth: 2,
      borderBottomWidth: 6,
      borderColor: home.rim,
      borderBottomColor: home.rimBottom,
      backgroundColor: home.panel,
    },
    planRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.lg },
    planRule: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: home.divider },
    planIcon: { width: 44, height: 44, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center', backgroundColor: home.primaryTint },
    planEmoji: { fontSize: 22, lineHeight: 28 },
    planNote: { paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: radii.pill },
    footer: { gap: spacing.sm, paddingHorizontal: spacing.xl, paddingTop: spacing.md },
    explain: {
      gap: spacing.md,
      padding: spacing.lg,
      borderRadius: radii.xl,
      borderWidth: 2,
      borderBottomWidth: 6,
      borderColor: home.rim,
      borderBottomColor: home.rimBottom,
      backgroundColor: home.panel,
    },
    explainHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    // Chunky options like the profile's appearance switch, not a flat segmented control.
    segments: { flexDirection: 'row', gap: spacing.sm },
    segmentOuter: { flex: 1 },
    segment: {
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.xs,
      borderWidth: 2,
      borderColor: home.rim,
      backgroundColor: home.track,
    },
    segmentActive: { borderColor: colors.primary, backgroundColor: home.selected },
  });
