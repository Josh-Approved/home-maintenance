/**
 * Categories — every category in one place, opened from the Tasks tab header.
 *
 * Tap any category (built-in or your own) to move tasks into it, several at a
 * time (MoveTasksSheet). Your own categories also carry an options button:
 * Rename, or Delete (its tasks move to General; nothing is lost). "New
 * category" makes one and goes straight to moving tasks into it, which is
 * the whole job when re-sorting a list that grew up in the wrong groups.
 *
 * The built-in nine can't be renamed or deleted: their names are translated
 * and the starter library files tasks under them.
 */

import React, { useState } from 'react';
import { View, Text, Pressable, ScrollView, Alert, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Plus, Ellipsis } from 'lucide-react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../App';
import { useTasksStore } from '../store/tasks';
import { useCategoriesStore } from '../store/categories';
import { activeTasks } from '../data/task';
import type { CategoryId } from '../data/library';
import { MAX_CATEGORY_NAME } from '../data/category';
import { useCategories } from '../components/CategoryChip';
import { MoveTasksSheet } from '../components/MoveTasksSheet';
import { ScreenHeader } from '../components/ScreenHeader';
import { useActionMenu, usePrompt, useConfirm } from '../components/Dialogs';
import { t } from '../i18n';
import {
  useTheme,
  fontFamily,
  space,
  target,
  type as ty,
  hairline,
  boundedContent,
  type Colors,
} from '../theme';

type Props = NativeStackScreenProps<RootStackParamList, 'Categories'>;

/** "No tasks" / "1 task" / "3 tasks". */
function countText(n: number): string {
  if (n === 0) return t('categories.countNone');
  if (n === 1) return t('categories.countOne');
  return t('categories.count', { count: String(n) });
}

export default function CategoriesScreen({ navigation }: Props) {
  const { c } = useTheme();
  const s = makeStyles(c);
  const cats = useCategories();
  const tasks = useTasksStore((st) => st.tasks);
  const addCategory = useCategoriesStore((st) => st.addCategory);
  const renameCategory = useCategoriesStore((st) => st.renameCategory);
  const deleteCategory = useCategoriesStore((st) => st.deleteCategory);
  const menu = useActionMenu();
  const prompt = usePrompt();
  const confirm = useConfirm();

  /** The category the move pane is for; kept while the pane slides out. */
  const [moveTarget, setMoveTarget] = useState<CategoryId | null>(null);
  const [paneOpen, setPaneOpen] = useState(false);
  const openMove = (id: CategoryId) => {
    setMoveTarget(id);
    setPaneOpen(true);
  };

  const active = activeTasks(tasks);
  const countFor = (id: CategoryId) => active.filter((task) => cats.resolve(task.category) === id).length;

  const onNew = () =>
    prompt.open({
      title: t('categories.new'),
      placeholder: t('categories.newPlaceholder'),
      confirmLabel: t('common.add'),
      autoCapitalize: 'words',
      onSubmit: (text) => {
        const id = addCategory(text.slice(0, MAX_CATEGORY_NAME));
        if (id) openMove(id);
      },
    });

  const onRename = (id: CategoryId) =>
    prompt.open({
      title: t('categories.renameTitle'),
      initialValue: cats.label(id),
      confirmLabel: t('common.save'),
      autoCapitalize: 'words',
      selectAll: true,
      onSubmit: (text) => {
        const name = text.slice(0, MAX_CATEGORY_NAME);
        if (renameCategory(id, name) === 'taken') {
          // After the prompt has finished closing: iOS drops an alert that
          // tries to present while a Modal is still animating away.
          setTimeout(
            () =>
              Alert.alert(t('categories.renameTitle'), t('categories.taken', { name: name.trim() }), [
                { text: t('common.gotIt') },
              ]),
            300
          );
        }
      },
    });

  const onDelete = (id: CategoryId) => {
    const n = countFor(id);
    confirm.open({
      title: t('categories.deleteTitle', { name: cats.label(id) }),
      message:
        n === 0
          ? t('categories.deleteBodyNone')
          : n === 1
            ? t('categories.deleteBodyOne')
            : t('categories.deleteBody', { count: String(n) }),
      confirmLabel: t('common.delete'),
      destructive: true,
      onConfirm: () => deleteCategory(id),
    });
  };

  const onOptions = (id: CategoryId) =>
    menu.open({
      title: cats.label(id),
      options: [
        { label: t('common.rename'), onPress: () => onRename(id) },
        { label: t('common.delete'), onPress: () => onDelete(id), destructive: true },
      ],
    });

  return (
    <SafeAreaView style={s.safe} edges={['top', 'left', 'right']}>
      <View
        style={s.hub}
        accessibilityElementsHidden={paneOpen}
        importantForAccessibility={paneOpen ? 'no-hide-descendants' : 'auto'}
      >
        <ScreenHeader title={t('categories.title')} onBack={() => navigation.goBack()} />
        <ScrollView contentContainerStyle={s.list}>
          <Text style={s.hint}>{t('categories.hint')}</Text>
          {cats.ordered.map((id) => {
            const label = cats.label(id);
            return (
              <View key={id} style={s.row}>
                <Pressable
                  onPress={() => openMove(id)}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  accessibilityHint={t('categories.rowHint')}
                  style={({ pressed }) => [s.rowMain, pressed && s.pressed]}
                >
                  <View style={[s.dot, { backgroundColor: cats.hue(id) }]} />
                  <View style={s.rowText}>
                    <Text style={s.rowName}>{label}</Text>
                    <Text style={s.rowMeta}>{countText(countFor(id))}</Text>
                  </View>
                </Pressable>
                {cats.isCustom(id) ? (
                  <Pressable
                    onPress={() => onOptions(id)}
                    accessibilityRole="button"
                    accessibilityLabel={t('categories.options', { name: label })}
                    style={({ pressed }) => [s.optionsBtn, pressed && s.pressed]}
                  >
                    <Ellipsis size={20} color={c.fgMuted} strokeWidth={1.5} />
                  </Pressable>
                ) : null}
              </View>
            );
          })}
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
      </View>

      <MoveTasksSheet visible={paneOpen} category={moveTarget} onClose={() => setPaneOpen(false)} />
      {menu.element}
      {prompt.element}
      {confirm.element}
    </SafeAreaView>
  );
}

function makeStyles(c: Colors) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: c.bg },
    hub: { flex: 1 },
    pressed: { opacity: 0.6 },
    list: { ...boundedContent, paddingBottom: space.s9 },
    hint: {
      ...ty.sm,
      fontFamily: fontFamily.sans,
      color: c.fgMuted,
      paddingHorizontal: space.s6,
      paddingTop: space.s3,
      paddingBottom: space.s4,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      borderBottomWidth: hairline,
      borderBottomColor: c.hairline,
    },
    rowMain: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.s4,
      minHeight: target.min + 6,
      paddingLeft: space.s6,
      paddingRight: space.s4,
    },
    dot: { width: 10, height: 10, borderRadius: 5 },
    rowText: { flex: 1, paddingVertical: space.s3, gap: 2 },
    rowName: { ...ty.base, fontFamily: fontFamily.sans, color: c.fg },
    rowMeta: { ...ty.sm, fontFamily: fontFamily.sans, color: c.fgMuted },
    optionsBtn: {
      minWidth: target.min,
      minHeight: target.min,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: space.s4,
    },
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
