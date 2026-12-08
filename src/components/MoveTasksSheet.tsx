/**
 * "Move tasks to <category>": re-file several tasks at once instead of
 * opening each one. Lists every task that is NOT already in the target,
 * grouped under the category it sits in now; tick any number, then Move.
 * Only moving in happens here, so nothing can be dropped out of a category
 * by accident — a task leaves one category by being moved into another.
 *
 * A drill-down pane (DrilldownSheet) rendered at the Categories screen root.
 */

import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, SectionList, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Square, SquareCheck } from 'lucide-react-native';
import { useTasksStore } from '../store/tasks';
import { activeTasks } from '../data/task';
import type { CategoryId } from '../data/library';
import { intervalText } from '../lib/format';
import { useCategories } from './CategoryChip';
import { DrilldownSheet } from './DrilldownSheet';
import { t } from '../i18n';
import {
  useTheme,
  fontFamily,
  space,
  target,
  type as ty,
  hairline,
  radius,
  boundedContent,
  type Colors,
} from '../theme';

type Props = {
  visible: boolean;
  /** The category tasks move into. Kept by the caller while the pane slides out. */
  category: CategoryId | null;
  onClose: () => void;
};

export function MoveTasksSheet({ visible, category, onClose }: Props) {
  const { c } = useTheme();
  const s = makeStyles(c);
  const cats = useCategories();
  const tasks = useTasksStore((st) => st.tasks);
  const moveTasks = useTasksStore((st) => st.moveTasks);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  // A fresh pane starts with nothing ticked.
  useEffect(() => {
    if (visible) setSelected(new Set());
  }, [visible, category]);

  const dest = category ? cats.resolve(category) : null;
  const candidates = dest
    ? activeTasks(tasks).filter((task) => cats.resolve(task.category) !== dest)
    : [];
  const sections = cats.ordered
    .map((cat) => ({
      category: cat,
      title: cats.label(cat),
      data: candidates
        .filter((task) => cats.resolve(task.category) === cat)
        .sort((a, b) => a.name.localeCompare(b.name)),
    }))
    .filter((sec) => sec.data.length > 0);

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const onMove = () => {
    if (!dest || selected.size === 0) return;
    moveTasks([...selected], dest);
    onClose();
  };

  const moveLabel =
    selected.size === 1 ? t('categories.moveOne') : t('categories.move', { count: String(selected.size) });

  return (
    <DrilldownSheet
      visible={visible}
      title={dest ? t('categories.moveTitle', { name: cats.label(dest) }) : ''}
      onClose={onClose}
    >
      {sections.length === 0 ? (
        <Text style={s.empty}>{t('categories.moveNone')}</Text>
      ) : (
        <>
          <Text style={s.hint}>{t('categories.moveHint')}</Text>
          <SectionList
            sections={sections}
            keyExtractor={(item) => item.id}
            stickySectionHeadersEnabled={false}
            contentContainerStyle={s.listContent}
            renderSectionHeader={({ section }) => (
              <View style={s.sectionRow}>
                <View style={[s.dot, { backgroundColor: cats.hue(section.category) }]} />
                <Text style={s.sectionLabel}>{section.title}</Text>
              </View>
            )}
            renderItem={({ item }) => {
              const isSelected = selected.has(item.id);
              return (
                <Pressable
                  onPress={() => toggle(item.id)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: isSelected }}
                  accessibilityLabel={item.name}
                  style={({ pressed }) => [s.row, pressed && s.pressed]}
                >
                  {isSelected ? (
                    <SquareCheck size={22} color={c.fg} strokeWidth={1.5} />
                  ) : (
                    <Square size={22} color={c.fgMuted} strokeWidth={1.5} />
                  )}
                  <View style={s.rowText}>
                    <Text style={[s.rowName, isSelected && s.rowNameSelected]}>{item.name}</Text>
                    <Text style={s.rowMeta}>{intervalText(item.intervalDays)}</Text>
                  </View>
                </Pressable>
              );
            }}
          />
          {selected.size > 0 ? (
            <SafeAreaView edges={['bottom']} style={s.barHolder}>
              <Pressable
                onPress={onMove}
                testID="move-tasks"
                accessibilityRole="button"
                accessibilityLabel={moveLabel}
                style={({ pressed }) => [s.bar, pressed && s.pressed]}
              >
                <Text style={s.barText}>{moveLabel}</Text>
              </Pressable>
            </SafeAreaView>
          ) : null}
        </>
      )}
    </DrilldownSheet>
  );
}

function makeStyles(c: Colors) {
  return StyleSheet.create({
    pressed: { opacity: 0.6 },
    hint: {
      ...boundedContent,
      ...ty.sm,
      fontFamily: fontFamily.sans,
      color: c.fgMuted,
      paddingHorizontal: space.s6,
      paddingTop: space.s3,
    },
    empty: {
      ...boundedContent,
      ...ty.base,
      fontFamily: fontFamily.sans,
      color: c.fgMuted,
      padding: space.s6,
    },
    listContent: { ...boundedContent, paddingBottom: space.s9 },
    sectionRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.s2,
      paddingHorizontal: space.s6,
      paddingTop: space.s5,
      paddingBottom: space.s3,
    },
    dot: { width: 8, height: 8, borderRadius: 4 },
    sectionLabel: {
      ...ty.xs,
      fontFamily: fontFamily.sansSemibold,
      color: c.fgMuted,
      textTransform: 'uppercase',
      letterSpacing: 0.5,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.s4,
      minHeight: target.min + 6,
      paddingHorizontal: space.s6,
      borderBottomWidth: hairline,
      borderBottomColor: c.hairline,
    },
    rowText: { flex: 1, paddingVertical: space.s3, gap: 2 },
    rowName: { ...ty.base, fontFamily: fontFamily.sans, color: c.fg },
    rowNameSelected: { fontFamily: fontFamily.sansSemibold },
    rowMeta: { ...ty.sm, fontFamily: fontFamily.sans, color: c.fgMuted },
    barHolder: { ...boundedContent, padding: space.s5 },
    bar: {
      minHeight: target.min + 4,
      borderRadius: radius.md,
      backgroundColor: c.inkButton,
      alignItems: 'center',
      justifyContent: 'center',
    },
    barText: { ...ty.base, fontFamily: fontFamily.sansSemibold, color: c.inkButtonText },
  });
}
