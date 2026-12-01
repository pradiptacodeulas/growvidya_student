import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "expo-router";
import { useTheme } from "../context/ThemeContext";
import { useApp } from "../context/AppContext";
import { useAuth } from "../context/AuthContext";
import { ScreenHeader } from "../components/common/ScreenHeader";
import {
  EmptyState,
  ErrorState,
  InlineErrorBanner,
  LoadingState,
} from "../components/common/StateView";
import { FilterRowConfig, SearchFilterBar } from "../components/common/SearchFilterBar";
import {
  HolidayCard,
  NormalizedHoliday,
  TimelineStatus,
} from "../components/holidays/HolidayCard";
import {
  CalendarCell,
  HolidayCalendarView,
} from "../components/holidays/HolidayCalendarView";
import { HolidayDetailModal } from "../components/holidays/HolidayDetailModal";
import { MonthYearPickerModal } from "../components/common/MonthYearPickerModal";
import {
  FULL_MONTHS,
  ParsedLocalDate,
  SHORT_MONTHS,
  formatDisplayDate,
  formatYmd,
  parseSafeLocalDate,
} from "../utils/dateUtils";
import { stripHtml } from "../utils/htmlUtils";

const MIN_HOLIDAY_YEAR = 2020;
const MAX_EXPANDED_MONTHS = 60;

type ViewMode = "calendar" | "list";
type StatusFilter = "all" | "upcoming" | "ongoing" | "completed";

const STATUS_FILTERS: { key: StatusFilter; label: string }[] = [
  { key: "all", label: "All Status" },
  { key: "upcoming", label: "Upcoming" },
  { key: "ongoing", label: "Ongoing" },
  { key: "completed", label: "Completed" },
];

/**
 * Expand all (year, monthIndex) pairs covered by [from, to], hard-capped to
 * prevent JS freezes on corrupted date ranges (e.g., year 9999).
 */
const expandHolidayMonths = (
  from: ParsedLocalDate,
  to: ParsedLocalDate
): { year: number; monthIndex: number }[] => {
  const result: { year: number; monthIndex: number }[] = [];
  let y = from.year;
  let m = from.monthIndex;
  const endY = to.year;
  const endM = to.monthIndex;

  while ((y < endY || (y === endY && m <= endM)) && result.length < MAX_EXPANDED_MONTHS) {
    result.push({ year: y, monthIndex: m });
    m += 1;
    if (m > 11) {
      m = 0;
      y += 1;
    }
  }
  return result;
};

export default function HolidaysScreen() {
  const { colors, isDark } = useTheme();
  const { apiHolidays, loadingHolidays, holidaysError, fetchHolidays } = useApp();
  const { token } = useAuth();

  const [viewMode, setViewMode] = useState<ViewMode>("calendar");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [yearFilter, setYearFilter] = useState<string>("all");
  const [monthFilter, setMonthFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedDateYmd, setSelectedDateYmd] = useState<string | null>(null);
  const [selectedHoliday, setSelectedHoliday] = useState<NormalizedHoliday | null>(null);
  const [todayYmd, setTodayYmd] = useState<string>(() => formatYmd(new Date()));
  const [refreshing, setRefreshing] = useState(false);

  const [calendarCursor, setCalendarCursor] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), monthIndex: now.getMonth() };
  });
  const [pickerVisible, setPickerVisible] = useState(false);
  const [pickerYear, setPickerYear] = useState(() => new Date().getFullYear());

  const isMountedRef = useRef(true);
  const loadingHolidaysRef = useRef(loadingHolidays);
  loadingHolidaysRef.current = loadingHolidays;

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (token && !loadingHolidaysRef.current) {
      fetchHolidays();
    }
  }, [token, fetchHolidays]);

  useFocusEffect(
    useCallback(() => {
      const freshYmd = formatYmd(new Date());
      setTodayYmd((prev) => (prev === freshYmd ? prev : freshYmd));
    }, [])
  );

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    setTodayYmd(formatYmd(new Date()));
    try {
      await fetchHolidays();
    } finally {
      if (isMountedRef.current) {
        setRefreshing(false);
      }
    }
  }, [fetchHolidays]);

  const handleRetry = useCallback(() => {
    setTodayYmd(formatYmd(new Date()));
    fetchHolidays();
  }, [fetchHolidays]);

  const normalizedHolidays = useMemo<NormalizedHoliday[]>(() => {
    const list = apiHolidays.map((h) => {
      const startParsed = parseSafeLocalDate(h.from_ymd || h.from_date);
      const endParsed = parseSafeLocalDate(h.to_ymd || h.to_date) || startParsed;

      const effectiveStart = startParsed;
      const effectiveEnd =
        startParsed && endParsed && endParsed.date < startParsed.date ? startParsed : endParsed;

      let durationDays = 0;
      if (effectiveStart && effectiveEnd) {
        const utc1 = Date.UTC(effectiveStart.year, effectiveStart.monthIndex, effectiveStart.day);
        const utc2 = Date.UTC(effectiveEnd.year, effectiveEnd.monthIndex, effectiveEnd.day);
        durationDays = Math.max(1, Math.round((utc2 - utc1) / 86400000) + 1);
      }

      let timelineStatus: TimelineStatus = "neutral";
      if (effectiveStart && effectiveEnd) {
        if (todayYmd >= effectiveStart.ymd && todayYmd <= effectiveEnd.ymd) {
          timelineStatus = "ongoing";
        } else if (effectiveStart.ymd > todayYmd) {
          timelineStatus = "upcoming";
        } else {
          timelineStatus = "completed";
        }
      }

      return {
        ...h,
        fromParsed: effectiveStart,
        toParsed: effectiveEnd,
        fromYmd: effectiveStart ? effectiveStart.ymd : "",
        toYmd: effectiveEnd ? effectiveEnd.ymd : "",
        fromDisplay: formatDisplayDate(effectiveStart, "—"),
        toDisplay: formatDisplayDate(effectiveEnd, "—"),
        durationDays,
        timelineStatus,
        cleanDetails: stripHtml(h.details),
      };
    });

    return list.sort((a, b) => a.fromYmd.localeCompare(b.fromYmd));
  }, [apiHolidays, todayYmd]);

  const availableYears = useMemo<number[]>(() => {
    const set = new Set<number>();
    normalizedHolidays.forEach((h) => {
      if (h.fromParsed) set.add(h.fromParsed.year);
      if (h.toParsed) set.add(h.toParsed.year);
    });
    return Array.from(set).sort((a, b) => b - a);
  }, [normalizedHolidays]);

  const yearFilteredHolidays = useMemo(() => {
    return normalizedHolidays.filter((h) => {
      if (yearFilter !== "all") {
        const targetYear = Number(yearFilter);
        const startYear = h.fromParsed?.year;
        const endYear = h.toParsed?.year;
        if (!startYear || !endYear || targetYear < startYear || targetYear > endYear) {
          return false;
        }
      }
      return true;
    });
  }, [normalizedHolidays, yearFilter]);

  const summaryStats = useMemo(() => {
    let totalDays = 0;
    let upcomingCount = 0;
    let ongoingCount = 0;
    let nextHoliday: NormalizedHoliday | null = null;

    yearFilteredHolidays.forEach((h) => {
      totalDays += h.durationDays;
      if (h.timelineStatus === "ongoing") {
        ongoingCount += 1;
        if (
          !nextHoliday ||
          nextHoliday.timelineStatus !== "ongoing" ||
          h.fromYmd < nextHoliday.fromYmd
        ) {
          nextHoliday = h;
        }
      } else if (h.timelineStatus === "upcoming") {
        upcomingCount += 1;
        if (
          !nextHoliday ||
          (nextHoliday.timelineStatus === "upcoming" && h.fromYmd < nextHoliday.fromYmd)
        ) {
          nextHoliday = h;
        }
      }
    });

    return {
      totalHolidays: yearFilteredHolidays.length,
      totalDays,
      upcomingCount,
      ongoingCount,
      nextHoliday: nextHoliday as NormalizedHoliday | null,
    };
  }, [yearFilteredHolidays]);

  const availableMonths = useMemo<number[]>(() => {
    const set = new Set<number>();
    const targetYear = yearFilter !== "all" ? Number(yearFilter) : null;
    yearFilteredHolidays.forEach((h) => {
      if (!h.fromParsed || !h.toParsed) return;
      const spanned = expandHolidayMonths(h.fromParsed, h.toParsed);
      for (const entry of spanned) {
        if (targetYear === null || entry.year === targetYear) {
          set.add(entry.monthIndex);
        }
      }
    });
    return Array.from(set).sort((a, b) => a - b);
  }, [yearFilteredHolidays, yearFilter]);

  const filteredHolidays = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return yearFilteredHolidays.filter((h) => {
      if (viewMode === "list") {
        if (monthFilter !== "all") {
          const targetMonth = Number(monthFilter);
          if (!h.fromParsed || !h.toParsed) return false;
          const targetYear = yearFilter !== "all" ? Number(yearFilter) : null;
          const spanned = expandHolidayMonths(h.fromParsed, h.toParsed);
          const matchesMonth = spanned.some(
            (entry) =>
              entry.monthIndex === targetMonth &&
              (targetYear === null || entry.year === targetYear)
          );
          if (!matchesMonth) return false;
        }
        if (statusFilter !== "all" && h.timelineStatus !== statusFilter) {
          return false;
        }
        if (q) {
          const titleMatch = (h.title || "").toLowerCase().includes(q);
          const detailsMatch = h.cleanDetails.toLowerCase().includes(q);
          const branchMatch = (h.branch_name || "").toLowerCase().includes(q);
          if (!titleMatch && !detailsMatch && !branchMatch) {
            return false;
          }
        }
      }
      return true;
    });
  }, [yearFilteredHolidays, yearFilter, monthFilter, viewMode, statusFilter, searchQuery]);

  const currentMonthHolidays = useMemo(() => {
    const monthStartYmd = formatYmd(new Date(calendarCursor.year, calendarCursor.monthIndex, 1));
    const monthEndYmd = formatYmd(new Date(calendarCursor.year, calendarCursor.monthIndex + 1, 0));
    return filteredHolidays.filter(
      (h) => h.fromYmd && h.toYmd && h.toYmd >= monthStartYmd && h.fromYmd <= monthEndYmd
    );
  }, [filteredHolidays, calendarCursor]);

  const dayHolidaysMap = useMemo(() => {
    const map = new Map<string, NormalizedHoliday[]>();
    const daysInMonth = new Date(calendarCursor.year, calendarCursor.monthIndex + 1, 0).getDate();
    for (let d = 1; d <= daysInMonth; d++) {
      const ymd = formatYmd(new Date(calendarCursor.year, calendarCursor.monthIndex, d));
      const matches = currentMonthHolidays.filter((h) => ymd >= h.fromYmd && ymd <= h.toYmd);
      if (matches.length > 0) {
        map.set(ymd, matches);
      }
    }
    return map;
  }, [currentMonthHolidays, calendarCursor]);

  const calendarWeeks = useMemo<CalendarCell[][]>(() => {
    const firstDayWeekday = new Date(calendarCursor.year, calendarCursor.monthIndex, 1).getDay();
    const daysInMonth = new Date(calendarCursor.year, calendarCursor.monthIndex + 1, 0).getDate();

    const cells: CalendarCell[] = [];
    for (let i = 0; i < firstDayWeekday; i++) {
      cells.push({ day: null, ymd: `pad-start-${i}` });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const ymd = formatYmd(new Date(calendarCursor.year, calendarCursor.monthIndex, d));
      cells.push({ day: d, ymd });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ day: null, ymd: `pad-end-${cells.length}` });
    }

    const weeks: CalendarCell[][] = [];
    for (let i = 0; i < cells.length; i += 7) {
      weeks.push(cells.slice(i, i + 7));
    }
    return weeks;
  }, [calendarCursor]);

  const displayedMonthHolidays = useMemo(() => {
    if (!selectedDateYmd) return currentMonthHolidays;
    return currentMonthHolidays.filter(
      (h) => selectedDateYmd >= h.fromYmd && selectedDateYmd <= h.toYmd
    );
  }, [currentMonthHolidays, selectedDateYmd]);

  const currentYear = Number(todayYmd.slice(0, 4)) || new Date().getFullYear();
  const maxHolidayYear = useMemo(
    () => Math.max(currentYear + 1, ...availableYears),
    [currentYear, availableYears]
  );

  const canPrevMonth = !(
    calendarCursor.year < MIN_HOLIDAY_YEAR ||
    (calendarCursor.year === MIN_HOLIDAY_YEAR && calendarCursor.monthIndex === 0)
  );
  const canNextMonth = !(
    calendarCursor.year > maxHolidayYear ||
    (calendarCursor.year === maxHolidayYear && calendarCursor.monthIndex === 11)
  );

  const handlePrevMonth = () => {
    if (!canPrevMonth) return;
    setSelectedDateYmd(null);
    const nextCursor =
      calendarCursor.monthIndex === 0
        ? { year: calendarCursor.year - 1, monthIndex: 11 }
        : { year: calendarCursor.year, monthIndex: calendarCursor.monthIndex - 1 };
    setCalendarCursor(nextCursor);
    if (yearFilter !== "all" && yearFilter !== String(nextCursor.year)) {
      setYearFilter("all");
    }
  };

  const handleNextMonth = () => {
    if (!canNextMonth) return;
    setSelectedDateYmd(null);
    const nextCursor =
      calendarCursor.monthIndex === 11
        ? { year: calendarCursor.year + 1, monthIndex: 0 }
        : { year: calendarCursor.year, monthIndex: calendarCursor.monthIndex + 1 };
    setCalendarCursor(nextCursor);
    if (yearFilter !== "all" && yearFilter !== String(nextCursor.year)) {
      setYearFilter("all");
    }
  };

  const handleGoToday = () => {
    const now = new Date();
    const yr = now.getFullYear();
    setTodayYmd(formatYmd(now));
    setSelectedDateYmd(null);
    setCalendarCursor({ year: yr, monthIndex: now.getMonth() });
    if (yearFilter !== "all" && yearFilter !== String(yr)) {
      setYearFilter("all");
    }
  };

  const handleOpenMonthYearPicker = () => {
    const clampedYear = Math.max(MIN_HOLIDAY_YEAR, Math.min(maxHolidayYear, calendarCursor.year));
    setPickerYear(clampedYear);
    setPickerVisible(true);
  };

  const handleSelectPickerMonth = (monthNum: number) => {
    const clampedYear = Math.max(MIN_HOLIDAY_YEAR, Math.min(maxHolidayYear, pickerYear));
    setSelectedDateYmd(null);
    setCalendarCursor({ year: clampedYear, monthIndex: monthNum - 1 });
    if (yearFilter !== "all" && yearFilter !== String(clampedYear)) {
      setYearFilter("all");
    }
    setPickerVisible(false);
  };

  const handleYearChange = (yr: string) => {
    setYearFilter(yr);
    setMonthFilter("all");
    setSelectedDateYmd(null);
    if (yr !== "all") {
      setCalendarCursor((prev) => ({ ...prev, year: Number(yr) }));
    }
  };

  const handleDayPress = (ymd: string) => {
    const matches = dayHolidaysMap.get(ymd) || [];
    if (matches.length === 0) {
      setSelectedDateYmd(null);
      return;
    }
    if (matches.length === 1) {
      setSelectedHoliday(matches[0]);
      return;
    }
    setSelectedDateYmd((prev) => (prev === ymd ? null : ymd));
  };

  const hasActiveFilters =
    yearFilter !== "all" ||
    (viewMode === "list" &&
      (monthFilter !== "all" || statusFilter !== "all" || searchQuery.trim().length > 0));

  const clearFilters = useCallback(() => {
    setStatusFilter("all");
    setYearFilter("all");
    setMonthFilter("all");
    setSearchQuery("");
    setSelectedDateYmd(null);
  }, []);

  const listFilterRows = useMemo<FilterRowConfig[]>(() => {
    const rows: FilterRowConfig[] = [];
    if (availableMonths.length > 0) {
      rows.push({
        key: "months",
        selectedKey: monthFilter,
        onSelect: setMonthFilter,
        variant: "solid",
        options: [
          { key: "all", label: "All Months" },
          ...availableMonths.map((mIdx) => ({
            key: String(mIdx),
            label: SHORT_MONTHS[mIdx],
          })),
        ],
      });
    }
    rows.push({
      key: "status",
      selectedKey: statusFilter,
      onSelect: (key) => setStatusFilter(key as StatusFilter),
      variant: "outline",
      options: STATUS_FILTERS,
      trailingAction: hasActiveFilters
        ? { label: "Reset", onPress: clearFilters, icon: "close" }
        : undefined,
    });
    return rows;
  }, [availableMonths, monthFilter, statusFilter, hasActiveFilters, clearFilters]);

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.background }]}
      edges={["left", "right"]}
    >
      <ScreenHeader
        title="Holidays"
        rightElement={
          <TouchableOpacity
            style={[
              styles.refreshIconBtn,
              { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
            ]}
            onPress={handleRetry}
            disabled={loadingHolidays || refreshing}
          >
            {loadingHolidays && !refreshing ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <Ionicons name="refresh-outline" size={18} color={colors.textPrimary} />
            )}
          </TouchableOpacity>
        }
      />

      {/* Segmented View Switcher: Calendar View | Table / List View */}
      <View style={styles.viewToggleSection}>
        <View
          style={[
            styles.viewToggleTrack,
            { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
          ]}
        >
          <TouchableOpacity
            style={[
              styles.viewToggleBtn,
              viewMode === "calendar" && [
                styles.viewToggleBtnActive,
                { backgroundColor: colors.cardBg },
              ],
            ]}
            onPress={() => setViewMode("calendar")}
            activeOpacity={0.8}
          >
            <Ionicons
              name="calendar-outline"
              size={16}
              color={viewMode === "calendar" ? colors.primary : colors.textSecondary}
            />
            <Text
              style={[
                styles.viewToggleText,
                { color: viewMode === "calendar" ? colors.primary : colors.textSecondary },
              ]}
            >
              Calendar View
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.viewToggleBtn,
              viewMode === "list" && [
                styles.viewToggleBtnActive,
                { backgroundColor: colors.cardBg },
              ],
            ]}
            onPress={() => setViewMode("list")}
            activeOpacity={0.8}
          >
            <Ionicons
              name="list-outline"
              size={16}
              color={viewMode === "list" ? colors.primary : colors.textSecondary}
            />
            <Text
              style={[
                styles.viewToggleText,
                { color: viewMode === "list" ? colors.primary : colors.textSecondary },
              ]}
            >
              Table / List View
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {holidaysError && apiHolidays.length > 0 && (
        <InlineErrorBanner message={holidaysError} onRetry={handleRetry} />
      )}

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            colors={[colors.primary]}
            tintColor={colors.primary}
          />
        }
      >
        {holidaysError && apiHolidays.length === 0 ? (
          <ErrorState
            title="Failed to Load Holidays"
            message={holidaysError}
            onRetry={handleRetry}
          />
        ) : (
          <>
            {/* Summary Metrics Grid */}
            {normalizedHolidays.length > 0 && (
              <View style={styles.statsGrid}>
                <View
                  style={[
                    styles.statCard,
                    { backgroundColor: colors.cardBg, borderColor: colors.border },
                  ]}
                >
                  <View style={[styles.statIconBox, { backgroundColor: colors.primaryLight }]}>
                    <Ionicons name="calendar-outline" size={18} color={colors.primary} />
                  </View>
                  <View style={styles.statTextWrap}>
                    <Text style={[styles.statLabel, { color: colors.textMuted }]}>
                      Total Holidays
                    </Text>
                    <Text style={[styles.statValue, { color: colors.textPrimary }]}>
                      {summaryStats.totalHolidays}
                    </Text>
                  </View>
                </View>

                <View
                  style={[
                    styles.statCard,
                    { backgroundColor: colors.cardBg, borderColor: colors.border },
                  ]}
                >
                  <View
                    style={[
                      styles.statIconBox,
                      { backgroundColor: isDark ? "#7F1D1D" : "#FEE2E2" },
                    ]}
                  >
                    <Ionicons name="sunny-outline" size={18} color="#EF4444" />
                  </View>
                  <View style={styles.statTextWrap}>
                    <Text style={[styles.statLabel, { color: colors.textMuted }]}>
                      Vacation Days
                    </Text>
                    <Text style={[styles.statValue, { color: colors.textPrimary }]}>
                      {summaryStats.totalDays}
                    </Text>
                  </View>
                </View>

                <View
                  style={[
                    styles.statCard,
                    { backgroundColor: colors.cardBg, borderColor: colors.border },
                  ]}
                >
                  <View
                    style={[
                      styles.statIconBox,
                      { backgroundColor: isDark ? "#0C4A6E" : "#E0F2FE" },
                    ]}
                  >
                    <Ionicons name="trending-up-outline" size={18} color="#0284C7" />
                  </View>
                  <View style={styles.statTextWrap}>
                    <Text style={[styles.statLabel, { color: colors.textMuted }]}>
                      Upcoming / Active
                    </Text>
                    <Text style={[styles.statValue, { color: colors.textPrimary }]}>
                      {summaryStats.upcomingCount + summaryStats.ongoingCount}
                    </Text>
                  </View>
                </View>

                <TouchableOpacity
                  style={[
                    styles.statCard,
                    { backgroundColor: colors.cardBg, borderColor: colors.border },
                  ]}
                  disabled={!summaryStats.nextHoliday}
                  onPress={() => {
                    if (summaryStats.nextHoliday) {
                      setSelectedHoliday(summaryStats.nextHoliday);
                    }
                  }}
                  activeOpacity={0.8}
                >
                  <View
                    style={[
                      styles.statIconBox,
                      { backgroundColor: isDark ? "#064E3B" : "#ECFDF5" },
                    ]}
                  >
                    <Ionicons name="sparkles-outline" size={18} color="#10B981" />
                  </View>
                  <View style={styles.statTextWrap}>
                    <Text style={[styles.statLabel, { color: colors.textMuted }]}>
                      {summaryStats.nextHoliday?.timelineStatus === "ongoing"
                        ? "Active Holiday"
                        : "Next Holiday"}
                    </Text>
                    <Text
                      style={[styles.statNextTitle, { color: colors.textPrimary }]}
                      numberOfLines={1}
                    >
                      {summaryStats.nextHoliday ? summaryStats.nextHoliday.title : "—"}
                    </Text>
                    {summaryStats.nextHoliday ? (
                      <Text style={[styles.statNextDate, { color: colors.textMuted }]}>
                        {summaryStats.nextHoliday.fromDisplay}
                      </Text>
                    ) : null}
                  </View>
                </TouchableOpacity>
              </View>
            )}

            {/* Dynamic Year Filter Chips */}
            {availableYears.length > 1 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.yearFilterRow}
              >
                <TouchableOpacity
                  style={[
                    styles.filterChip,
                    {
                      backgroundColor:
                        yearFilter === "all" ? colors.primary : colors.surfaceSubtle,
                      borderColor: yearFilter === "all" ? colors.primary : colors.border,
                    },
                  ]}
                  onPress={() => handleYearChange("all")}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      { color: yearFilter === "all" ? "#FFFFFF" : colors.textSecondary },
                    ]}
                  >
                    All Years
                  </Text>
                </TouchableOpacity>
                {availableYears.map((yr) => {
                  const active = yearFilter === String(yr);
                  return (
                    <TouchableOpacity
                      key={yr}
                      style={[
                        styles.filterChip,
                        {
                          backgroundColor: active ? colors.primary : colors.surfaceSubtle,
                          borderColor: active ? colors.primary : colors.border,
                        },
                      ]}
                      onPress={() => handleYearChange(String(yr))}
                    >
                      <Text
                        style={[
                          styles.filterChipText,
                          { color: active ? "#FFFFFF" : colors.textSecondary },
                        ]}
                      >
                        {yr}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            )}

            {/* MODE 1: CALENDAR VIEW */}
            {viewMode === "calendar" && (
              <>
                <HolidayCalendarView
                  year={calendarCursor.year}
                  monthIndex={calendarCursor.monthIndex}
                  calendarWeeks={calendarWeeks}
                  dayHolidaysMap={dayHolidaysMap}
                  todayYmd={todayYmd}
                  selectedDateYmd={selectedDateYmd}
                  loading={loadingHolidays && apiHolidays.length === 0}
                  canPrevMonth={canPrevMonth}
                  canNextMonth={canNextMonth}
                  onPrevMonth={handlePrevMonth}
                  onNextMonth={handleNextMonth}
                  onGoToday={handleGoToday}
                  onOpenMonthYearPicker={handleOpenMonthYearPicker}
                  onDayPress={handleDayPress}
                />

                {/* Monthly Holiday Breakdown Section */}
                <View style={styles.monthSectionHeader}>
                  <View style={styles.monthSectionTitleWrap}>
                    <Text style={[styles.monthSectionTitle, { color: colors.textPrimary }]}>
                      {FULL_MONTHS[calendarCursor.monthIndex]} {calendarCursor.year}
                    </Text>
                    <Text style={[styles.monthSectionSub, { color: colors.textSecondary }]}>
                      {selectedDateYmd
                        ? `Filtered to ${formatDisplayDate(selectedDateYmd, "—")}`
                        : "Holidays scheduled in this month"}
                    </Text>
                  </View>

                  {selectedDateYmd ? (
                    <TouchableOpacity
                      style={[styles.showAllMonthBtn, { borderColor: colors.primary }]}
                      onPress={() => setSelectedDateYmd(null)}
                    >
                      <Text style={[styles.showAllMonthText, { color: colors.primary }]}>
                        Show All ({currentMonthHolidays.length})
                      </Text>
                    </TouchableOpacity>
                  ) : (
                    <View style={[styles.countBadge, { backgroundColor: colors.primaryLight }]}>
                      <Text style={[styles.countBadgeText, { color: colors.primary }]}>
                        {currentMonthHolidays.length}
                      </Text>
                    </View>
                  )}
                </View>

                {displayedMonthHolidays.length === 0 ? (
                  <EmptyState
                    icon="calendar-clear-outline"
                    title="No Holidays This Month"
                    subtitle={`No holidays are scheduled in ${FULL_MONTHS[calendarCursor.monthIndex]} ${calendarCursor.year}.`}
                  />
                ) : (
                  displayedMonthHolidays.map((h, idx) => (
                    <HolidayCard
                      key={h.id ?? idx}
                      holiday={h}
                      onPress={setSelectedHoliday}
                    />
                  ))
                )}
              </>
            )}

            {/* MODE 2: TABLE / LIST VIEW */}
            {viewMode === "list" && (
              <>
                <SearchFilterBar
                  searchQuery={searchQuery}
                  onChangeSearch={setSearchQuery}
                  placeholder="Search holidays..."
                  horizontalPadding={0}
                  filterRows={listFilterRows}
                  containerStyle={styles.listSearchBar}
                />

                {loadingHolidays && apiHolidays.length === 0 ? (
                  <LoadingState message="Loading holidays..." />
                ) : filteredHolidays.length === 0 ? (
                  <EmptyState
                    icon="calendar-outline"
                    title="No Holidays Found"
                    subtitle="No holidays match the selected filters in the academic calendar."
                    actionLabel={hasActiveFilters ? "Reset Filters" : undefined}
                    onAction={hasActiveFilters ? clearFilters : undefined}
                  />
                ) : (
                  filteredHolidays.map((h, idx) => (
                    <HolidayCard
                      key={h.id ?? idx}
                      holiday={h}
                      onPress={setSelectedHoliday}
                    />
                  ))
                )}
              </>
            )}
          </>
        )}
      </ScrollView>

      <HolidayDetailModal
        holiday={selectedHoliday}
        onClose={() => setSelectedHoliday(null)}
      />

      <MonthYearPickerModal
        visible={pickerVisible}
        pickerYear={pickerYear}
        selectedYear={calendarCursor.year}
        selectedMonth={calendarCursor.monthIndex + 1}
        todayYear={currentYear}
        todayMonth={Number(todayYmd.slice(5, 7)) || new Date().getMonth() + 1}
        minYear={MIN_HOLIDAY_YEAR}
        maxYear={maxHolidayYear}
        highlightedYears={availableYears}
        onChangePickerYear={setPickerYear}
        onSelectMonth={handleSelectPickerMonth}
        onJumpToday={handleGoToday}
        onClose={() => setPickerVisible(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  refreshIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  viewToggleSection: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 6,
  },
  viewToggleTrack: {
    flexDirection: "row",
    borderRadius: 12,
    borderWidth: 1,
    padding: 3,
    gap: 4,
  },
  viewToggleBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 8,
    borderRadius: 9,
    gap: 6,
  },
  viewToggleBtnActive: {
    elevation: 2,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
  },
  viewToggleText: {
    fontSize: 13,
    fontWeight: "700",
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 32,
  },
  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 10,
    marginBottom: 14,
  },
  statCard: {
    width: "48.5%",
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    gap: 10,
  },
  statIconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  statTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  statLabel: {
    fontSize: 11,
    fontWeight: "600",
  },
  statValue: {
    fontSize: 17,
    fontWeight: "800",
    marginTop: 1,
  },
  statNextTitle: {
    fontSize: 12.5,
    fontWeight: "700",
    marginTop: 1,
  },
  statNextDate: {
    fontSize: 10.5,
    marginTop: 1,
  },
  yearFilterRow: {
    gap: 8,
    paddingBottom: 12,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: "600",
  },
  monthSectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  monthSectionTitleWrap: {
    flex: 1,
  },
  monthSectionTitle: {
    fontSize: 15.5,
    fontWeight: "800",
  },
  monthSectionSub: {
    fontSize: 12,
    marginTop: 1,
  },
  countBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 14,
  },
  countBadgeText: {
    fontSize: 12,
    fontWeight: "800",
  },
  showAllMonthBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1,
  },
  showAllMonthText: {
    fontSize: 11.5,
    fontWeight: "700",
  },
  listSearchBar: {
    marginTop: -10,
    marginBottom: 8,
  },
});
