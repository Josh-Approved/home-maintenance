/**
 * A task's history, newest first, as the task editor shows it. Each entry is
 * a row named by its date (and its note, when it has one) that opens the
 * history-entry spoke; the last row logs a past service by hand. The note
 * preview runs to three lines here; the whole note is always one tap away
 * in the entry pane, and its accessible name carries the full text.
 */

import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { CircleCheck, ChevronRight, Plus } from 'lucide-react-native';
import type { Completion } from '../data/task';
import { t, formatDate } from '../i18n';
import { useTheme, fontFamily, space, target, type as ty, hairline, type Colors } from '../theme';

type Props = {
  history: Completion[];
  /** An entry to edit, or null to log a new past entry. */
  onOpen: (entry: Completion | null) => void;
};

export function HistoryList({ history, onOpen }: Props) {
  const { c } = useTheme();
  const s = makeStyles(c);

  return (
    <View>
      {history.map((h) => {
        const date = formatDate(h.at, { year: 'numeric', month: 'short', day: 'numeric' });
        return (
          <Pressable
            key={h.id}
            onPress={() => onOpen(h)}
            accessibilityRole="button"
            accessibilityLabel={h.note ? `${date}, ${h.note}` : date}
            style={({ pressed }) => [s.row, pressed && s.pressed]}
          >
            <CircleCheck size={16} color={c.success} strokeWidth={1.5} />
            <View style={s.text}>
              <Text style={s.date}>{date}</Text>
              {h.note ? (
                <Text style={s.note} numberOfLines={3}>
                  {h.note}
                </Text>
              ) : null}
            </View>
            <ChevronRight size={18} color={c.fgMuted} strokeWidth={1.5} />
          </Pressable>
        );
      })}
      <Pressable
        onPress={() => onOpen(null)}
        accessibilityRole="button"
        accessibilityLabel={t('history.add')}
        style={({ pressed }) => [s.row, pressed && s.pressed]}
      >
        <Plus size={16} color={c.fg} strokeWidth={2} />
        <Text style={[s.text, s.add]}>{t('history.add')}</Text>
      </Pressable>
    </View>
  );
}

function makeStyles(c: Colors) {
  return StyleSheet.create({
    pressed: { opacity: 0.6 },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.s3,
      minHeight: target.min,
      paddingVertical: space.s2,
      borderBottomWidth: hairline,
      borderBottomColor: c.hairline,
    },
    text: { flex: 1, gap: 2 },
    date: { ...ty.sm, fontFamily: fontFamily.sans, color: c.fg },
    note: { ...ty.sm, fontFamily: fontFamily.sans, color: c.fgMuted },
    add: { ...ty.sm, fontFamily: fontFamily.sansSemibold, color: c.fg },
  });
}
