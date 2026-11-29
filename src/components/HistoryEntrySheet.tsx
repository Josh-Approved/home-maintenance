/**
 * History-entry spoke: one occasion a task was done. The user can write down
 * what they did, found, or noticed that time, correct the date, or delete an
 * entry they didn't mean to make (an accidental tap on Done, a duplicate).
 * The same pane logs a past service that never got tapped in ("Add a past
 * entry"). The note sits first so the keyboard never covers it; the next-due
 * preview shows what a date change does to the schedule before it lands.
 * Entries are records, not task fields, so this spoke writes to the store
 * itself when confirmed rather than handing a draft back to the hub's Save.
 * Delete confirms through Alert.alert, identical on both platforms.
 */

import React, { useEffect, useState } from 'react';
import { View, Text, TextInput, Pressable, ScrollView, Alert, StyleSheet } from 'react-native';
import { Check } from 'lucide-react-native';
import { DAY, startOfDay, clampIntervalDays, type Completion } from '../data/task';
import { useTasksStore } from '../store/tasks';
import { DrilldownSheet } from './DrilldownSheet';
import { DayPicker, todayNoon } from './DayPicker';
import { t, formatDate } from '../i18n';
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
  taskId: string;
  /** The entry being edited, or null to log a new past entry. */
  entry: Completion | null;
  /** The hub's (possibly unsaved) interval, for the next-due preview. */
  intervalDays: number;
  /** This task's active entries, for the next-due preview. */
  history: Completion[];
  onClose: () => void;
};

export function HistoryEntrySheet({ visible, taskId, entry, intervalDays, history, onClose }: Props) {
  const { c } = useTheme();
  const s = makeStyles(c);
  const markDone = useTasksStore((st) => st.markDone);
  const updateEntry = useTasksStore((st) => st.updateEntry);
  const deleteEntry = useTasksStore((st) => st.deleteEntry);
  const [at, setAt] = useState<number>(todayNoon());
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!visible) return;
    setAt(entry?.at ?? todayNoon());
    setNote(entry?.note ?? '');
  }, [visible, entry]);

  const otherDates = history.filter((h) => h.id !== entry?.id).map((h) => h.at);
  const latest = Math.max(at, ...otherDates);
  const nextDue = startOfDay(latest) + clampIntervalDays(intervalDays) * DAY;

  const save = () => {
    if (entry) updateEntry(entry.id, { at, note });
    else markDone(taskId, at, note);
    onClose();
  };

  const confirmDelete = () => {
    if (!entry) return;
    Alert.alert(t('history.deleteConfirmTitle'), t('history.deleteConfirmBody'), [
      { text: t('edit.cancel'), style: 'cancel' },
      {
        text: t('edit.deleteConfirm'),
        style: 'destructive',
        onPress: () => {
          deleteEntry(entry.id);
          onClose();
        },
      },
    ]);
  };

  return (
    <DrilldownSheet
      visible={visible}
      title={entry ? t('history.titleEdit') : t('history.titleNew')}
      onClose={onClose}
      right={
        <Pressable
          onPress={save}
          accessibilityRole="button"
          accessibilityLabel={t('edit.save')}
          style={({ pressed }) => [s.saveBtn, pressed && s.pressed]}
        >
          <Check size={20} color={c.inkButtonText} strokeWidth={2.5} />
        </Pressable>
      }
    >
      <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        <View style={s.section}>
          <Text style={s.label}>{t('history.note')}</Text>
          <TextInput
            style={s.noteInput}
            value={note}
            onChangeText={setNote}
            placeholder={t('history.notePlaceholder')}
            placeholderTextColor={c.fgMuted}
            accessibilityLabel={t('history.note')}
            multiline
            textAlignVertical="top"
          />
        </View>

        <View style={s.section}>
          <Text style={s.label}>{t('history.doneOn')}</Text>
        </View>
        <DayPicker value={at} onChange={setAt} />
        <Text style={s.preview}>
          {t('lastDone.nextDue', {
            date: formatDate(nextDue, { year: 'numeric', month: 'short', day: 'numeric' }),
          })}
        </Text>

        {entry ? (
          <View style={s.section}>
            <Pressable
              onPress={confirmDelete}
              accessibilityRole="button"
              accessibilityLabel={t('history.delete')}
              style={({ pressed }) => [s.deleteBtn, pressed && s.pressed]}
            >
              <Text style={s.deleteText}>{t('history.delete')}</Text>
            </Pressable>
          </View>
        ) : null}
      </ScrollView>
    </DrilldownSheet>
  );
}

function makeStyles(c: Colors) {
  return StyleSheet.create({
    pressed: { opacity: 0.6 },
    saveBtn: {
      width: target.min,
      height: target.min,
      borderRadius: radius.md,
      backgroundColor: c.inkButton,
      alignItems: 'center',
      justifyContent: 'center',
    },
    body: { ...boundedContent, paddingBottom: space.s9 },
    section: { paddingHorizontal: space.s6, gap: space.s3 },
    label: {
      ...ty.xs,
      fontFamily: fontFamily.sansSemibold,
      color: c.fgMuted,
      textTransform: 'uppercase',
      letterSpacing: 0.5,
      paddingTop: space.s5,
    },
    noteInput: {
      minHeight: target.min * 2.4,
      paddingHorizontal: space.s4,
      paddingTop: space.s3,
      paddingBottom: space.s3,
      borderRadius: radius.md,
      backgroundColor: c.bgSubtle,
      ...ty.base,
      fontFamily: fontFamily.sans,
      color: c.fg,
    },
    preview: {
      ...ty.base,
      fontFamily: fontFamily.sans,
      color: c.fgMuted,
      textAlign: 'center',
      paddingTop: space.s4,
    },
    deleteBtn: {
      marginTop: space.s7,
      minHeight: target.min,
      justifyContent: 'center',
      alignItems: 'center',
      borderRadius: radius.md,
      borderWidth: hairline,
      borderColor: c.hairline,
    },
    deleteText: { ...ty.base, fontFamily: fontFamily.sans, color: c.danger },
  });
}
