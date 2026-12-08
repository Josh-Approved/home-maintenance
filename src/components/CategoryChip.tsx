/**
 * Small category tag used on task rows: a colored dot from the design
 * system's categorical palette (never the accent, never approval green) plus
 * a muted label. A built-in category keeps its hue everywhere (keyed off its
 * position); a category the user made wears the palette token stored on it.
 * The label carries the meaning, so the hue never has to pass text-contrast
 * duty in either scheme.
 *
 * Also home to the one lookup every screen uses to name and colour a
 * category, so built-in and custom categories read the same way everywhere.
 */

import React, { useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import type { CategoryId } from '../data/library';
import {
  type CustomCategory,
  isBuiltInCategory,
  resolveCategoryId,
  categoryColorToken,
  orderedCategoryIds,
} from '../data/category';
import { useCategoriesStore } from '../store/categories';
import { t } from '../i18n';
import { useTheme, fontFamily, space, type as ty, categoryColor } from '../theme';

export function categoryHue(category: CategoryId, customs: readonly CustomCategory[] = []): string {
  return categoryColor(categoryColorToken(category, customs));
}

/** A built-in category's translated label, or the name the user typed. */
export function categoryLabel(category: CategoryId, customs: readonly CustomCategory[] = []): string {
  const id = resolveCategoryId(category, customs);
  if (isBuiltInCategory(id)) return t(`category.${id}`);
  return customs.find((c) => c.id === id)?.name ?? t('category.general');
}

export function useCategories() {
  const customs = useCategoriesStore((st) => st.categories);
  return useMemo(
    () => ({
      customs,
      /** Every category in display order: built-ins, the user's own, General. */
      ordered: orderedCategoryIds(customs),
      label: (id: CategoryId) => categoryLabel(id, customs),
      hue: (id: CategoryId) => categoryHue(id, customs),
      /** Where a task actually shows: its category, or General if that's gone. */
      resolve: (id: CategoryId) => resolveCategoryId(id, customs),
      isCustom: (id: CategoryId) => customs.some((c) => c.id === id),
    }),
    [customs]
  );
}

export function CategoryChip({ category }: { category: CategoryId }) {
  const { c } = useTheme();
  const cats = useCategories();
  return (
    <View style={styles.chip}>
      <View style={[styles.dot, { backgroundColor: cats.hue(category) }]} />
      <Text style={[styles.label, { color: c.fgMuted, fontFamily: fontFamily.sans }]}>
        {cats.label(category)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: { flexDirection: 'row', alignItems: 'center', gap: space.s2 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  label: { ...ty.xs },
});
