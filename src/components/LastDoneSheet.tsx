/**
 * Last-done spoke: when was this task last serviced? Quick picks cover the
 * honest answers people actually have ("about a month ago"), the day stepper
 * fine-tunes, and the next-due preview shows the consequence before it lands
 * — setting a real last-service date is what keeps a new task from waiting a
 * full extra interval. Confirmed explicitly; "not done yet" returns at once.
 */

import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, StyleSheet } from 'react-native';
import { Check } from 'lucide-react-native';
import { DAY, startOfDay } from '../data/task';
import { DrilldownSheet, SheetOption } from './DrilldownSheet';
import { DayPicker, todayNoon } from './DayPicker';
import { t, formatDate } from '../i18n';
import {
  useTheme,
  fontFamily,
  space,
  target,
  type as ty,
  radius,
  boundedContent,
  type Colors,
} from '../theme';

type Props = {
  visible: boolean;
  /** Current last-done date, or null when the task has never been done. */
  value: number | null;
  intervalDays: number;
  /** Offer the "not done yet" answer (new tasks — an existing history entry
   *  is corrected, not erased, so editing hides it). */
  allowNotDoneYet: boolean;
  onClose: () => void;
  onPick: (at: number | null) => void;
};

export function LastDoneSheet({
  visible,
  value,
  intervalDays,
  allowNotDoneYet,
  onClose,
  onPick,
}: Props) {
  const { c } = useTheme();
  const s = makeStyles(c);
  const [working, setWorking] = useState<number>(todayNoon());

  useEffect(() => {
    if (visible) setWorking(value ?? todayNoon());
  }, [visible, value]);

  const nextDue = startOfDay(working) + intervalDays * DAY;

  const pick = (at: number | null) => {
    onPick(at);
    onClose();
  };

  return (
    <DrilldownSheet
      visible={visible}
      title={t('lastDone.title')}
      onClose={onClose}
      right={
        <Pressable
          onPress={() => pick(working)}
          accessibilityRole="button"
          accessibilityLabel={t('edit.save')}
          style={({ pressed }) => [s.saveBtn, pressed && s.pressed]}
        >
          <Check size={20} color={c.inkButtonText} strokeWidth={2.5} />
        </Pressable>
      }
    >
      <ScrollView contentContainerStyle={s.body}>
        {allowNotDoneYet ? (
          <SheetOption
            label={t('lastDone.notSure')}
            detail={t('lastDone.notSureHint')}
            selected={value == null}
            onPress={() => pick(null)}
          />
        ) : null}

        <DayPicker value={working} onChange={setWorking} />

        <Text style={s.preview}>
          {t('lastDone.nextDue', {
            date: formatDate(nextDue, { year: 'numeric', month: 'short', day: 'numeric' }),
          })}
        </Text>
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
    preview: {
      ...ty.base,
      fontFamily: fontFamily.sans,
      color: c.fgMuted,
      textAlign: 'center',
      paddingTop: space.s4,
    },
  });
}
