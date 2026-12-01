import React, { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../context/ThemeContext";
import { SHORT_MONTHS } from "../../utils/dateUtils";
import { AppBottomSheet } from "./AppBottomSheet";

export interface MonthYearPickerModalProps {
  visible: boolean;
  pickerYear: number;
  selectedYear: number;
  selectedMonth: number;
  todayYear: number;
  todayMonth: number;
  /** Optional minimum selectable year (inclusive). */
  minYear?: number;
  /** Optional maximum selectable year (inclusive). */
  maxYear?: number;
  /** Optional list of years that have data (shown with a subtle indicator dot in the Year Grid). */
  highlightedYears?: number[];
  onChangePickerYear: (updater: (prev: number) => number) => void;
  onSelectMonth: (monthNum: number) => void;
  onJumpToday: () => void;
  onClose: () => void;
}

const YEARS_PER_PAGE = 12;

const computePageStart = (
  anchorYear: number,
  minYear?: number,
  maxYear?: number
): number => {
  if (minYear !== undefined && maxYear !== undefined) {
    const span = maxYear - minYear + 1;
    if (span <= YEARS_PER_PAGE) return minYear;
    const maxStart = Math.max(minYear, maxYear - YEARS_PER_PAGE + 1);
    return Math.max(minYear, Math.min(maxStart, anchorYear - 6));
  }
  if (minYear !== undefined) {
    return Math.max(minYear, anchorYear - 6);
  }
  if (maxYear !== undefined) {
    return Math.min(maxYear - YEARS_PER_PAGE + 1, anchorYear - 6);
  }
  return anchorYear - 6;
};

export function MonthYearPickerModal({
  visible,
  pickerYear,
  selectedYear,
  selectedMonth,
  todayYear,
  todayMonth,
  minYear,
  maxYear,
  highlightedYears,
  onChangePickerYear,
  onSelectMonth,
  onJumpToday,
  onClose,
}: MonthYearPickerModalProps) {
  const { colors } = useTheme();
  const [showYearGrid, setShowYearGrid] = useState(false);

  const [yearPageStart, setYearPageStart] = useState(() =>
    computePageStart(pickerYear, minYear, maxYear)
  );

  useEffect(() => {
    if (!visible) {
      setShowYearGrid(false);
    } else {
      setYearPageStart(computePageStart(pickerYear, minYear, maxYear));
    }
  }, [visible, pickerYear, minYear, maxYear]);

  const highlightedYearsSet = useMemo(
    () => new Set(highlightedYears || []),
    [highlightedYears]
  );

  const visibleYears = useMemo(() => {
    const start = minYear !== undefined ? Math.max(minYear, yearPageStart) : yearPageStart;
    const rawEnd = start + YEARS_PER_PAGE - 1;
    const end = maxYear !== undefined ? Math.min(maxYear, rawEnd) : rawEnd;
    if (end < start) return [];
    return Array.from({ length: end - start + 1 }, (_, i) => start + i);
  }, [yearPageStart, minYear, maxYear]);

  const firstVisibleYear = visibleYears[0] ?? yearPageStart;
  const lastVisibleYear =
    visibleYears[visibleYears.length - 1] ?? yearPageStart + YEARS_PER_PAGE - 1;

  const canGoPrev = showYearGrid
    ? minYear === undefined || firstVisibleYear > minYear
    : minYear === undefined || pickerYear > minYear;

  const canGoNext = showYearGrid
    ? maxYear === undefined || lastVisibleYear < maxYear
    : maxYear === undefined || pickerYear < maxYear;

  const handleToggleYearGrid = () => {
    const next = !showYearGrid;
    setShowYearGrid(next);
    if (next) {
      setYearPageStart(computePageStart(pickerYear, minYear, maxYear));
    }
  };

  const handlePickYear = (yr: number) => {
    onChangePickerYear(() => yr);
    setShowYearGrid(false);
  };

  return (
    <AppBottomSheet
      visible={visible}
      onClose={onClose}
      scrollable={false}
      header={
        <View style={styles.header}>
          <Text style={[styles.title, { color: colors.textPrimary }]}>
            {showYearGrid ? "Select Year" : "Select Month & Year"}
          </Text>
          <TouchableOpacity onPress={onClose} hitSlop={8}>
            <Ionicons name="close-circle-outline" size={24} color={colors.textMuted} />
          </TouchableOpacity>
        </View>
      }
    >
      <View
        style={[
          styles.yearSwitcher,
          { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
        ]}
      >
        <TouchableOpacity
          style={[styles.yearArrowBtn, !canGoPrev && styles.disabledArrowBtn]}
          disabled={!canGoPrev}
          onPress={() => {
            if (!canGoPrev) return;
            if (showYearGrid) {
              setYearPageStart((s) =>
                minYear !== undefined ? Math.max(minYear, s - YEARS_PER_PAGE) : s - YEARS_PER_PAGE
              );
            } else {
              onChangePickerYear((y) =>
                minYear !== undefined ? Math.max(minYear, y - 1) : y - 1
              );
            }
          }}
        >
          <Ionicons name="chevron-back" size={20} color={colors.textPrimary} />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.yearCenterBtn}
          onPress={handleToggleYearGrid}
          activeOpacity={0.7}
        >
          <Text style={[styles.yearLabel, { color: colors.textPrimary }]}>
            {showYearGrid
              ? firstVisibleYear === lastVisibleYear
                ? String(firstVisibleYear)
                : `${firstVisibleYear} – ${lastVisibleYear}`
              : pickerYear}
          </Text>
          <Ionicons
            name={showYearGrid ? "chevron-up" : "chevron-down"}
            size={16}
            color={colors.primary}
          />
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.yearArrowBtn, !canGoNext && styles.disabledArrowBtn]}
          disabled={!canGoNext}
          onPress={() => {
            if (!canGoNext) return;
            if (showYearGrid) {
              setYearPageStart((s) => {
                const nextStart = s + YEARS_PER_PAGE;
                if (maxYear !== undefined) {
                  const maxStart =
                    minYear !== undefined
                      ? Math.max(minYear, maxYear - YEARS_PER_PAGE + 1)
                      : maxYear - YEARS_PER_PAGE + 1;
                  return Math.min(maxStart, nextStart);
                }
                return nextStart;
              });
            } else {
              onChangePickerYear((y) =>
                maxYear !== undefined ? Math.min(maxYear, y + 1) : y + 1
              );
            }
          }}
        >
          <Ionicons name="chevron-forward" size={20} color={colors.textPrimary} />
        </TouchableOpacity>
      </View>

      {showYearGrid ? (
        <View style={[styles.monthsGrid, styles.yearsGridLeftAligned]}>
          {visibleYears.map((yr) => {
            const isActive = yr === pickerYear;
            const isTodayYear = yr === todayYear;
            const hasHighlights = highlightedYearsSet.has(yr);
            return (
              <TouchableOpacity
                key={yr}
                style={[
                  styles.monthChip,
                  {
                    backgroundColor: isActive ? colors.primary : colors.surfaceSubtle,
                    borderColor: isActive || isTodayYear ? colors.primary : colors.border,
                  },
                ]}
                onPress={() => handlePickYear(yr)}
                activeOpacity={0.75}
              >
                <View style={styles.yearChipContent}>
                  <Text
                    style={[
                      styles.monthChipText,
                      { color: isActive ? "#FFFFFF" : colors.textPrimary },
                    ]}
                  >
                    {yr}
                  </Text>
                  {hasHighlights && (
                    <View
                      style={[
                        styles.yearDot,
                        { backgroundColor: isActive ? "#FFFFFF" : colors.primary },
                      ]}
                    />
                  )}
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      ) : (
        <View style={styles.monthsGrid}>
          {SHORT_MONTHS.map((mLabel, idx) => {
            const mNum = idx + 1;
            const isActive = pickerYear === selectedYear && mNum === selectedMonth;
            const isTodayMonth = pickerYear === todayYear && mNum === todayMonth;
            return (
              <TouchableOpacity
                key={mLabel}
                style={[
                  styles.monthChip,
                  {
                    backgroundColor: isActive ? colors.primary : colors.surfaceSubtle,
                    borderColor: isActive || isTodayMonth ? colors.primary : colors.border,
                  },
                ]}
                onPress={() => onSelectMonth(mNum)}
                activeOpacity={0.75}
              >
                <Text
                  style={[
                    styles.monthChipText,
                    { color: isActive ? "#FFFFFF" : colors.textPrimary },
                  ]}
                >
                  {mLabel}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      <View style={styles.footer}>
        <TouchableOpacity
          style={[
            styles.todayBtn,
            { backgroundColor: colors.primaryLight, borderColor: colors.primary },
          ]}
          onPress={() => {
            onClose();
            onJumpToday();
          }}
        >
          <Text style={[styles.todayBtnText, { color: colors.primary }]}>Jump to Today</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.cancelBtn, { backgroundColor: colors.surfaceSubtle }]}
          onPress={onClose}
        >
          <Text style={[styles.cancelBtnText, { color: colors.textPrimary }]}>Cancel</Text>
        </TouchableOpacity>
      </View>
    </AppBottomSheet>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  title: { fontSize: 16.5, fontWeight: "700" },
  yearSwitcher: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginBottom: 14,
  },
  yearArrowBtn: { padding: 6 },
  disabledArrowBtn: { opacity: 0.3 },
  yearCenterBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  yearLabel: { fontSize: 16, fontWeight: "800" },
  monthsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 10,
    marginBottom: 16,
  },
  yearsGridLeftAligned: {
    justifyContent: "flex-start",
    columnGap: "3%",
  },
  monthChip: {
    width: "31%",
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  yearChipContent: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  yearDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  monthChipText: { fontSize: 13.5, fontWeight: "700" },
  footer: { flexDirection: "row", gap: 10 },
  todayBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
  },
  todayBtnText: { fontSize: 13, fontWeight: "700" },
  cancelBtn: {
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: "center",
  },
  cancelBtnText: { fontSize: 13, fontWeight: "700" },
});

export default MonthYearPickerModal;
