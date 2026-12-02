import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient as SvgGradient, Path, Stop } from 'react-native-svg';

import { AppText } from '@/components/ui/AppText';
import { Pressable3D } from '@/components/ui/Pressable3D';
import { useT } from '@/i18n';
import { haptics } from '@/services/haptics';
import { radii, spacing } from '@/theme';
import type { IconName } from '@/types';

import type { PathStage } from '../path/path';

/** Same shape as the talk and dictionary cards, so the three read as one set. */
const RADIUS = 34;
const DEPTH = 6;
/** Soft lavender, just deep enough behind the title for white text to read. */
const FACE = ['#C6BAFA', '#A999F4', '#8D79EC'] as const;
const EDGE = '#6F5DD6';
/** Dark ink for the arrow on its white button, as on the talk card. */
const INK = '#2B1E5C';
const DEEP = '#5B44D4';
const STAR = '#FDB80F';
/** One lavender wash for the ridges; each shape sets how strong it is. */
const HILL = '#786EF0';
/** Each stage gives up to three stars. */
const STARS_PER_STAGE = 3;
/**
 * A winding 3D road with a flag pin (1536×1024, landscape) on a transparent background, with its own
 * soft glow baked in.
 */
const ROAD_ART = require('@/assets/icons3d/road-card.png');
const ROAD_WIDTH = 210;
const ROAD_HEIGHT = Math.round((ROAD_WIDTH * 1024) / 1536);
/** The ridges' drawing box, pinned to the card's top-right corner. */
const RIDGES = { width: 220, height: 120 };

interface PathCardProps {
  stages: readonly PathStage[];
  /** The card itself: opens the whole path. */
  onOpenPath: () => void;
}

/**
 * The path on the home sheet. Laid out like the talk card (big title, arrow, stats panel, 3D art in
 * the corner) but dressed in soft lavender with a light sheen and misty ridges.
 */
export function PathCard({ stages, onOpenPath }: PathCardProps) {
  const t = useT();
  const passed = stages.filter((stage) => stage.status === 'passed').length;
  const stars = stages.reduce((sum, stage) => sum + stage.stars, 0);
  const stagesValue = `${passed}/${stages.length}`;
  const starsValue = `${stars}/${stages.length * STARS_PER_STAGE}`;

  return (
    <Pressable3D
      accessibilityRole="button"
      accessibilityLabel={`${t('path.title')}, ${t('home.path.stages')} ${stagesValue}, ${t('home.path.stars')} ${starsValue}`}
      onPress={() => {
        haptics.light();
        onOpenPath();
      }}
      edgeColor={EDGE}
      depth={DEPTH}
      radius={RADIUS}
      style={styles.shadow}
    >
      <LinearGradient colors={FACE} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.card}>
        {/* Light falling on the top-left corner, fading out toward the middle. */}
        <LinearGradient
          pointerEvents="none"
          colors={['rgba(255, 255, 255, 0.22)', 'rgba(255, 255, 255, 0)']}
          start={{ x: 0, y: 0 }}
          end={{ x: 0.5, y: 0.5 }}
          style={StyleSheet.absoluteFill}
        />
        <Ridges />

        <View pointerEvents="none" style={styles.road}>
          <Image source={ROAD_ART} style={styles.roadImage} contentFit="contain" />
        </View>

        <AppText color="#FFFFFF" numberOfLines={1} adjustsFontSizeToFit style={styles.title}>
          {t('path.title')}
        </AppText>

        <View style={styles.stats}>
          <Stat label={t('home.path.stages')} value={stagesValue} icon="flag" iconColor={DEEP} />
          <View style={styles.divider} />
          <Stat label={t('home.path.stars')} value={starsValue} icon="star" iconColor={STAR} />
        </View>

        <View style={styles.arrow}>
          <Ionicons name="arrow-up" size={26} color={INK} style={styles.arrowIcon} />
        </View>
      </LinearGradient>
    </Pressable3D>
  );
}

function Stat({ label, value, icon, iconColor }: { label: string; value: string; icon: IconName; iconColor: string }) {
  return (
    <View style={styles.stat}>
      <AppText color="#6B66A0" numberOfLines={1} style={styles.statLabel}>
        {label}
      </AppText>
      <View style={styles.statRow}>
        <Ionicons name={icon} size={17} color={iconColor} />
        <AppText color="#2B1E5C" style={styles.statValue}>
          {value}
        </AppText>
      </View>
    </View>
  );
}

/** Two misty ridges behind the title, each fading out below its crest. */
function Ridges() {
  return (
    <Svg
      pointerEvents="none"
      style={styles.ridges}
      width={RIDGES.width}
      height={RIDGES.height}
      viewBox={`0 0 ${RIDGES.width} ${RIDGES.height}`}
    >
      <Defs>
        <SvgGradient id="pathRidgeBack" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={HILL} stopOpacity={0.24} />
          <Stop offset="0.45" stopColor={HILL} stopOpacity={0} />
        </SvgGradient>
        <SvgGradient id="pathRidgeFront" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={HILL} stopOpacity={0.18} />
          <Stop offset="0.7" stopColor={HILL} stopOpacity={0} />
        </SvgGradient>
      </Defs>
      <Path d="M0 70 C60 54 120 38 162 26 Q178 19 194 25 Q208 30 220 35 V120 H0 Z" fill="url(#pathRidgeBack)" />
      <Path d="M0 82 C40 68 80 52 100 44 Q115 37 130 44 C160 56 190 70 220 84 V120 H0 Z" fill="url(#pathRidgeFront)" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  // A soft lavender shadow under the card plus a faint halo around it.
  shadow: { boxShadow: '0 10px 24px rgba(108, 88, 214, 0.28), 0 0 18px rgba(170, 155, 255, 0.3)' },
  card: {
    minHeight: 196,
    padding: spacing.xl,
    paddingTop: spacing.lg,
    justifyContent: 'space-between',
    borderRadius: RADIUS,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.55)',
    overflow: 'hidden',
  },
  ridges: { position: 'absolute', top: 0, right: 0 },
  // Landscape, so it lies almost flat in the bottom-right corner; the stats panel covers the road's near end.
  road: {
    position: 'absolute',
    right: -22,
    bottom: 14,
    width: ROAD_WIDTH,
    height: ROAD_HEIGHT,
    transform: [{ rotate: '-4deg' }],
  },
  roadImage: { width: '100%', height: '100%' },

  title: {
    marginRight: 64,
    fontSize: 46,
    lineHeight: 56,
    fontWeight: '900',
    letterSpacing: -1,
    // A soft violet shadow lifts the white title off the light part of the face.
    textShadowColor: 'rgba(70, 45, 170, 0.35)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 6,
  },

  stats: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.lg,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: '#FFFFFF',
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
    boxShadow: '0 6px 16px rgba(91, 68, 212, 0.16)',
  },
  stat: { gap: 2 },
  statLabel: { fontSize: 13, lineHeight: 17, fontWeight: '600' },
  statRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  statValue: { fontSize: 22, lineHeight: 26, fontWeight: '700' },
  divider: { width: 1, alignSelf: 'stretch', backgroundColor: 'rgba(91, 68, 212, 0.12)' },

  arrow: {
    position: 'absolute',
    top: spacing.lg,
    right: spacing.lg,
    width: 52,
    height: 52,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    boxShadow: '0 6px 14px rgba(70, 50, 170, 0.25)',
  },
  arrowIcon: { transform: [{ rotate: '45deg' }] },
});
