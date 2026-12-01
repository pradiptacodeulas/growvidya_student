import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../context/ThemeContext";
import { HolidayItem } from "../../services/dashboardService";
import { ParsedLocalDate } from "../../utils/dateUtils";

export type TimelineStatus = "ongoing" | "upcoming" | "completed" | "neutral";

export interface NormalizedHoliday extends HolidayItem {
  fromParsed: ParsedLocalDate | null;
  toParsed: ParsedLocalDate | null;
  fromYmd: string;
  toYmd: string;
  fromDisplay: string;
  toDisplay: string;
  durationDays: number;
  timelineStatus: TimelineStatus;
  cleanDetails: string;
}

export const getHolidayStatusMeta = (status: TimelineStatus, isDark: boolean) => {
  if (status === "ongoing") {
    return {
      label: "Ongoing",
      icon: "checkmark-circle" as const,
      color: "#10B981",
      bg: isDark ? "#064E3B" : "#ECFDF5",
    };
  }
  if (status === "upcoming") {
    return {
      label: "Upcoming",
      icon: "time-outline" as const,
      color: "#0284C7",
      bg: isDark ? "#0C4A6E" : "#E0F2FE",
    };
  }
  if (status === "neutral") {
    return {
      label: "Date TBA",
      icon: "calendar-outline" as const,
      color: isDark ? "#9CA3AF" : "#64748B",
      bg: isDark ? "#1F2937" : "#F1F5F9",
    };
  }
  return {
    label: "Completed",
    icon: "checkmark-done-outline" as const,
    color: isDark ? "#9CA3AF" : "#64748B",
    bg: isDark ? "#1F2937" : "#F1F5F9",
  };
};

export const getHolidayAccentColor = (holiday: NormalizedHoliday): string => {
  if (holiday.timelineStatus === "ongoing") return "#10B981";
  if (holiday.timelineStatus === "neutral") return "#64748B";
  if (holiday.durationDays > 1) return "#4F46E5";
  return "#EF4444";
};

interface HolidayCardProps {
  holiday: NormalizedHoliday;
  onPress: (holiday: NormalizedHoliday) => void;
}

export function HolidayCard({ holiday, onPress }: HolidayCardProps) {
  const { colors, isDark } = useTheme();
  const statusMeta = getHolidayStatusMeta(holiday.timelineStatus, isDark);
  const accent = getHolidayAccentColor(holiday);

  return (
    <TouchableOpacity
      style={[
        styles.holidayCard,
        {
          backgroundColor: colors.cardBg,
          borderColor: colors.border,
          borderLeftColor: accent,
        },
      ]}
      onPress={() => onPress(holiday)}
      activeOpacity={0.8}
    >
      <View style={styles.cardTopRow}>
        <Text
          style={[styles.holidayTitle, { color: colors.textPrimary }]}
          numberOfLines={2}
        >
          {holiday.title || "Untitled Holiday"}
        </Text>
        <View style={[styles.statusBadge, { backgroundColor: statusMeta.bg }]}>
          <Ionicons name={statusMeta.icon} size={12} color={statusMeta.color} />
          <Text style={[styles.statusBadgeText, { color: statusMeta.color }]}>
            {statusMeta.label}
          </Text>
        </View>
      </View>

      <View style={styles.metaBadgeRow}>
        <View
          style={[
            styles.datePill,
            { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
          ]}
        >
          <Ionicons name="calendar-outline" size={13} color={colors.primary} />
          <Text style={[styles.datePillText, { color: colors.textSecondary }]}>
            {holiday.fromYmd === holiday.toYmd
              ? holiday.fromDisplay
              : `${holiday.fromDisplay} → ${holiday.toDisplay}`}
          </Text>
        </View>

        {holiday.durationDays > 0 && (
          <View
            style={[
              styles.durationPill,
              {
                backgroundColor:
                  holiday.durationDays > 1 ? colors.primaryLight : colors.surfaceSubtle,
              },
            ]}
          >
            <Text
              style={[
                styles.durationPillText,
                { color: holiday.durationDays > 1 ? colors.primary : colors.textSecondary },
              ]}
            >
              {holiday.durationDays} {holiday.durationDays === 1 ? "Day" : "Days"}
            </Text>
          </View>
        )}

        {holiday.branch_name ? (
          <View style={[styles.branchPill, { backgroundColor: colors.primaryLight }]}>
            <Ionicons name="business-outline" size={11} color={colors.primary} />
            <Text style={[styles.branchPillText, { color: colors.primary }]}>
              {holiday.branch_name}
            </Text>
          </View>
        ) : null}
      </View>

      {holiday.cleanDetails ? (
        <Text
          style={[styles.detailsPreview, { color: colors.textSecondary }]}
          numberOfLines={2}
        >
          {holiday.cleanDetails}
        </Text>
      ) : null}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  holidayCard: {
    borderRadius: 14,
    borderWidth: 1,
    borderLeftWidth: 4,
    padding: 14,
    marginBottom: 10,
  },
  cardTopRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 8,
  },
  holidayTitle: {
    flex: 1,
    fontSize: 14.5,
    fontWeight: "700",
  },
  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    gap: 4,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: "700",
  },
  metaBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 9,
  },
  datePill: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    gap: 5,
  },
  datePillText: {
    fontSize: 11.5,
    fontWeight: "600",
  },
  durationPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  durationPillText: {
    fontSize: 11.5,
    fontWeight: "700",
  },
  branchPill: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    gap: 4,
  },
  branchPillText: {
    fontSize: 11,
    fontWeight: "700",
  },
  detailsPreview: {
    fontSize: 12.5,
    lineHeight: 18,
    marginTop: 8,
  },
});

export default HolidayCard;
