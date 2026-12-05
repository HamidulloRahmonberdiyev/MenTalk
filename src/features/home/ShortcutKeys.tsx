import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Pressable3D } from '@/components/ui/Pressable3D';
import { haptics } from '@/services/haptics';
import { spacing } from '@/theme';
import { usePalette, type Appearance } from '@/theme/appearance';

import { ShortcutArt } from './ShortcutArt';
import type { Shortcut } from './ShortcutGrid';

const COLUMNS = 3;
const GAP = spacing.md;
const KEY_HEIGHT = 100;
const RADIUS = 22;
/** The same raised lip as the big home cards, only shallower: a key on the page, not a banner. */
const DEPTH = 4;
const OBJECT = 62;

/**
 * Neutral keys in both looks, so the colour comes from the 3D objects alone (all drawn in one blue)
 * and the page keeps two colours: the ember of the streak card and the brand blue.
 */
const LOOK = {
  light: {
    face: ['#FFFFFF', '#F7FAFD'] as const,
    rim: '#E4E9F0',
    edge: '#D3DBE5',
    halo: 'rgba(42, 171, 238, 0.14)',
    haloShadow: '0 0 22px 12px rgba(42, 171, 238, 0.12)',
  },
  dark: {
    face: ['#363B46', '#2D323C'] as const,
    rim: 'rgba(255, 255, 255, 0.07)',
    edge: '#16181D',
    halo: 'rgba(111, 195, 245, 0.16)',
    haloShadow: '0 0 22px 12px rgba(111, 195, 245, 0.12)',
  },
} satisfies Record<Appearance, unknown>;

interface ShortcutKeysProps {
  items: Shortcut[];
  title?: string;
}

/**
 * The home shortcuts as a still 3×2 grid of raised keys: every one in sight at once, a 3D object
 * over its label, and a press that sinks the key like the big cards. Nothing moves on its own.
 */
export function ShortcutKeys({ items, title }: ShortcutKeysProps) {
  const palette = usePalette();
  const look = LOOK[palette.appearance];

  // Rows of three; a short last row is padded with blanks so its keys keep the same width.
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
      <View style={styles.grid}>
        {rows.map((row, rowIndex) => (
          <View key={rowIndex} style={styles.row}>
            {row.map((item, slot) =>
              item ? (
                <ShortcutKey key={item.key} item={item} look={look} ink={palette.text} />
              ) : (
                <View key={`blank-${slot}`} style={styles.cell} />
              ),
            )}
          </View>
        ))}
      </View>
    </View>
  );
}

function ShortcutKey({ item, look, ink }: { item: Shortcut; look: (typeof LOOK)[Appearance]; ink: string }) {
  const { label, image, art, onPress } = item;
  return (
    <Pressable3D
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => {
        haptics.light();
        onPress();
      }}
      edgeColor={look.edge}
      depth={DEPTH}
      radius={RADIUS}
      style={styles.cell}
    >
      <LinearGradient
        colors={look.face}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={[styles.face, { borderColor: look.rim }]}
      >
        <View pointerEvents="none" style={[styles.halo, { backgroundColor: look.halo, boxShadow: look.haloShadow }]} />
        <View pointerEvents="none" style={styles.object}>
          {image ? (
            <Image source={image} style={styles.image} contentFit="contain" transition={150} />
          ) : (
            // The random topic has no 3D object; its vector drawing takes the same spot.
            <ShortcutArt name={art} size={OBJECT - 10} />
          )}
        </View>
        <AppText
          color={ink}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
          style={styles.label}
        >
          {label}
        </AppText>
      </LinearGradient>
    </Pressable3D>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.md },
  title: { fontSize: 18, lineHeight: 23, fontWeight: '800', letterSpacing: -0.2 },
  grid: { gap: GAP },
  row: { flexDirection: 'row', gap: GAP },
  cell: { flex: 1 },
  face: {
    height: KEY_HEIGHT,
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingHorizontal: spacing.sm,
    paddingBottom: spacing.md - 1,
    borderRadius: RADIUS,
    borderWidth: 1,
    overflow: 'hidden',
  },
  // A soft blue glow under the object, so it floats on the key rather than sitting flat on it.
  halo: { position: 'absolute', top: 16, width: 46, height: 46, borderRadius: 23 },
  object: {
    position: 'absolute',
    top: 6,
    width: OBJECT,
    height: OBJECT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  image: { width: OBJECT, height: OBJECT },
  label: { fontSize: 13.5, lineHeight: 17, fontWeight: '800', letterSpacing: -0.1 },
});
