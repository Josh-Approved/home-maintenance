/**
 * Category spoke: pick a category from a full list (their dots included)
 * instead of a chip cloud on the editor. Single select — choosing returns
 * immediately. The list is the nine built-ins plus the user's own; the last
 * row makes a new one, which is picked straight away (typing a name that
 * already exists just picks that category). Renaming, deleting and moving
 * many tasks at once live on the Categories screen (Tasks tab header).
 */

import React from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet } from 'react-native';
import { Plus } from 'lucide-react-native';
import type { CategoryId } from '../data/library';
import { MAX_CATEGORY_NAME } from '../data/category';
import { useCategoriesStore } from '../store/categories';
import { useCategories } from './CategoryChip';
import { DrilldownSheet, SheetOption } from './DrilldownSheet';
import { usePrompt } from './Dialogs';
import { t } from '../i18n';
import {
  useTheme,
  boundedContent,
  fontFamily,
  space,
  target,
  type as ty,
  hairline,
  type Colors,
} from '../theme';

type Props = {
  visible: boolean;
  value: CategoryId;
  onClose: () => void;
  onPick: (category: CategoryId) => void;
};

export function CategorySheet({ visible, value, onClose, onPick }: Props) {
  const { c } = useTheme();
  const s = makeStyles(c);
  const cats = useCategories();
  const addCategory = useCategoriesStore((st) => st.addCategory);
  const prompt = usePrompt();
  const current = cats.resolve(value);

  const onNew = () =>
    prompt.open({
      title: t('categories.new'),
      placeholder: t('categories.newPlaceholder'),
      confirmLabel: t('common.add'),
      autoCapitalize: 'words',
      onSubmit: (text) => {
        const id = addCategory(text.slice(0, MAX_CATEGORY_NAME));
        if (!id) return;
        onPick(id);
        onClose();
      },
    });

  return (
    <DrilldownSheet visible={visible} title={t('edit.category')} onClose={onClose}>
      <ScrollView contentContainerStyle={s.list}>
        {cats.ordered.map((cat) => (
          <SheetOption
            key={cat}
            label={cats.label(cat)}
            selected={current === cat}
            leading={<View style={[s.dot, { backgroundColor: cats.hue(cat) }]} />}
            onPress={() => {
              onPick(cat);
              onClose();
            }}
          />
        ))}
        <Pressable
          onPress={onNew}
          accessibilityRole="button"
          accessibilityLabel={t('categories.new')}
          style={({ pressed }) => [s.newRow, pressed && s.pressed]}
        >
          <Plus size={18} color={c.fg} strokeWidth={1.5} />
          <Text style={s.newText}>{t('categories.new')}</Text>
        </Pressable>
      </ScrollView>
      {prompt.element}
    </DrilldownSheet>
  );
}

function makeStyles(c: Colors) {
  return StyleSheet.create({
    list: { ...boundedContent, paddingBottom: space.s9 },
    dot: { width: 10, height: 10, borderRadius: 5 },
    pressed: { opacity: 0.6 },
    newRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.s4,
      minHeight: target.min + 6,
      paddingHorizontal: space.s6,
      borderBottomWidth: hairline,
      borderBottomColor: c.hairline,
    },
    newText: { ...ty.base, fontFamily: fontFamily.sansSemibold, color: c.fg },
  });
}
