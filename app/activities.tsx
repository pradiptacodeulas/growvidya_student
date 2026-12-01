import React, { useCallback } from "react";
import { StyleSheet, Text, View, ScrollView, RefreshControl } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../context/ThemeContext";
import { useFetchResource } from "../hooks/useFetchResource";
import { dashboardService } from "../services/dashboardService";
import { ScreenHeader } from "../components/common/ScreenHeader";
import {
  EmptyState,
  ErrorState,
  InlineErrorBanner,
  LoadingState,
} from "../components/common/StateView";
import { formatDisplayDateWithWeekday } from "../utils/dateUtils";

export default function ActivitiesScreen() {
  const { colors } = useTheme();

  const fetchActivities = useCallback(async (signal: AbortSignal) => {
    const list = await dashboardService.getActivities(signal);
    return Array.isArray(list) ? list.filter((item) => item && typeof item === "object") : [];
  }, []);

  const { data: activities, loading, refreshing, error, refresh, retry } = useFetchResource<any[]>(
    fetchActivities,
    {
      initialData: [],
      fallbackError: "Failed to load student activities.",
    }
  );

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.background }]}
      edges={["left", "right"]}
    >
      <ScreenHeader title="Activities" loading={loading && !refreshing} />

      {Boolean(error) && activities.length > 0 && (
        <InlineErrorBanner message={error} onRetry={retry} />
      )}

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            colors={[colors.primary]}
            tintColor={colors.primary}
          />
        }
      >
        {!loading && activities.length > 0 && (
          <View style={styles.summaryRow}>
            <View style={[styles.totalBadge, { backgroundColor: colors.primaryLight }]}>
              <Ionicons name="trophy-outline" size={14} color={colors.primary} />
              <Text style={[styles.totalBadgeText, { color: colors.primary }]}>
                {activities.length}{" "}
                {activities.length === 1 ? "Recorded Activity" : "Recorded Activities"}
              </Text>
            </View>
          </View>
        )}

        {loading && activities.length === 0 ? (
          <LoadingState message="Loading activities..." />
        ) : error && activities.length === 0 ? (
          <ErrorState title="Failed to Load Activities" message={error} onRetry={retry} />
        ) : activities.length === 0 ? (
          <EmptyState
            icon="trophy-outline"
            title="No Activities Recorded"
            subtitle="No co-curricular or extracurricular activities have been logged yet."
          />
        ) : (
          activities.map((act, idx) => {
            if (!act || typeof act !== "object") return null;
            const rawDate = act.date || act.activity_date || act.created_at;
            const { date: dateLabel, weekday } = formatDisplayDateWithWeekday(rawDate);
            const category = String(act.activity_name || act.name || "").trim();
            const title = String(act.title || "").trim();
            const details = String(
              act.activity_description || act.description || act.remarks || act.details || ""
            ).trim();

            return (
              <View
                key={act.id ?? idx}
                style={[
                  styles.card,
                  { backgroundColor: colors.cardBg, borderColor: colors.border },
                ]}
              >
                <View style={styles.cardTop}>
                  <View style={styles.cardHeaderLeft}>
                    <View style={[styles.iconCircle, { backgroundColor: colors.primaryLight }]}>
                      <Ionicons name="trophy-outline" size={16} color={colors.primary} />
                    </View>
                    <View style={{ flex: 1 }}>
                      {category ? (
                        <View style={[styles.badge, { backgroundColor: colors.primaryLight }]}>
                          <Text style={[styles.badgeText, { color: colors.primary }]}>
                            {category}
                          </Text>
                        </View>
                      ) : dateLabel ? (
                        <View style={styles.dateRow}>
                          <Ionicons name="calendar-outline" size={13} color={colors.primary} />
                          <Text style={[styles.datePrimaryText, { color: colors.textPrimary }]}>
                            {dateLabel}
                          </Text>
                          {weekday ? (
                            <Text style={[styles.weekdayText, { color: colors.textMuted }]}>
                              ({weekday})
                            </Text>
                          ) : null}
                        </View>
                      ) : null}
                    </View>
                  </View>

                  {category && dateLabel ? (
                    <Text style={[styles.dateText, { color: colors.textMuted }]}>
                      {dateLabel}
                      {weekday ? ` (${weekday})` : ""}
                    </Text>
                  ) : null}
                </View>

                {title ? (
                  <Text style={[styles.title, { color: colors.textPrimary }]}>{title}</Text>
                ) : null}

                {details ? (
                  <Text style={[styles.desc, { color: colors.textSecondary }]}>{details}</Text>
                ) : null}
              </View>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 32 },
  summaryRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
  },
  totalBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  totalBadgeText: { fontSize: 12, fontWeight: "700" },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    marginBottom: 12,
  },
  cardTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
    gap: 8,
  },
  cardHeaderLeft: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    gap: 10,
  },
  iconCircle: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  dateRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    flexWrap: "wrap",
  },
  datePrimaryText: { fontSize: 13.5, fontWeight: "700" },
  weekdayText: { fontSize: 12, fontWeight: "500" },
  badge: {
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  badgeText: { fontSize: 11.5, fontWeight: "700" },
  dateText: { fontSize: 12, fontWeight: "500" },
  title: { fontSize: 15, fontWeight: "700", marginBottom: 4 },
  desc: { fontSize: 14, lineHeight: 21, fontWeight: "500" },
});
