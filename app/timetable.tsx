import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../context/ThemeContext";
import { useFetchResource } from "../hooks/useFetchResource";
import { dashboardService } from "../services/dashboardService";
import { ScreenHeader } from "../components/common/ScreenHeader";
import { AppBottomSheet } from "../components/common/AppBottomSheet";
import {
  EmptyState,
  ErrorState,
  InlineErrorBanner,
  LoadingState,
} from "../components/common/StateView";
import { FULL_WEEKDAYS, formatTimeRange } from "../utils/dateUtils";

interface RoutinePeriod {
  id?: number | string;
  day?: number | string;
  day_id?: number | string;
  day_name?: string;
  class_name?: string;
  section_name?: string;
  period?: string;
  period_name?: string;
  start_time?: string;
  end_time?: string;
  subject_name?: string;
  teacher_name?: string;
  room?: string;
  room_no?: string;
  room_number?: string;
}

interface DayItem {
  id: number | string;
  day_name: string;
  status?: number | string;
}

interface TimetablePayload {
  routines: RoutinePeriod[];
  days: DayItem[];
}

interface SelectedRoutineDetails {
  dayName: string;
  isToday: boolean;
  periodLabel: string;
  timeLabel: string;
  subjectName: string;
  teacherName: string;
  classSection: string;
  roomVal: string;
}

const MONDAY_FIRST_WEEKDAYS: string[] = [...FULL_WEEKDAYS.slice(1), FULL_WEEKDAYS[0]];

const parseOptionalNumericId = (val: unknown): number | null => {
  if (val === undefined || val === null) return null;
  const trimmed = String(val).trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : null;
};

const isActiveDayStatus = (status: unknown): boolean => {
  if (status === undefined || status === null) return true;
  const str = String(status).trim().toLowerCase();
  if (!str) return true;
  return Number(str) === 1 || str === "active";
};

const deriveDaysFromRoutines = (routineList: RoutinePeriod[]): DayItem[] => {
  const derivedDays: DayItem[] = [];
  const seenNames = new Set<string>();
  const seenIds = new Set<number>();

  // 1. Match routines with explicit day_name in Monday..Sunday order
  MONDAY_FIRST_WEEKDAYS.forEach((dName, idx) => {
    const hasDay = routineList.some(
      (r) => String(r.day_name || "").trim().toLowerCase() === dName.toLowerCase()
    );
    if (hasDay) {
      derivedDays.push({ id: idx + 1, day_name: dName });
      seenNames.add(dName.toLowerCase());
      seenIds.add(idx + 1);
    }
  });

  // 2. Fallback: derive from numeric day/day_id when day_name is absent
  const numericDaySet = new Set<number>();
  routineList.forEach((r) => {
    if (String(r.day_name || "").trim()) return;
    const numId = parseOptionalNumericId(r.day) ?? parseOptionalNumericId(r.day_id);
    if (numId !== null) {
      numericDaySet.add(numId);
    }
  });

  if (numericDaySet.size > 0) {
    const usesZeroBased = numericDaySet.has(0);
    const sortedIds = Array.from(numericDaySet).sort((a, b) => a - b);
    sortedIds.forEach((numId) => {
      let label = `Day ${numId}`;
      if (usesZeroBased && numId >= 0 && numId < FULL_WEEKDAYS.length) {
        label = FULL_WEEKDAYS[numId];
      } else if (!usesZeroBased && numId >= 1 && numId <= MONDAY_FIRST_WEEKDAYS.length) {
        label = MONDAY_FIRST_WEEKDAYS[numId - 1];
      }
      if (!seenNames.has(label.toLowerCase()) && !seenIds.has(numId)) {
        derivedDays.push({ id: numId, day_name: label });
        seenNames.add(label.toLowerCase());
        seenIds.add(numId);
      }
    });
  }

  return derivedDays;
};

export default function TimetableScreen() {
  const { colors, isDark } = useTheme();
  const [selectedDay, setSelectedDay] = useState<string>("ALL");
  const [selectedPeriod, setSelectedPeriod] = useState<SelectedRoutineDetails | null>(null);
  const [lastSelectedPeriod, setLastSelectedPeriod] = useState<SelectedRoutineDetails | null>(
    null
  );

  useEffect(() => {
    if (selectedPeriod) {
      setLastSelectedPeriod(selectedPeriod);
    }
  }, [selectedPeriod]);

  const activePeriod = selectedPeriod ?? lastSelectedPeriod;
  const todayNameLower = FULL_WEEKDAYS[new Date().getDay()].toLowerCase();

  const fetchTimetable = useCallback(async (signal: AbortSignal): Promise<TimetablePayload> => {
    const payload = await dashboardService.getTimetable(signal);
    const routineList: RoutinePeriod[] = Array.isArray(payload)
      ? payload
      : Array.isArray(payload?.routines)
      ? payload.routines
      : [];
    const dayList: DayItem[] = Array.isArray(payload?.days)
      ? payload.days.filter((d: DayItem) => d && isActiveDayStatus(d.status))
      : [];

    return {
      routines: routineList,
      days: dayList.length > 0 ? dayList : deriveDaysFromRoutines(routineList),
    };
  }, []);

  const { data, loading, refreshing, error, refresh, retry } =
    useFetchResource<TimetablePayload>(fetchTimetable, {
      initialData: { routines: [], days: [] },
      fallbackError: "Failed to load routine.",
    });

  const routines = data.routines;
  const days = data.days;

  // Reset selectedDay if it disappears after a refresh
  useEffect(() => {
    if (selectedDay !== "ALL" && !days.some((d) => String(d.id) === String(selectedDay))) {
      setSelectedDay("ALL");
    }
  }, [days, selectedDay]);

  // Pre-group routines by day ONCE in useMemo
  const periodsByDayId = useMemo(() => {
    const grouped = new Map<string, RoutinePeriod[]>();
    days.forEach((dayObj) => {
      const targetId = parseOptionalNumericId(dayObj.id);
      const targetName = String(dayObj.day_name || "").trim().toLowerCase();
      const matched = routines.filter((r) => {
        if (!r || typeof r !== "object") return false;
        const rName = String(r.day_name || "").trim().toLowerCase();
        if (targetName && rName) {
          return rName === targetName;
        }
        if (targetId !== null) {
          const rDay = parseOptionalNumericId(r.day);
          if (rDay !== null && rDay === targetId) return true;
          const rDayId = parseOptionalNumericId(r.day_id);
          if (rDayId !== null && rDayId === targetId) return true;
        }
        return false;
      });
      grouped.set(String(dayObj.id), matched);
    });
    return grouped;
  }, [days, routines]);

  const displayDays = useMemo(() => {
    if (selectedDay === "ALL") return days;
    return days.filter((d) => String(d.id) === String(selectedDay));
  }, [days, selectedDay]);

  const subjectCircleBg = isDark ? "rgba(16, 185, 129, 0.16)" : "#e8f5e9";
  const subjectIconColor = isDark ? "#34D399" : "#2E7D32";
  const emptyCardBorder = isDark ? "rgba(248, 113, 113, 0.38)" : "rgba(220, 53, 69, 0.25)";
  const emptyCardAccent = isDark ? "#F87171" : "#dc3545";

  const hasExistingSchedule = days.length > 0 || routines.length > 0;

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.background }]}
      edges={["left", "right"]}
    >
      <ScreenHeader
        title="Class Routine"
        loading={loading && !refreshing}
        rightElement={
          routines.length > 0 && !loading ? (
            <View style={[styles.weeklyBadge, { backgroundColor: colors.primaryLight }]}>
              <Text style={[styles.weeklyBadgeText, { color: colors.primary }]}>
                {routines.length} {routines.length === 1 ? "Class" : "Classes"}
              </Text>
            </View>
          ) : undefined
        }
      />

      {Boolean(error) && hasExistingSchedule && (
        <InlineErrorBanner message={error} onRetry={retry} />
      )}

      {loading && !refreshing && !hasExistingSchedule ? (
        <LoadingState message="Loading routine..." />
      ) : error && !hasExistingSchedule ? (
        <View style={styles.stateWrapper}>
          <ErrorState title="Failed to Load Routine" message={error} onRetry={retry} />
        </View>
      ) : (
        <>
          {/* Horizontal Day Filter Tabs */}
          {days.length > 0 && (
            <View
              style={[
                styles.filterBarWrapper,
                { backgroundColor: colors.headerBg, borderBottomColor: colors.border },
              ]}
            >
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filterTabsScroll}
              >
                <TouchableOpacity
                  style={[
                    styles.dayTab,
                    {
                      backgroundColor:
                        selectedDay === "ALL" ? colors.primary : colors.surfaceSubtle,
                      borderColor: selectedDay === "ALL" ? colors.primary : colors.border,
                    },
                  ]}
                  onPress={() => setSelectedDay("ALL")}
                  activeOpacity={0.75}
                >
                  <Text
                    style={[
                      styles.dayTabText,
                      { color: selectedDay === "ALL" ? "#FFFFFF" : colors.textPrimary },
                    ]}
                  >
                    All Days ({routines.length})
                  </Text>
                </TouchableOpacity>

                {days.map((day) => {
                  const count = periodsByDayId.get(String(day.id))?.length ?? 0;
                  const isActive = String(selectedDay) === String(day.id);
                  const isToday =
                    String(day.day_name || "").trim().toLowerCase() === todayNameLower;

                  return (
                    <TouchableOpacity
                      key={`tab-${day.id}`}
                      style={[
                        styles.dayTab,
                        {
                          backgroundColor: isActive
                            ? colors.primary
                            : isToday
                            ? colors.primaryLight
                            : colors.surfaceSubtle,
                          borderColor: isActive || isToday ? colors.primary : colors.border,
                        },
                      ]}
                      onPress={() => setSelectedDay(String(day.id))}
                      activeOpacity={0.75}
                    >
                      {isToday && (
                        <View
                          style={[
                            styles.todayDot,
                            { backgroundColor: isActive ? "#FFFFFF" : colors.primary },
                          ]}
                        />
                      )}
                      <Text
                        style={[
                          styles.dayTabText,
                          {
                            color: isActive
                              ? "#FFFFFF"
                              : isToday
                              ? colors.primary
                              : colors.textPrimary,
                          },
                        ]}
                      >
                        {day.day_name} ({count})
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          )}

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[
              styles.scrollContent,
              !hasExistingSchedule && styles.emptyScrollContent,
              { backgroundColor: colors.background },
            ]}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={refresh}
                colors={[colors.primary]}
                tintColor={colors.primary}
              />
            }
          >
            {displayDays.length > 0 ? (
              displayDays.map((dayData) => {
                const periods = periodsByDayId.get(String(dayData.id)) || [];
                const isToday =
                  String(dayData.day_name || "").trim().toLowerCase() === todayNameLower;

                return (
                  <View key={dayData.id} style={styles.daySection}>
                    <View style={styles.dayHeader}>
                      <View style={styles.dayTitleGroup}>
                        <View style={[styles.dayBadge, { backgroundColor: colors.primary }]}>
                          <Text style={styles.dayHeaderText}>{dayData.day_name}</Text>
                        </View>
                        {isToday && (
                          <View
                            style={[
                              styles.todayPill,
                              {
                                backgroundColor: isDark
                                  ? "rgba(16, 185, 129, 0.18)"
                                  : "#ECFDF5",
                              },
                            ]}
                          >
                            <Text style={styles.todayPillText}>Today</Text>
                          </View>
                        )}
                      </View>
                      <Text style={[styles.classCount, { color: colors.textMuted }]}>
                        {periods.length} {periods.length === 1 ? "Class" : "Classes"}
                      </Text>
                    </View>

                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.horizontalList}
                    >
                      {periods.length > 0 ? (
                        periods.map((cls, idx) => {
                          const periodLabel = cls.period_name || cls.period || `P${idx + 1}`;
                          const timeLabel = formatTimeRange(cls.start_time, cls.end_time);
                          const teacherName = (cls.teacher_name || "").trim();
                          const classSection = [cls.class_name, cls.section_name]
                            .filter(Boolean)
                            .join(", ");
                          const roomVal = String(
                            cls.room_no || cls.room_number || cls.room || ""
                          ).trim();

                          return (
                            <TouchableOpacity
                              key={`${dayData.id}-${cls.id ?? idx}`}
                              style={[
                                styles.card,
                                { backgroundColor: colors.cardBg, borderColor: colors.border },
                              ]}
                              activeOpacity={0.8}
                              onPress={() =>
                                setSelectedPeriod({
                                  dayName: dayData.day_name,
                                  isToday,
                                  periodLabel,
                                  timeLabel,
                                  subjectName: (cls.subject_name || "").trim(),
                                  teacherName,
                                  classSection,
                                  roomVal,
                                })
                              }
                            >
                              <View
                                style={[styles.accentBar, { backgroundColor: colors.primary }]}
                              />
                              <View style={styles.cardContent}>
                                <View
                                  style={[styles.cardHeader, { borderBottomColor: colors.border }]}
                                >
                                  <View
                                    style={[
                                      styles.periodBadge,
                                      { backgroundColor: colors.primaryLight },
                                    ]}
                                  >
                                    <Text
                                      style={[styles.periodText, { color: colors.primary }]}
                                    >
                                      {periodLabel}
                                    </Text>
                                  </View>
                                  <View style={styles.timeContainer}>
                                    <Ionicons
                                      name="time-outline"
                                      size={14}
                                      color={colors.textMuted}
                                    />
                                    <Text style={[styles.timeText, { color: colors.textMuted }]}>
                                      {timeLabel || "Scheduled"}
                                    </Text>
                                  </View>
                                </View>

                                <View style={styles.cardBody}>
                                  <View style={styles.infoRow}>
                                    <View
                                      style={[
                                        styles.iconCircle,
                                        { backgroundColor: colors.primaryLight },
                                      ]}
                                    >
                                      <Ionicons
                                        name={teacherName ? "person" : "school"}
                                        size={16}
                                        color={colors.primary}
                                      />
                                    </View>
                                    <View style={styles.textStack}>
                                      <Text style={[styles.label, { color: colors.textMuted }]}>
                                        {teacherName ? "Teacher" : classSection ? "Class" : "Teacher"}
                                      </Text>
                                      <Text
                                        style={[
                                          styles.infoValue,
                                          {
                                            color:
                                              teacherName || classSection
                                                ? colors.textPrimary
                                                : colors.textMuted,
                                          },
                                        ]}
                                        numberOfLines={1}
                                      >
                                        {teacherName || classSection || "Not assigned"}
                                      </Text>
                                    </View>
                                  </View>

                                  <View style={styles.infoRow}>
                                    <View
                                      style={[
                                        styles.iconCircle,
                                        { backgroundColor: subjectCircleBg },
                                      ]}
                                    >
                                      <Ionicons name="book" size={16} color={subjectIconColor} />
                                    </View>
                                    <View style={styles.textStack}>
                                      <Text style={[styles.label, { color: colors.textMuted }]}>
                                        Subject
                                      </Text>
                                      <Text
                                        style={[
                                          styles.infoValue,
                                          { color: colors.textPrimary },
                                        ]}
                                        numberOfLines={1}
                                      >
                                        {cls.subject_name || "—"}
                                      </Text>
                                    </View>
                                  </View>
                                </View>

                                {roomVal ? (
                                  <View
                                    style={[
                                      styles.roomRow,
                                      {
                                        borderTopColor: colors.border,
                                      },
                                    ]}
                                  >
                                    <Ionicons
                                      name="location-outline"
                                      size={13}
                                      color={colors.primary}
                                    />
                                    <Text
                                      style={[styles.roomText, { color: colors.textSecondary }]}
                                      numberOfLines={1}
                                    >
                                      Room {roomVal}
                                    </Text>
                                  </View>
                                ) : null}
                              </View>
                            </TouchableOpacity>
                          );
                        })
                      ) : (
                        <View
                          style={[
                            styles.card,
                            styles.emptyCard,
                            {
                              backgroundColor: colors.cardBg,
                              borderColor: emptyCardBorder,
                            },
                          ]}
                        >
                          <View style={styles.emptyContent}>
                            <Ionicons
                              name="calendar-outline"
                              size={30}
                              color={emptyCardAccent}
                              style={styles.emptyIcon}
                            />
                            <Text style={[styles.emptyText, { color: emptyCardAccent }]}>
                              No Class Assigned
                            </Text>
                          </View>
                        </View>
                      )}
                    </ScrollView>
                  </View>
                );
              })
            ) : (
              <View style={styles.stateWrapper}>
                <EmptyState
                  icon="calendar-outline"
                  title="No Class Routine Available"
                  subtitle="You do not have any class routines or periods assigned in your timetable yet."
                  actionLabel="Refresh Schedule"
                  onAction={retry}
                />
              </View>
            )}
          </ScrollView>
        </>
      )}

      {/* Class Period Details Bottom Sheet */}
      <AppBottomSheet
        visible={Boolean(selectedPeriod)}
        onClose={() => setSelectedPeriod(null)}
        header={
          activePeriod ? (
            <View style={styles.sheetHeaderWrap}>
              <View style={styles.sheetTopBar}>
                <View style={styles.sheetBadgesRow}>
                  <View style={[styles.periodBadge, { backgroundColor: colors.primaryLight }]}>
                    <Text style={[styles.periodText, { color: colors.primary }]}>
                      {activePeriod.periodLabel}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.sheetDayPill,
                      { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                    ]}
                  >
                    <Text style={[styles.sheetDayPillText, { color: colors.textPrimary }]}>
                      {activePeriod.dayName}
                    </Text>
                  </View>
                  {activePeriod.isToday && (
                    <View
                      style={[
                        styles.todayPill,
                        {
                          backgroundColor: isDark
                            ? "rgba(16, 185, 129, 0.18)"
                            : "#ECFDF5",
                        },
                      ]}
                    >
                      <Text style={styles.todayPillText}>Today</Text>
                    </View>
                  )}
                </View>

                <TouchableOpacity
                  onPress={() => setSelectedPeriod(null)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons name="close-circle-outline" size={26} color={colors.textMuted} />
                </TouchableOpacity>
              </View>

              <Text style={[styles.sheetSubjectTitle, { color: colors.textPrimary }]}>
                {activePeriod.subjectName || "Class Details"}
              </Text>
            </View>
          ) : null
        }
      >
        {activePeriod ? (
          <>
            <View
              style={[
                styles.sheetDetailsCard,
                { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
              ]}
            >
              <View style={[styles.sheetDetailRow, { borderBottomColor: colors.border }]}>
                <View style={[styles.sheetDetailIcon, { backgroundColor: subjectCircleBg }]}>
                  <Ionicons name="book-outline" size={17} color={subjectIconColor} />
                </View>
                <View style={styles.sheetDetailContent}>
                  <Text style={[styles.sheetDetailLabel, { color: colors.textMuted }]}>
                    Subject
                  </Text>
                  <Text style={[styles.sheetDetailValue, { color: colors.textPrimary }]}>
                    {activePeriod.subjectName || "—"}
                  </Text>
                </View>
              </View>

              <View style={[styles.sheetDetailRow, { borderBottomColor: colors.border }]}>
                <View style={[styles.sheetDetailIcon, { backgroundColor: colors.primaryLight }]}>
                  <Ionicons name="person-outline" size={17} color={colors.primary} />
                </View>
                <View style={styles.sheetDetailContent}>
                  <Text style={[styles.sheetDetailLabel, { color: colors.textMuted }]}>
                    Teacher
                  </Text>
                  <Text
                    style={[
                      styles.sheetDetailValue,
                      {
                        color: activePeriod.teacherName
                          ? colors.textPrimary
                          : colors.textMuted,
                      },
                    ]}
                  >
                    {activePeriod.teacherName || "Not assigned"}
                  </Text>
                </View>
              </View>

              <View
                style={[
                  styles.sheetDetailRow,
                  activePeriod.classSection || activePeriod.roomVal
                    ? { borderBottomColor: colors.border }
                    : styles.sheetDetailRowLast,
                ]}
              >
                <View
                  style={[
                    styles.sheetDetailIcon,
                    {
                      backgroundColor: isDark ? "rgba(245, 158, 11, 0.16)" : "#FEF3C7",
                    },
                  ]}
                >
                  <Ionicons name="time-outline" size={17} color="#D97706" />
                </View>
                <View style={styles.sheetDetailContent}>
                  <Text style={[styles.sheetDetailLabel, { color: colors.textMuted }]}>
                    Schedule
                  </Text>
                  <Text style={[styles.sheetDetailValue, { color: colors.textPrimary }]}>
                    {activePeriod.dayName}
                    {activePeriod.timeLabel ? ` • ${activePeriod.timeLabel}` : " • Scheduled"}
                  </Text>
                </View>
              </View>

              {activePeriod.classSection ? (
                <View
                  style={[
                    styles.sheetDetailRow,
                    activePeriod.roomVal
                      ? { borderBottomColor: colors.border }
                      : styles.sheetDetailRowLast,
                  ]}
                >
                  <View
                    style={[
                      styles.sheetDetailIcon,
                      {
                        backgroundColor: isDark ? "rgba(139, 92, 246, 0.16)" : "#F3E8FF",
                      },
                    ]}
                  >
                    <Ionicons name="school-outline" size={17} color="#7C3AED" />
                  </View>
                  <View style={styles.sheetDetailContent}>
                    <Text style={[styles.sheetDetailLabel, { color: colors.textMuted }]}>
                      Class & Section
                    </Text>
                    <Text style={[styles.sheetDetailValue, { color: colors.textPrimary }]}>
                      {activePeriod.classSection}
                    </Text>
                  </View>
                </View>
              ) : null}

              {activePeriod.roomVal ? (
                <View style={[styles.sheetDetailRow, styles.sheetDetailRowLast]}>
                  <View
                    style={[
                      styles.sheetDetailIcon,
                      {
                        backgroundColor: isDark ? "rgba(6, 182, 212, 0.16)" : "#CFFAFE",
                      },
                    ]}
                  >
                    <Ionicons
                      name="location-outline"
                      size={17}
                      color={isDark ? "#22D3EE" : "#0891B2"}
                    />
                  </View>
                  <View style={styles.sheetDetailContent}>
                    <Text style={[styles.sheetDetailLabel, { color: colors.textMuted }]}>Room</Text>
                    <Text style={[styles.sheetDetailValue, { color: colors.textPrimary }]}>
                      Room {activePeriod.roomVal}
                    </Text>
                  </View>
                </View>
              ) : null}
            </View>

            <TouchableOpacity
              style={[styles.closeSheetBtn, { backgroundColor: colors.primary }]}
              onPress={() => setSelectedPeriod(null)}
              activeOpacity={0.85}
            >
              <Text style={styles.closeSheetBtnText}>Close</Text>
            </TouchableOpacity>
          </>
        ) : null}
      </AppBottomSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  stateWrapper: {
    paddingHorizontal: 16,
  },
  weeklyBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  weeklyBadgeText: {
    fontSize: 11.5,
    fontWeight: "700",
  },
  filterBarWrapper: {
    borderBottomWidth: 1,
    paddingVertical: 10,
  },
  filterTabsScroll: {
    paddingHorizontal: 16,
    gap: 8,
    alignItems: "center",
  },
  dayTab: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
  },
  todayDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  dayTabText: {
    fontSize: 12.5,
    fontWeight: "700",
  },
  scrollContent: {
    paddingVertical: 15,
    paddingBottom: 28,
    flexGrow: 1,
  },
  emptyScrollContent: {
    justifyContent: "center",
  },
  daySection: {
    marginBottom: 24,
  },
  dayHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
    paddingHorizontal: 16,
  },
  dayTitleGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  dayBadge: {
    paddingVertical: 6,
    paddingHorizontal: 15,
    borderRadius: 20,
  },
  dayHeaderText: {
    fontSize: 14.5,
    fontWeight: "800",
    color: "#fff",
  },
  todayPill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 10,
  },
  todayPillText: {
    color: "#10B981",
    fontSize: 11,
    fontWeight: "700",
  },
  classCount: {
    fontSize: 12,
    fontWeight: "700",
  },
  horizontalList: {
    paddingHorizontal: 16,
    paddingBottom: 5,
  },
  card: {
    borderRadius: 16,
    marginRight: 14,
    width: 285,
    flexDirection: "row",
    overflow: "hidden",
    elevation: 2,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    borderWidth: 1,
  },
  accentBar: {
    width: 4,
  },
  cardContent: {
    flex: 1,
    padding: 14,
  },
  emptyCard: {
    padding: 15,
    justifyContent: "center",
    alignItems: "center",
    borderStyle: "dashed",
    borderWidth: 1.5,
    width: 260,
    height: 116,
  },
  emptyContent: {
    alignItems: "center",
  },
  emptyIcon: {
    marginBottom: 6,
    opacity: 0.8,
  },
  emptyText: {
    fontSize: 14.5,
    fontWeight: "700",
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
    paddingBottom: 10,
    borderBottomWidth: 1,
  },
  periodBadge: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
  periodText: {
    fontSize: 11,
    fontWeight: "800",
  },
  timeContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  timeText: {
    fontSize: 12,
    fontWeight: "600",
  },
  cardBody: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
  },
  infoRow: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
  },
  textStack: {
    flex: 1,
  },
  iconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 8,
  },
  label: {
    fontSize: 10,
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  infoValue: {
    fontSize: 13,
    fontWeight: "700",
  },
  roomRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
  },
  roomText: {
    fontSize: 12,
    fontWeight: "600",
  },
  sheetHeaderWrap: {
    gap: 10,
  },
  sheetTopBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  sheetBadgesRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
    flex: 1,
  },
  sheetDayPill: {
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: 8,
    borderWidth: 1,
  },
  sheetDayPillText: {
    fontSize: 11.5,
    fontWeight: "700",
  },
  sheetSubjectTitle: {
    fontSize: 18,
    fontWeight: "800",
    lineHeight: 24,
  },
  sheetDetailsCard: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    marginBottom: 16,
  },
  sheetDetailRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingVertical: 12,
    borderBottomWidth: 1,
    gap: 12,
  },
  sheetDetailRowLast: {
    borderBottomWidth: 0,
  },
  sheetDetailIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  sheetDetailContent: {
    flex: 1,
  },
  sheetDetailLabel: {
    fontSize: 11,
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: 0.4,
    marginBottom: 2,
  },
  sheetDetailValue: {
    fontSize: 14.5,
    fontWeight: "600",
    lineHeight: 20,
  },
  closeSheetBtn: {
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: "center",
  },
  closeSheetBtnText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
  },
});
