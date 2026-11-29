/**
 * Day picker for "when was this done?": quick picks for the answers people
 * actually have ("about a month ago") plus a one-day stepper to fine-tune.
 * Never the future, never more than ten years back. Shared by the last-done
 * spoke and the history-entry editor so both pick a date the same way.
 */

import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Minus, Plus } from 'lucide-react-native';
import { DAY, startOfDay } from '../data/task';
import { t, formatDate } from '../i18n';
import { useTheme, fontFamily, space, target, type as ty, radius, type Colors } from '../theme';

export function todayNoon(): number {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  return d.getTime();
}

function monthsAgo(n: number): number {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setMonth(d.getMonth() - n);
  return d.getTime();
}

const QUICK_PICKS = [
  { key: 'lastDone.today', get: () => todayNoon() },
  { key: 'lastDone.yesterday', get: () => todayNoon() - DAY },
  { key: 'lastDone.weekAgo', get: () => todayNoon() - 7 * DAY },
  { key: 'lastDone.twoWeeksAgo', get: () => todayNoon() - 14 * DAY },
  { key: 'lastDone.monthAgo', get: () => monthsAgo(1) },
  { key: 'lastDone.twoMonthsAgo', get: () => monthsAgo(2) },
  { key: 'lastDone.threeMonthsAgo', get: () => monthsAgo(3) },
  { key: 'lastDone.sixMonthsAgo', get: () => monthsAgo(6) },
  { key: 'lastDone.yearAgo', get: () => monthsAgo(12) },
] as const;

/** Keep a picked moment between ten years ago and today. */
export function clampPastDay(ts: number): number {
  return Math.min(todayNoon(), Math.max(todayNoon() - 3650 * DAY, ts));
}

type Props = {
  value: number;
  onChange: (at: number) => void;
};

export function DayPicker({ value, onChange }: Props) {
  const { c } = useTheme();
  const s = makeStyles(c);

  return (
    <>
      <View style={s.chipWrap}>
        {QUICK_PICKS.map((q) => {
          const ts = q.get();
          const active = startOfDay(ts) === startOfDay(value);
          return (
            <Pressable
              key={q.key}
              onPress={() => onChange(ts)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={t(q.key)}
              style={({ pressed }) => [s.chip, active && s.chipSelected, pressed && s.pressed]}
            >
              <Text style={[s.chipText, active && s.chipTextSelected]}>{t(q.key)}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={s.dateRow}>
        <Pressable
          onPress={() => onChange(clampPastDay(value - DAY))}
          accessibilityRole="button"
          accessibilityLabel={t('lastDone.dayEarlier')}
          style={({ pressed }) => [s.stepBtn, pressed && s.pressed]}
        >
          <Minus size={20} color={c.fg} strokeWidth={2} />
        </Pressable>
        <Text style={s.dateText} accessibilityLiveRegion="polite">
          {formatDate(value, { year: 'numeric', month: 'short', day: 'numeric' })}
        </Text>
        <Pressable
          onPress={() => onChange(clampPastDay(value + DAY))}
          accessibilityRole="button"
          accessibilityLabel={t('lastDone.dayLater')}
          style={({ pressed }) => [s.stepBtn, pressed && s.pressed]}
        >
          <Plus size={20} color={c.fg} strokeWidth={2} />
        </Pressable>
      </View>
    </>
  );
}

function makeStyles(c: Colors) {
  return StyleSheet.create({
    pressed: { opacity: 0.6 },
    chipWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: space.s2,
      paddingHorizontal: space.s6,
      paddingTop: space.s5,
    },
    chip: {
      minHeight: target.min,
      justifyContent: 'center',
      paddingHorizontal: space.s4,
      borderRadius: radius.pill,
      backgroundColor: c.bgSubtle,
    },
    chipSelected: { backgroundColor: c.inkButton },
    chipText: { ...ty.sm, fontFamily: fontFamily.sans, color: c.fg },
    chipTextSelected: { color: c.inkButtonText, fontFamily: fontFamily.sansSemibold },
    dateRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: space.s5,
      paddingTop: space.s6,
    },
    stepBtn: {
      width: target.min,
      height: target.min,
      borderRadius: radius.md,
      backgroundColor: c.bgSubtle,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dateText: {
      ...ty.md,
      fontFamily: fontFamily.sansSemibold,
      color: c.fg,
      minWidth: 160,
      textAlign: 'center',
    },
  });
}
