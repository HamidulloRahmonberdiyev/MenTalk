import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Pressable3D } from '@/components/ui/Pressable3D';
import { haptics } from '@/services/haptics';
import { spacing } from '@/theme';
import { usePalette } from '@/theme/appearance';

import { ShortcutArt } from './ShortcutArt';
import type { Shortcut } from './ShortcutGrid';

const COLUMNS = 3;
/** The panel is one of the big home cards: same chunky radius and raised lip, in its own colour. */
const RADIUS = 30;
const DEPTH = 6;
/**
 * Violet to indigo: a new hue between the ember streak card and the blue talk card, close enough
 * to the blue 3D objects that they belong on it. The same in both looks, like the other big cards.
 */
const FACE = ['#937FFC', '#5B47E0'] as const;
const EDGE = '#3F2FB4';

/** White chips on the panel, like the white pills and arrow buttons on the other big cards. */
const CHIP_FACE = ['#FFFFFF', '#EEEDFF'] as const;
const CHIP_EDGE = 'rgba(30, 16, 110, 0.42)';
const CHIP_RADIUS = 20;
const CHIP_DEPTH = 4;
const CHIP_HEIGHT = 74;
const OBJECT = 58;
const LABEL_GAP = 6;
const LABEL_LINE = 17;
/** The touch area of a chip reaches this far down, over its label. */
const LABEL_SPACE = LABEL_GAP + LABEL_LINE;

interface ShortcutPanelProps {
  items: Shortcut[];
  title?: string;
}

/**
 * The home shortcuts gathered on one big violet card, so the page stays a column of big cards
 * instead of a big card, a scatter of small ones, and big cards again. Each shortcut is a white
 * chip with its 3D object that sinks when pressed, its label in white beneath it.
 */
export function ShortcutPanel({ items, title }: ShortcutPanelProps) {
  const palette = usePalette();

  // Rows of three; a short last row is padded with blanks so its chips keep the same width.
  const rows: (Shortcut | null)[][] = [];
  for (let start = 0; start < items.length; start += COLUMNS) {
    const row: (Shortcut | null)[] = items.slice(start, start + COLUMNS);
    while (row.length < COLUMNS) row.push(null);
    rows.push(row);
  }

  return (
    <View style={styles.section}>
      {title ? (
        <AppText color={palette.text} accessibilityRole="header" numberOfLines={1} style={styles.title}>
          {title}
        </AppText>
      ) : null}

      {/* A still card: only the chips on it are pressed, so its lip is drawn here, not by Pressable3D. */}
      <View style={styles.panel}>
        <LinearGradient colors={FACE} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.face}>
          <View pointerEvents="none" style={styles.orb} />
          {rows.map((row, rowIndex) => (
            <View key={rowIndex} style={styles.row}>
              {row.map((item, slot) =>
                item ? <ShortcutChip key={item.key} item={item} /> : <View key={`blank-${slot}`} style={styles.cell} />,
              )}
            </View>
          ))}
        </LinearGradient>
      </View>
    </View>
  );
}

function ShortcutChip({ item }: { item: Shortcut }) {
  const { label, image, art, onPress } = item;
  return (
    <View style={styles.cell}>
      {/* The label sits outside the chip so the chip's lip never shows behind it; the touch area
          reaches down over the label instead. */}
      <Pressable3D
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() => {
          haptics.light();
          onPress();
        }}
        hitSlop={{ bottom: LABEL_SPACE, left: spacing.xs, right: spacing.xs }}
        edgeColor={CHIP_EDGE}
        depth={CHIP_DEPTH}
        radius={CHIP_RADIUS}
      >
        <LinearGradient colors={CHIP_FACE} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={styles.chip}>
          <View pointerEvents="none" style={styles.halo} />
          {image ? (
            <Image source={image} style={styles.object} contentFit="contain" transition={150} />
          ) : (
            // The random topic has no 3D object; its vector drawing takes the same spot.
            <ShortcutArt name={art} size={OBJECT - 8} />
          )}
        </LinearGradient>
      </Pressable3D>
      <AppText
        color="#FFFFFF"
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
        importantForAccessibility="no"
        accessibilityElementsHidden
        style={styles.label}
      >
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.md },
  title: { fontSize: 18, lineHeight: 23, fontWeight: '800', letterSpacing: -0.2 },

  panel: { paddingBottom: DEPTH, borderRadius: RADIUS, backgroundColor: EDGE },
  face: {
    gap: spacing.md + 2,
    paddingTop: spacing.lg + 2,
    paddingBottom: spacing.lg - 2,
    paddingHorizontal: spacing.lg,
    borderRadius: RADIUS,
    overflow: 'hidden',
  },
  // A pale sun behind the top-right corner, as on the streak card.
  orb: {
    position: 'absolute',
    width: 200,
    height: 200,
    top: -100,
    right: -50,
    borderRadius: 100,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },

  row: { flexDirection: 'row', gap: spacing.md },
  cell: { flex: 1 },
  chip: {
    height: CHIP_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: CHIP_RADIUS,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.9)',
    overflow: 'hidden',
  },
  // A faint violet glow under the object, so it floats on the chip rather than lying flat on it.
  halo: {
    position: 'absolute',
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(110, 90, 240, 0.12)',
    boxShadow: '0 0 18px 10px rgba(110, 90, 240, 0.1)',
  },
  object: { width: OBJECT, height: OBJECT },
  label: {
    marginTop: LABEL_GAP,
    textAlign: 'center',
    fontSize: 13.5,
    lineHeight: LABEL_LINE,
    fontWeight: '800',
    letterSpacing: -0.1,
  },
});
