import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Fragment } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TAB_BAR_SPACE } from '@/components/navigation/FloatingTabBar';
import { useRefreshControl } from '@/components/ui/useRefreshControl';
import { useT } from '@/i18n';
import { useUserStore } from '@/store/userStore';
import { radii, spacing } from '@/theme';
import { usePalette, useThemedStyles, type Palette } from '@/theme/appearance';

import { ReminderPrompt } from '../reminders/ReminderPrompt';
import { useReminderRoute } from '../reminders/useReminderRoute';
import { usePath } from '../path/usePath';
import { LeaderboardCard } from '../leaderboard/LeaderboardCard';
import { countDue, useStudyCards, useVocabularyStore, visibleStreak } from '../vocabulary/vocabularyStore';
import { FeatureCard } from './FeatureCard';
import { HomeHeader } from './HomeHeader';
import { TodayPanel } from './TodayPanel';
import { VocabCard } from './VocabCard';

const MIC_ART = require('@/assets/icons3d/mikrafon-card.png');

/** Average of the latest conversation scores (out of 10). */
const RECENT_SCORES = 10;

export function HomeScreen() {
  const styles = useThemedStyles(createStyles);
  const home = usePalette();
  const t = useT();
  const insets = useSafeAreaInsets();
  const { refreshControl, version } = useRefreshControl();
  useReminderRoute();

  const name = useUserStore((state) => state.name);
  const goalMinutes = useUserStore((state) => state.dailyGoalMinutes);
  const minutesToday = useUserStore((state) => state.minutesToday);
  const history = useUserStore((state) => state.history);
  const cards = useStudyCards();
  const streak = useVocabularyStore(visibleStreak);

  const due = countDue(cards);
  const recent = history.slice(0, RECENT_SCORES);
  const average = recent.length ? recent.reduce((sum, entry) => sum + entry.score, 0) / recent.length : 0;
  const stages = usePath();
  const passedStages = stages.filter((stage) => stage.status === 'passed').length;
  const minutes = Math.floor(minutesToday);

  return (
    <View style={styles.root}>
      {/* One flat page now: the status bar follows the theme like on the other screens. */}
      <StatusBar style={home.statusBar} />
      {/* Outside the scroll view, so the header stays in place while the page scrolls under it. */}
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <HomeHeader name={name} />
      </View>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={refreshControl}
      >
        <Fragment key={version}>
          <View style={styles.top}>
            {/* Streak and today's goal on one ember card with the 3D calendar; the full calendar opens from it. */}
            <TodayPanel minutes={minutes} goalMinutes={goalMinutes} />
          </View>

          <View style={[styles.sheet, { paddingBottom: TAB_BAR_SPACE + insets.bottom + spacing.xl }]}>
            <FeatureCard
              title={t('home.talk.title')}
              icon="mic"
              image={MIC_ART}
              gradient={['#6FA8E8', '#2F6DBF']}
              edge="#24508F"
              stats={[
                { label: t('home.talk.sessions'), value: history.length },
                { label: t('home.talk.average'), value: recent.length ? average.toFixed(1) : 0 },
                { label: t('home.talk.today'), value: minutes },
              ]}
              // Opens the learning path ("Mavzular yo'lagi"); its own card on home was removed.
              onPress={() => router.push('/scenarios')}
            />
            <VocabCard cards={cards} due={due} onPress={() => router.navigate('/words')} />

            <LeaderboardCard />
          </View>
        </Fragment>
      </ScrollView>
      <ReminderPrompt />
    </View>
  );
}

const createStyles = (home: Palette) => StyleSheet.create({
  // A single flat page: the header sits on the page itself and every block below is a card on it.
  root: { flex: 1, backgroundColor: home.sheet },
  content: { flexGrow: 1 },
  // Its bottom padding and the page's top padding add up to the gap the two had inside one scroll view.
  header: {
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.sm,
    backgroundColor: home.sheet,
  },
  top: {
    gap: spacing.lg,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.sm,
  },
  sheet: {
    flexGrow: 1,
    gap: spacing.lg,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.sm,
  },
});
