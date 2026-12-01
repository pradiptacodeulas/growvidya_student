import React, { useMemo } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useTheme } from "../../context/ThemeContext";

export interface QuickNavItem {
  label: string;
  route: string;
  icon: keyof typeof Ionicons.glyphMap;
  lightBg: string;
  darkBg: string;
  lightColor: string;
  darkColor: string;
  badgeKey?: "materials" | "activities";
}

export const QUICK_NAV_ITEMS: readonly QuickNavItem[] = [
  {
    label: "Assignments",
    route: "/(tabs)/assignment",
    icon: "document-text-outline",
    lightBg: "#EEF2FF",
    darkBg: "rgba(91, 120, 246, 0.18)",
    lightColor: "#3D5EE1",
    darkColor: "#818CF8",
  },
  {
    label: "Timetable",
    route: "/timetable",
    icon: "time-outline",
    lightBg: "#E0E7FF",
    darkBg: "rgba(99, 102, 241, 0.18)",
    lightColor: "#4F46E5",
    darkColor: "#818CF8",
  },
  {
    label: "Attendance",
    route: "/attendance",
    icon: "checkmark-done-circle-outline",
    lightBg: "#D1FAE5",
    darkBg: "rgba(16, 185, 129, 0.18)",
    lightColor: "#059669",
    darkColor: "#34D399",
  },
  {
    label: "Exam Results",
    route: "/exam-results",
    icon: "ribbon-outline",
    lightBg: "#FEF3C7",
    darkBg: "rgba(245, 158, 11, 0.18)",
    lightColor: "#D97706",
    darkColor: "#FBBF24",
  },
  {
    label: "Study Material",
    route: "/study-materials",
    icon: "library-outline",
    lightBg: "#F3E8FF",
    darkBg: "rgba(139, 92, 246, 0.18)",
    lightColor: "#7C3AED",
    darkColor: "#A78BFA",
    badgeKey: "materials",
  },
  {
    label: "Syllabus",
    route: "/syllabus",
    icon: "book-outline",
    lightBg: "#FEF3C7",
    darkBg: "rgba(245, 158, 11, 0.18)",
    lightColor: "#D97706",
    darkColor: "#FBBF24",
  },
  {
    label: "Notice Board",
    route: "/notices",
    icon: "megaphone-outline",
    lightBg: "#FFEDD5",
    darkBg: "rgba(249, 115, 22, 0.18)",
    lightColor: "#EA580C",
    darkColor: "#FB923C",
  },
  {
    label: "Transport",
    route: "/transport",
    icon: "bus-outline",
    lightBg: "#E0F2FE",
    darkBg: "rgba(14, 165, 233, 0.18)",
    lightColor: "#0284C7",
    darkColor: "#38BDF8",
  },
  {
    label: "Hostel",
    route: "/hostel",
    icon: "bed-outline",
    lightBg: "#FCE7F3",
    darkBg: "rgba(236, 72, 153, 0.18)",
    lightColor: "#DB2777",
    darkColor: "#F472B6",
  },
  {
    label: "Activities",
    route: "/activities",
    icon: "trophy-outline",
    lightBg: "#FEF9C3",
    darkBg: "rgba(234, 179, 8, 0.18)",
    lightColor: "#CA8A04",
    darkColor: "#FACC15",
    badgeKey: "activities",
  },
  {
    label: "Documents",
    route: "/documents",
    icon: "folder-open-outline",
    lightBg: "#F1F5F9",
    darkBg: "rgba(148, 163, 184, 0.18)",
    lightColor: "#475569",
    darkColor: "#CBD5E1",
  },
  {
    label: "Holidays",
    route: "/holidays",
    icon: "calendar-outline",
    lightBg: "#FEE2E2",
    darkBg: "rgba(239, 68, 68, 0.18)",
    lightColor: "#EF4444",
    darkColor: "#F87171",
  },
  {
    label: "Library",
    route: "/library",
    icon: "bookmarks-outline",
    lightBg: "#CCFBF1",
    darkBg: "rgba(13, 148, 136, 0.18)",
    lightColor: "#0D9488",
    darkColor: "#2DD4BF",
  },
];

const QUICK_NAV_ROWS: QuickNavItem[][] = [];
for (let i = 0; i < QUICK_NAV_ITEMS.length; i += 3) {
  QUICK_NAV_ROWS.push(QUICK_NAV_ITEMS.slice(i, i + 3));
}

export interface QuickNavGridProps {
  materialsCount?: number;
  activitiesCount?: number;
}

export function QuickNavGrid({
  materialsCount = 0,
  activitiesCount = 0,
}: QuickNavGridProps) {
  const { colors, isDark } = useTheme();

  const badgeCounts = useMemo(
    () => ({
      materials: materialsCount > 0 ? materialsCount : undefined,
      activities: activitiesCount > 0 ? activitiesCount : undefined,
    }),
    [materialsCount, activitiesCount]
  );

  return (
    <View style={styles.quickNavGrid}>
      {QUICK_NAV_ROWS.map((row, rowIdx) => (
        <View key={rowIdx} style={styles.quickNavRow}>
          {row.map((item) => {
            const badgeCount = item.badgeKey ? badgeCounts[item.badgeKey] : undefined;
            return (
              <TouchableOpacity
                key={item.label}
                style={[
                  styles.quickNavCard,
                  { backgroundColor: colors.cardBg, borderColor: colors.border },
                ]}
                onPress={() => router.push(item.route as any)}
                activeOpacity={0.7}
              >
                {badgeCount !== undefined && (
                  <View
                    style={[
                      styles.quickNavBadge,
                      { backgroundColor: isDark ? item.darkBg : item.lightBg },
                    ]}
                  >
                    <Text
                      style={[
                        styles.quickNavBadgeText,
                        { color: isDark ? item.darkColor : item.lightColor },
                      ]}
                    >
                      {badgeCount > 99 ? "99+" : badgeCount}
                    </Text>
                  </View>
                )}
                <View
                  style={[
                    styles.quickNavCircle,
                    { backgroundColor: isDark ? item.darkBg : item.lightBg },
                  ]}
                >
                  <Ionicons
                    name={item.icon}
                    size={22}
                    color={isDark ? item.darkColor : item.lightColor}
                  />
                </View>
                <Text
                  style={[styles.quickNavLabel, { color: colors.textPrimary }]}
                  numberOfLines={1}
                >
                  {item.label}
                </Text>
              </TouchableOpacity>
            );
          })}
          {row.length < 3 &&
            Array.from({ length: 3 - row.length }).map((_, spacerIdx) => (
              <View key={`spacer-${rowIdx}-${spacerIdx}`} style={{ flex: 1 }} />
            ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  quickNavGrid: {
    gap: 10,
    marginBottom: 20,
  },
  quickNavRow: {
    flexDirection: "row",
    gap: 10,
  },
  quickNavCard: {
    flex: 1,
    position: "relative",
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 14,
    paddingHorizontal: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  quickNavBadge: {
    position: "absolute",
    top: 6,
    right: 6,
    minWidth: 20,
    height: 18,
    paddingHorizontal: 5,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  quickNavBadgeText: {
    fontSize: 10,
    fontWeight: "800",
  },
  quickNavCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  quickNavLabel: {
    fontSize: 12,
    fontWeight: "700",
    textAlign: "center",
  },
});

export default QuickNavGrid;
