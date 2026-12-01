import React from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../context/ThemeContext";
import { FULL_MONTHS, SHORT_WEEKDAYS } from "../../utils/dateUtils";
import { getHolidayAccentColor, NormalizedHoliday, TimelineStatus } from "./HolidayCard";

export interface CalendarCell {
  day: number | null;
  ymd: string;
}

const STATUS_PRIORITY: Record<TimelineStatus, number> = {
  ongoing: 0,
  upcoming: 1,
  completed: 2,
  neutral: 3,
};

const pickPrimaryEvent = (events: NormalizedHoliday[]): NormalizedHoliday | undefined => {
  if (events.length <= 1) return events[0];
  let best = events[0];
  let bestRank = STATUS_PRIORITY[best.timelineStatus] ?? 99;
  for (let i = 1; i < events.length; i++) {
    const rank = STATUS_PRIORITY[events[i].timelineStatus] ?? 99;
    if (rank < bestRank) {
      best = events[i];
      bestRank = rank;
    }
  }
  return best;
};

interface HolidayCalendarViewProps {
  year: number;
  monthIndex: number;
  calendarWeeks: CalendarCell[][];
  dayHolidaysMap: Map<string, NormalizedHoliday[]>;
  todayYmd: string;
  selectedDateYmd: string | null;
  loading: boolean;
  canPrevMonth?: boolean;
  canNextMonth?: boolean;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onGoToday: () => void;
  onOpenMonthYearPicker: () => void;
  onDayPress: (ymd: string) => void;
}

export function HolidayCalendarView({
  year,
  monthIndex,
  calendarWeeks,
  dayHolidaysMap,
  todayYmd,
  selectedDateYmd,
  loading,
  canPrevMonth = true,
  canNextMonth = true,
  onPrevMonth,
  onNextMonth,
  onGoToday,
  onOpenMonthYearPicker,
  onDayPress,
}: HolidayCalendarViewProps) {
  const { colors, isDark } = useTheme();
  const safeMonthLabel =
    monthIndex >= 0 && monthIndex < FULL_MONTHS.length ? FULL_MONTHS[monthIndex] : "";

  return (
    <View
      style={[
        styles.calendarCard,
        { backgroundColor: colors.cardBg, borderColor: colors.border },
      ]}
    >
      {/* Color Legend */}
      <View style={[styles.legendRow, { borderBottomColor: colors.border }]}>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: "#EF4444" }]} />
          <Text style={[styles.legendText, { color: colors.textSecondary }]}>Single-Day</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: "#4F46E5" }]} />
          <Text style={[styles.legendText, { color: colors.textSecondary }]}>Multi-Day</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: "#10B981" }]} />
          <Text style={[styles.legendText, { color: colors.textSecondary }]}>Ongoing</Text>
        </View>
      </View>

      {/* Calendar Toolbar */}
      <View style={styles.calendarToolbar}>
        <View style={styles.navArrowsGroup}>
          <TouchableOpacity
            style={[
              styles.calNavBtn,
              { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
              !canPrevMonth && styles.calNavBtnDisabled,
            ]}
            onPress={onPrevMonth}
            disabled={!canPrevMonth}
          >
            <Ionicons name="chevron-back" size={18} color={colors.textPrimary} />
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.calNavBtn,
              { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
              !canNextMonth && styles.calNavBtnDisabled,
            ]}
            onPress={onNextMonth}
            disabled={!canNextMonth}
          >
            <Ionicons name="chevron-forward" size={18} color={colors.textPrimary} />
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={[
            styles.monthYearTrigger,
            { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
          ]}
          onPress={onOpenMonthYearPicker}
          activeOpacity={0.75}
        >
          <Text
            style={[styles.calendarMonthTitle, { color: colors.textPrimary }]}
            numberOfLines={1}
          >
            {safeMonthLabel ? `${safeMonthLabel} ${year}` : String(year)}
          </Text>
          <Ionicons name="chevron-down" size={14} color={colors.textSecondary} />
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.todayBtn,
            { backgroundColor: colors.primaryLight, borderColor: colors.primary },
          ]}
          onPress={onGoToday}
        >
          <Text style={[styles.todayBtnText, { color: colors.primary }]}>Today</Text>
        </TouchableOpacity>
      </View>

      {/* Weekday Headers */}
      <View style={[styles.weekdayHeaderRow, { backgroundColor: colors.surfaceSubtle }]}>
        {SHORT_WEEKDAYS.map((dayLabel) => (
          <View key={dayLabel} style={styles.weekdayCell}>
            <Text style={[styles.weekdayText, { color: colors.textSecondary }]}>{dayLabel}</Text>
          </View>
        ))}
      </View>

      {/* Calendar Weeks Grid */}
      {loading ? (
        <View style={styles.calendarLoadingBox}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={[styles.loadingText, { color: colors.textSecondary }]}>
            Loading holiday calendar...
          </Text>
        </View>
      ) : (
        <View style={styles.calendarGrid}>
          {calendarWeeks.map((week, wIdx) => (
            <View
              key={`week-${wIdx}`}
              style={[
                styles.calendarWeekRow,
                wIdx < calendarWeeks.length - 1 && {
                  borderBottomWidth: 1,
                  borderBottomColor: colors.border,
                },
              ]}
            >
              {week.map((cell) => {
                if (cell.day === null) {
                  return <View key={cell.ymd} style={styles.calendarDayCell} />;
                }

                const dayEvents = dayHolidaysMap.get(cell.ymd) || [];
                const hasEvents = dayEvents.length > 0;
                const isToday = cell.ymd === todayYmd;
                const isSelected = cell.ymd === selectedDateYmd;

                const primaryEvent = pickPrimaryEvent(dayEvents);
                const eventBg = !primaryEvent
                  ? "transparent"
                  : primaryEvent.timelineStatus === "ongoing"
                  ? isDark
                    ? "#064E3B80"
                    : "#ECFDF5"
                  : primaryEvent.durationDays > 1
                  ? isDark
                    ? "#312E8180"
                    : "#EEF2FF"
                  : isDark
                  ? "#7F1D1D70"
                  : "#FEF2F2";

                const dotColor = primaryEvent
                  ? getHolidayAccentColor(primaryEvent)
                  : "transparent";

                return (
                  <TouchableOpacity
                    key={cell.ymd}
                    style={[
                      styles.calendarDayCell,
                      hasEvents && { backgroundColor: eventBg },
                      isSelected && {
                        borderWidth: 1.5,
                        borderColor: colors.primary,
                      },
                    ]}
                    activeOpacity={hasEvents ? 0.7 : 1}
                    onPress={() => onDayPress(cell.ymd)}
                  >
                    <View
                      style={[
                        styles.dayNumberCircle,
                        isToday && { backgroundColor: colors.primary },
                      ]}
                    >
                      <Text
                        style={[
                          styles.dayNumberText,
                          {
                            color: isToday
                              ? "#FFFFFF"
                              : hasEvents
                              ? dotColor
                              : colors.textPrimary,
                            fontWeight: isToday || hasEvents ? "700" : "500",
                          },
                        ]}
                      >
                        {cell.day}
                      </Text>
                    </View>

                    {hasEvents && primaryEvent && (
                      <View style={styles.cellEventWrap}>
                        <View style={[styles.cellEventPill, { backgroundColor: dotColor }]}>
                          <Text style={styles.cellEventText} numberOfLines={1}>
                            {primaryEvent.title}
                          </Text>
                        </View>
                        {dayEvents.length > 1 && (
                          <Text style={[styles.moreEventsText, { color: colors.primary }]}>
                            +{dayEvents.length - 1} more
                          </Text>
                        )}
                      </View>
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  calendarCard: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: "hidden",
    marginBottom: 18,
  },
  legendRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  legendDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  legendText: {
    fontSize: 11.5,
    fontWeight: "600",
  },
  calendarToolbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  navArrowsGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  calNavBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  calNavBtnDisabled: {
    opacity: 0.35,
  },
  monthYearTrigger: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    maxWidth: "56%",
  },
  calendarMonthTitle: {
    fontSize: 14.5,
    fontWeight: "800",
    flexShrink: 1,
  },
  todayBtn: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  todayBtnText: {
    fontSize: 12,
    fontWeight: "700",
  },
  weekdayHeaderRow: {
    flexDirection: "row",
    paddingVertical: 8,
  },
  weekdayCell: {
    flex: 1,
    alignItems: "center",
  },
  weekdayText: {
    fontSize: 11,
    fontWeight: "700",
    textTransform: "uppercase",
  },
  calendarGrid: {
    width: "100%",
  },
  calendarWeekRow: {
    flexDirection: "row",
  },
  calendarDayCell: {
    flex: 1,
    minHeight: 58,
    paddingVertical: 5,
    paddingHorizontal: 2,
    alignItems: "center",
  },
  dayNumberCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  dayNumberText: {
    fontSize: 12,
  },
  cellEventWrap: {
    width: "100%",
    marginTop: 3,
    paddingHorizontal: 1,
    alignItems: "center",
  },
  cellEventPill: {
    width: "100%",
    borderRadius: 4,
    paddingHorizontal: 3,
    paddingVertical: 1.5,
  },
  cellEventText: {
    color: "#FFFFFF",
    fontSize: 8.5,
    fontWeight: "700",
    textAlign: "center",
  },
  moreEventsText: {
    fontSize: 8.5,
    fontWeight: "700",
    marginTop: 1,
  },
  calendarLoadingBox: {
    paddingVertical: 44,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  loadingText: {
    fontSize: 13,
  },
});

export default HolidayCalendarView;
