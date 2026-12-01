import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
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
import { useTheme } from "../context/ThemeContext";
import { useAuth } from "../context/AuthContext";
import { dashboardService } from "../services/dashboardService";
import { ScreenHeader } from "../components/common/ScreenHeader";
import { ErrorState, InlineErrorBanner } from "../components/common/StateView";
import { MonthYearPickerModal } from "../components/common/MonthYearPickerModal";
import {
  FULL_MONTHS,
  FULL_WEEKDAYS,
  SHORT_MONTHS,
  SHORT_WEEKDAYS,
  parseSafeLocalDate,
} from "../utils/dateUtils";

type StatusMeta = {
  key: "present" | "absent" | "late" | "halfday" | "none";
  label: string;
  short: string;
  color: string;
  bg: string;
};

interface PeriodCursor {
  month: number; // 1..12
  year: number;
}

interface LoadedAttendance {
  month: number;
  year: number;
  data: any;
}

const toFiniteNumber = (val: unknown): number | null => {
  if (val === undefined || val === null) return null;
  const trimmed = String(val).trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : null;
};

export default function AttendanceScreen() {
  const { colors, isDark } = useTheme();
  const { token } = useAuth();

  const initialNow = useMemo(() => new Date(), []);
  const [period, setPeriod] = useState<PeriodCursor>({
    month: initialNow.getMonth() + 1,
    year: initialNow.getFullYear(),
  });
  const { month: selectedMonth, year: selectedYear } = period;

  const [selectedDay, setSelectedDay] = useState<number | null>(initialNow.getDate());
  const [loadedAttendance, setLoadedAttendance] = useState<LoadedAttendance | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(token));
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string>("");

  const [pickerVisible, setPickerVisible] = useState(false);
  const [pickerYear, setPickerYear] = useState(initialNow.getFullYear());

  const abortControllerRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      abortControllerRef.current?.abort();
    };
  }, []);

  const loadAttendance = useCallback(
    async (isRefresh = false) => {
      abortControllerRef.current?.abort();

      if (!token) {
        if (isMountedRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
        return;
      }

      const controller = new AbortController();
      abortControllerRef.current = controller;
      const reqId = ++requestIdRef.current;

      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError("");

      try {
        const data = await dashboardService.getAttendance(
          selectedMonth,
          selectedYear,
          controller.signal
        );
        if (reqId !== requestIdRef.current || !isMountedRef.current) return;
        setLoadedAttendance({ month: selectedMonth, year: selectedYear, data });
      } catch (err: any) {
        if (err?.aborted || err?.name === "AbortError") return;
        if (reqId !== requestIdRef.current || !isMountedRef.current) return;
        setError(err?.message || "Failed to load attendance records.");
      } finally {
        if (reqId === requestIdRef.current && isMountedRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [token, selectedMonth, selectedYear]
  );

  useEffect(() => {
    if (token) {
      loadAttendance(false);
    } else {
      abortControllerRef.current?.abort();
      setLoading(false);
      setRefreshing(false);
    }
    return () => {
      abortControllerRef.current?.abort();
    };
  }, [token, loadAttendance]);

  const handlePrevMonth = () => {
    setSelectedDay(null);
    setPeriod((prev) =>
      prev.month === 1
        ? { month: 12, year: prev.year - 1 }
        : { month: prev.month - 1, year: prev.year }
    );
  };

  const handleNextMonth = () => {
    setSelectedDay(null);
    setPeriod((prev) =>
      prev.month === 12
        ? { month: 1, year: prev.year + 1 }
        : { month: prev.month + 1, year: prev.year }
    );
  };

  const handleJumpToday = () => {
    const today = new Date();
    setPeriod({ month: today.getMonth() + 1, year: today.getFullYear() });
    setSelectedDay(today.getDate());
  };

  const openMonthYearPicker = () => {
    setPickerYear(selectedYear);
    setPickerVisible(true);
  };

  const handleSelectPickerMonth = (monthNum: number) => {
    const today = new Date();
    setPeriod({ month: monthNum, year: pickerYear });
    if (pickerYear === today.getFullYear() && monthNum === today.getMonth() + 1) {
      setSelectedDay(today.getDate());
    } else {
      setSelectedDay(null);
    }
    setPickerVisible(false);
  };

  const getStatusMeta = useCallback(
    (status: any): StatusMeta => {
      if (status === undefined || status === null || status === "") {
        return {
          key: "none",
          label: "Not Marked",
          short: "",
          color: colors.textSecondary,
          bg: "transparent",
        };
      }
      const val = String(status).toLowerCase().trim();
      if (val === "1" || val === "present" || val === "p") {
        return {
          key: "present",
          label: "Present",
          short: "P",
          color: "#10B981",
          bg: isDark ? "rgba(16, 185, 129, 0.2)" : "#10B98120",
        };
      }
      if (val === "0" || val === "absent" || val === "a") {
        return {
          key: "absent",
          label: "Absent",
          short: "A",
          color: "#EF4444",
          bg: isDark ? "rgba(239, 68, 68, 0.2)" : "#EF444420",
        };
      }
      if (val === "2" || val === "late" || val === "l") {
        return {
          key: "late",
          label: "Late",
          short: "L",
          color: "#F59E0B",
          bg: isDark ? "rgba(245, 158, 11, 0.2)" : "#F59E0B20",
        };
      }
      if (val === "3" || val === "halfday" || val === "half_day" || val === "hd") {
        return {
          key: "halfday",
          label: "Half Day",
          short: "HD",
          color: "#0284C7",
          bg: isDark ? "rgba(2, 132, 199, 0.22)" : "#0284C720",
        };
      }
      return {
        key: "none",
        label: "Not Marked",
        short: "",
        color: colors.textSecondary,
        bg: "transparent",
      };
    },
    [colors.textSecondary, isDark]
  );

  const hasCurrentMonthData = Boolean(
    loadedAttendance &&
      loadedAttendance.month === selectedMonth &&
      loadedAttendance.year === selectedYear
  );
  const attendanceData = hasCurrentMonthData ? loadedAttendance?.data : null;

  const records: any[] = useMemo(() => {
    if (Array.isArray(attendanceData?.records)) return attendanceData.records;
    if (Array.isArray(attendanceData)) return attendanceData;
    return [];
  }, [attendanceData]);

  const { recordsByDay, normalizedLogs, derivedCounts } = useMemo(() => {
    const dedupByDay = new Map<
      number,
      {
        rec: any;
        key: string;
        day: number;
        dateLabel: string;
        weekday: string;
        status: StatusMeta;
        remarks: string;
      }
    >();

    for (let idx = 0; idx < records.length; idx++) {
      const rec = records[idx];
      if (!rec || typeof rec !== "object") continue;
      const parsed = parseSafeLocalDate(rec.date || rec.attendance_date);
      if (!parsed) continue;
      if (parsed.year !== selectedYear || parsed.month !== selectedMonth) continue;

      dedupByDay.set(parsed.day, {
        rec,
        key: String(rec.id ?? `${parsed.ymd}-${idx}`),
        day: parsed.day,
        dateLabel: `${String(parsed.day).padStart(2, "0")} ${SHORT_MONTHS[parsed.monthIndex]} ${parsed.year}`,
        weekday: FULL_WEEKDAYS[parsed.date.getDay()] || "",
        status: getStatusMeta(rec.attendance ?? rec.status),
        remarks: String(rec.remarks || rec.notes || rec.note || "").trim(),
      });
    }

    const map: Record<number, any> = {};
    const logs: {
      key: string;
      day: number;
      dateLabel: string;
      weekday: string;
      status: StatusMeta;
      remarks: string;
    }[] = [];

    let present = 0;
    let absent = 0;
    let late = 0;
    let halfday = 0;

    dedupByDay.forEach((entry, day) => {
      map[day] = entry.rec;
      logs.push({
        key: entry.key,
        day: entry.day,
        dateLabel: entry.dateLabel,
        weekday: entry.weekday,
        status: entry.status,
        remarks: entry.remarks,
      });

      if (entry.status.key === "present") present += 1;
      else if (entry.status.key === "absent") absent += 1;
      else if (entry.status.key === "late") late += 1;
      else if (entry.status.key === "halfday") halfday += 1;
    });

    logs.sort((a, b) => b.day - a.day);

    const totalMarked = present + absent + late + halfday;
    const derivedPct =
      totalMarked > 0 ? Math.round(((present + late + halfday * 0.5) / totalMarked) * 100) : 0;

    return {
      recordsByDay: map,
      normalizedLogs: logs,
      derivedCounts: {
        total: totalMarked,
        present,
        absent,
        late,
        halfday,
        percentage: derivedPct,
      },
    };
  }, [records, selectedMonth, selectedYear, getStatusMeta]);

  const rawSummary =
    attendanceData && !Array.isArray(attendanceData)
      ? attendanceData.summary || attendanceData.metrics || null
      : null;

  const totalRecorded =
    toFiniteNumber(rawSummary?.total) ?? derivedCounts.total;
  const presentCount =
    toFiniteNumber(rawSummary?.present ?? rawSummary?.presentDays) ?? derivedCounts.present;
  const absentCount =
    toFiniteNumber(rawSummary?.absent ?? rawSummary?.absentDays) ?? derivedCounts.absent;
  const lateCount =
    toFiniteNumber(rawSummary?.late ?? rawSummary?.lateDays) ?? derivedCounts.late;
  const halfdayCount =
    toFiniteNumber(rawSummary?.halfday ?? rawSummary?.halfDays) ?? derivedCounts.halfday;
  const lateHalfCount = lateCount + halfdayCount;

  const summaryPct = toFiniteNumber(rawSummary?.percentage ?? rawSummary?.attendancePercentage);
  const rateDisplay =
    totalRecorded > 0 ? `${summaryPct ?? derivedCounts.percentage}%` : "—";

  const showPlaceholderMetrics = !hasCurrentMonthData && (loading || Boolean(error));

  const calendarWeeks = useMemo(() => {
    const firstDayOfWeek = new Date(selectedYear, selectedMonth - 1, 1).getDay();
    const daysInMonth = new Date(selectedYear, selectedMonth, 0).getDate();
    const cells: (number | null)[] = [];
    for (let i = 0; i < firstDayOfWeek; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);
    while (cells.length % 7 !== 0) cells.push(null);

    const weeks: (number | null)[][] = [];
    for (let i = 0; i < cells.length; i += 7) {
      weeks.push(cells.slice(i, i + 7));
    }
    return weeks;
  }, [selectedMonth, selectedYear]);

  const todayDate = new Date();
  const isCurrentMonth =
    selectedYear === todayDate.getFullYear() && selectedMonth === todayDate.getMonth() + 1;

  const selectedRecord = selectedDay ? recordsByDay[selectedDay] : null;
  const selectedStatus = selectedRecord
    ? getStatusMeta(selectedRecord.attendance ?? selectedRecord.status)
    : null;

  const isBlockingError = Boolean(error) && !hasCurrentMonthData;

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.background }]}
      edges={["left", "right"]}
    >
      <ScreenHeader
        title="Attendance"
        loading={loading && !refreshing}
        rightElement={
          !isCurrentMonth ? (
            <TouchableOpacity
              style={[
                styles.todayHeaderBtn,
                { backgroundColor: colors.primaryLight, borderColor: colors.primary },
              ]}
              onPress={handleJumpToday}
              activeOpacity={0.75}
            >
              <Text style={[styles.todayHeaderBtnText, { color: colors.primary }]}>Today</Text>
            </TouchableOpacity>
          ) : undefined
        }
      />

      {Boolean(error) && hasCurrentMonthData && (
        <InlineErrorBanner message={error} onRetry={() => loadAttendance(false)} />
      )}

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadAttendance(true)}
            colors={[colors.primary]}
            tintColor={colors.primary}
          />
        }
      >
        <View style={styles.metricsGrid}>
          {[
            {
              value: showPlaceholderMetrics ? "—" : String(presentCount),
              label: "Present",
              color: "#10B981",
            },
            {
              value: showPlaceholderMetrics ? "—" : String(absentCount),
              label: "Absent",
              color: "#EF4444",
            },
            {
              value: showPlaceholderMetrics ? "—" : String(lateHalfCount),
              label: "Late / HD",
              color: "#F59E0B",
            },
            {
              value: showPlaceholderMetrics ? "—" : rateDisplay,
              label: "Rate",
              color: colors.primary,
            },
          ].map((m) => (
            <View
              key={m.label}
              style={[
                styles.metricCard,
                { backgroundColor: colors.cardBg, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.metricValue, { color: m.color }]}>{m.value}</Text>
              <Text style={[styles.metricLabel, { color: colors.textMuted }]}>{m.label}</Text>
            </View>
          ))}
        </View>

        <View
          style={[
            styles.calendarCard,
            { backgroundColor: colors.cardBg, borderColor: colors.border },
          ]}
        >
          <View style={styles.monthHeader}>
            <TouchableOpacity
              onPress={handlePrevMonth}
              style={[styles.navArrow, { backgroundColor: colors.surfaceSubtle }]}
              activeOpacity={0.7}
            >
              <Ionicons name="chevron-back" size={20} color={colors.textPrimary} />
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.monthPickerTrigger,
                { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
              ]}
              onPress={openMonthYearPicker}
              activeOpacity={0.75}
            >
              <Ionicons name="calendar-outline" size={15} color={colors.primary} />
              <Text style={[styles.monthTitle, { color: colors.textPrimary }]}>
                {FULL_MONTHS[selectedMonth - 1]} {selectedYear}
              </Text>
              <Ionicons name="chevron-down" size={15} color={colors.textMuted} />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleNextMonth}
              style={[styles.navArrow, { backgroundColor: colors.surfaceSubtle }]}
              activeOpacity={0.7}
            >
              <Ionicons name="chevron-forward" size={20} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>

          {isBlockingError ? (
            <ErrorState
              title="Failed to Load Attendance"
              message={error}
              onRetry={() => loadAttendance(false)}
            />
          ) : (
            <>
              <View style={styles.weekRow}>
                {SHORT_WEEKDAYS.map((day, idx) => (
                  <View key={day} style={styles.weekCell}>
                    <Text
                      style={[
                        styles.weekText,
                        {
                          color:
                            idx === 0
                              ? isDark
                                ? "rgba(156, 163, 175, 0.38)"
                                : "#CBD5E1"
                              : colors.textMuted,
                        },
                      ]}
                    >
                      {day}
                    </Text>
                  </View>
                ))}
              </View>

              <View style={[styles.daysGrid, loading && !refreshing && { opacity: 0.45 }]}>
                {calendarWeeks.map((week, weekIdx) => (
                  <View key={`week-${weekIdx}`} style={styles.calendarWeekRow}>
                    {week.map((day, colIdx) => {
                      if (!day) {
                        return (
                          <View
                            key={`empty-${weekIdx}-${colIdx}`}
                            style={styles.dayCellWrapper}
                          />
                        );
                      }

                      const rec = recordsByDay[day];
                      const st = getStatusMeta(rec?.attendance ?? rec?.status);
                      const isSunday = colIdx === 0;
                      const isSelected = selectedDay === day;
                      const isToday =
                        day === todayDate.getDate() &&
                        selectedMonth === todayDate.getMonth() + 1 &&
                        selectedYear === todayDate.getFullYear();

                      return (
                        <View key={`day-${day}`} style={styles.dayCellWrapper}>
                          <TouchableOpacity
                            style={[
                              styles.dayCell,
                              {
                                backgroundColor: st.key !== "none" ? st.bg : "transparent",
                                borderColor: isSelected
                                  ? colors.primary
                                  : isToday
                                  ? colors.textMuted
                                  : "transparent",
                                borderWidth: isSelected ? 2 : isToday ? 1 : 0,
                              },
                            ]}
                            onPress={() => setSelectedDay(day)}
                            activeOpacity={0.7}
                          >
                            <Text
                              style={[
                                styles.dayNumber,
                                {
                                  color:
                                    st.key !== "none"
                                      ? st.color
                                      : isSunday
                                      ? isDark
                                        ? "rgba(156, 163, 175, 0.38)"
                                        : "#CBD5E1"
                                      : colors.textPrimary,
                                  fontWeight: st.key !== "none" || isToday ? "700" : "500",
                                },
                              ]}
                            >
                              {day}
                            </Text>
                            {st.key !== "none" && (
                              <View style={[styles.statusDot, { backgroundColor: st.color }]} />
                            )}
                          </TouchableOpacity>
                        </View>
                      );
                    })}
                  </View>
                ))}
              </View>

              <View style={[styles.legendRow, { borderTopColor: colors.border }]}>
                {[
                  { label: "Present", color: "#10B981" },
                  { label: "Absent", color: "#EF4444" },
                  { label: "Late", color: "#F59E0B" },
                  { label: "Half Day", color: "#0284C7" },
                ].map((leg) => (
                  <View key={leg.label} style={styles.legendItem}>
                    <View style={[styles.legendDot, { backgroundColor: leg.color }]} />
                    <Text style={[styles.legendText, { color: colors.textSecondary }]}>
                      {leg.label}
                    </Text>
                  </View>
                ))}
              </View>
            </>
          )}
        </View>

        {!isBlockingError && selectedDay && (
          <View
            style={[
              styles.detailCard,
              { backgroundColor: colors.cardBg, borderColor: colors.border },
            ]}
          >
            <View style={styles.detailRow}>
              <View style={{ flex: 1, marginRight: 8 }}>
                <Text style={[styles.detailDate, { color: colors.textPrimary }]}>
                  {selectedDay} {FULL_MONTHS[selectedMonth - 1]} {selectedYear}
                </Text>
                <Text style={[styles.detailNotes, { color: colors.textSecondary }]}>
                  {selectedRecord?.notes ||
                    selectedRecord?.remarks ||
                    selectedRecord?.note ||
                    "No remarks for this date"}
                </Text>
              </View>
              <View
                style={[
                  styles.statusBadge,
                  {
                    backgroundColor:
                      selectedStatus && selectedStatus.key !== "none"
                        ? selectedStatus.bg
                        : colors.surfaceSubtle,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.statusText,
                    {
                      color:
                        selectedStatus && selectedStatus.key !== "none"
                          ? selectedStatus.color
                          : colors.textMuted,
                    },
                  ]}
                >
                  {selectedStatus ? selectedStatus.label : "Not Marked"}
                </Text>
              </View>
            </View>
          </View>
        )}

        {!isBlockingError && (
          <View
            style={[
              styles.logCard,
              { backgroundColor: colors.cardBg, borderColor: colors.border },
            ]}
          >
            <View style={[styles.logHeader, { borderBottomColor: colors.border }]}>
              <View style={styles.logTitleRow}>
                <Ionicons name="list-outline" size={18} color={colors.primary} />
                <Text style={[styles.logTitle, { color: colors.textPrimary }]}>
                  Daily Attendance Log
                </Text>
              </View>
              <View style={[styles.logCountPill, { backgroundColor: colors.primaryLight }]}>
                <Text style={[styles.logCountText, { color: colors.primary }]}>
                  {normalizedLogs.length} {normalizedLogs.length === 1 ? "Day" : "Days"}
                </Text>
              </View>
            </View>

            {loading && !refreshing && !hasCurrentMonthData ? (
              <View style={styles.logEmptyBox}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={[styles.logEmptyText, { color: colors.textMuted }]}>
                  Loading attendance log...
                </Text>
              </View>
            ) : normalizedLogs.length === 0 ? (
              <View style={styles.logEmptyBox}>
                <Ionicons name="calendar-clear-outline" size={32} color={colors.textMuted} />
                <Text style={[styles.logEmptyText, { color: colors.textSecondary }]}>
                  No attendance records logged for {FULL_MONTHS[selectedMonth - 1]} {selectedYear}.
                </Text>
              </View>
            ) : (
              normalizedLogs.map((item, idx) => {
                const isSelected = selectedDay === item.day;
                return (
                  <TouchableOpacity
                    key={item.key}
                    style={[
                      styles.logRow,
                      idx < normalizedLogs.length - 1 && {
                        borderBottomWidth: 1,
                        borderBottomColor: colors.border,
                      },
                      isSelected && { backgroundColor: colors.primaryLight },
                    ]}
                    onPress={() => setSelectedDay(item.day)}
                    activeOpacity={0.75}
                  >
                    <View style={{ flex: 1, marginRight: 10 }}>
                      <View style={styles.logDateLine}>
                        <Text style={[styles.logDateText, { color: colors.textPrimary }]}>
                          {item.dateLabel}
                        </Text>
                        <Text style={[styles.logWeekdayText, { color: colors.textMuted }]}>
                          • {item.weekday}
                        </Text>
                      </View>
                      <Text
                        style={[styles.logRemarksText, { color: colors.textSecondary }]}
                        numberOfLines={2}
                      >
                        {item.remarks || "No remarks"}
                      </Text>
                    </View>
                    <View style={[styles.logStatusPill, { backgroundColor: item.status.bg }]}>
                      <Text style={[styles.logStatusText, { color: item.status.color }]}>
                        {item.status.label}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })
            )}
          </View>
        )}
      </ScrollView>

      <MonthYearPickerModal
        visible={pickerVisible}
        pickerYear={pickerYear}
        selectedYear={selectedYear}
        selectedMonth={selectedMonth}
        todayYear={todayDate.getFullYear()}
        todayMonth={todayDate.getMonth() + 1}
        onChangePickerYear={setPickerYear}
        onSelectMonth={handleSelectPickerMonth}
        onJumpToday={handleJumpToday}
        onClose={() => setPickerVisible(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  todayHeaderBtn: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 10,
    borderWidth: 1,
  },
  todayHeaderBtnText: { fontSize: 12, fontWeight: "700" },
  scrollContent: { padding: 16, paddingBottom: 32 },
  metricsGrid: { flexDirection: "row", gap: 8, marginBottom: 16 },
  metricCard: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
  },
  metricValue: { fontSize: 18, fontWeight: "800" },
  metricLabel: { fontSize: 11, marginTop: 2, fontWeight: "600" },
  calendarCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    marginBottom: 16,
  },
  monthHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 16,
    gap: 8,
  },
  navArrow: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  monthPickerTrigger: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
  },
  monthTitle: { fontSize: 15, fontWeight: "700" },
  weekRow: { flexDirection: "row", marginBottom: 8 },
  weekCell: { flex: 1, alignItems: "center", paddingVertical: 4 },
  weekText: { fontSize: 12, fontWeight: "700" },
  daysGrid: { width: "100%" },
  calendarWeekRow: { flexDirection: "row" },
  dayCellWrapper: { flex: 1, aspectRatio: 1, padding: 3 },
  dayCell: { flex: 1, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  dayNumber: { fontSize: 13 },
  statusDot: { width: 5, height: 5, borderRadius: 2.5, marginTop: 2 },
  legendRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-around",
    paddingTop: 14,
    marginTop: 10,
    borderTopWidth: 1,
    gap: 8,
  },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontSize: 12, fontWeight: "600" },
  detailCard: { borderRadius: 14, borderWidth: 1, padding: 16, marginBottom: 16 },
  detailRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  detailDate: { fontSize: 15, fontWeight: "700" },
  detailNotes: { fontSize: 12.5, marginTop: 4, lineHeight: 18 },
  statusBadge: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10 },
  statusText: { fontSize: 12, fontWeight: "700" },
  logCard: { borderRadius: 16, borderWidth: 1, overflow: "hidden" },
  logHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderBottomWidth: 1,
  },
  logTitleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  logTitle: { fontSize: 15, fontWeight: "700" },
  logCountPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  logCountText: { fontSize: 11.5, fontWeight: "700" },
  logEmptyBox: {
    paddingVertical: 28,
    paddingHorizontal: 20,
    alignItems: "center",
    gap: 8,
  },
  logEmptyText: { fontSize: 13, textAlign: "center" },
  logRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  logDateLine: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6 },
  logDateText: { fontSize: 13.5, fontWeight: "700" },
  logWeekdayText: { fontSize: 12, fontWeight: "500" },
  logRemarksText: { fontSize: 12, marginTop: 3, lineHeight: 17 },
  logStatusPill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 },
  logStatusText: { fontSize: 11.5, fontWeight: "700" },
});
