import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../context/ThemeContext";
import { LibraryOverviewData } from "../../services/dashboardService";
import { formatLibraryCurrency } from "./FineCard";

export interface LibrarySummaryCardsProps {
  member: LibraryOverviewData["member"] | null | undefined;
  noDues: LibraryOverviewData["noDues"] | null | undefined;
  activeCount: number;
  historyCount: number;
  overdueCount: number;
  unpaidFinesTotal: number;
}

export function LibrarySummaryCards({
  member,
  noDues,
  activeCount,
  historyCount,
  overdueCount,
  unpaidFinesTotal,
}: LibrarySummaryCardsProps) {
  const { colors, isDark } = useTheme();

  const hasNoDues = noDues !== null && noDues !== undefined;
  const isCleared = Boolean(noDues?.isCleared);

  const noDuesIconBg = !hasNoDues
    ? colors.surfaceSubtle
    : isCleared
    ? isDark
      ? "rgba(16, 185, 129, 0.2)"
      : "#ECFDF5"
    : isDark
    ? "rgba(245, 158, 11, 0.2)"
    : "#FEF3C7";

  const noDuesColor = !hasNoDues
    ? colors.textMuted
    : isCleared
    ? isDark
      ? "#34D399"
      : "#059669"
    : isDark
    ? "#FBBF24"
    : "#D97706";

  const noDuesIcon: keyof typeof Ionicons.glyphMap = !hasNoDues
    ? "remove-circle-outline"
    : isCleared
    ? "checkmark-circle-outline"
    : "alert-circle-outline";

  const noDuesLabel = !hasNoDues ? "Not Applicable" : isCleared ? "Cleared" : "Pending";

  return (
    <>
      {/* Library Card Banner */}
      <View
        style={[
          styles.cardBanner,
          {
            backgroundColor: colors.cardBg,
            borderColor: colors.border,
          },
        ]}
      >
        <View
          style={[
            styles.bannerIconBox,
            { backgroundColor: isDark ? "rgba(13, 148, 136, 0.2)" : "#CCFBF1" },
          ]}
        >
          <Ionicons name="id-card-outline" size={22} color={isDark ? "#2DD4BF" : "#0D9488"} />
        </View>
        <View style={{ flex: 1 }}>
          {member ? (
            <>
              <Text style={[styles.bannerLabel, { color: colors.textMuted }]}>
                SCHOOL LIBRARY CARD
              </Text>
              <Text style={[styles.bannerTitle, { color: colors.textPrimary }]}>
                {member.library_card_no}
              </Text>
              <Text style={[styles.bannerSub, { color: colors.textSecondary }]}>
                Limit: {member.max_books_allowed || 0} books • {member.max_loan_days || 0} days loan
                period
              </Text>
            </>
          ) : (
            <>
              <Text style={[styles.bannerTitle, { color: colors.textPrimary }]}>
                No Library Card Issued Yet
              </Text>
              <Text style={[styles.bannerSub, { color: colors.textSecondary }]}>
                Book issuing, returns, and renewals are managed by the school librarian.
              </Text>
            </>
          )}
        </View>
      </View>

      {/* 2x2 Summary KPI Grid */}
      <View style={styles.kpiGrid}>
        <View style={styles.kpiRow}>
          {/* Currently Borrowed */}
          <View
            style={[
              styles.kpiCard,
              { backgroundColor: colors.cardBg, borderColor: colors.border },
            ]}
          >
            <View
              style={[
                styles.kpiIconBox,
                { backgroundColor: isDark ? "rgba(91, 120, 246, 0.2)" : "#EEF2FF" },
              ]}
            >
              <Ionicons name="book-outline" size={18} color={isDark ? "#818CF8" : "#3D5EE1"} />
            </View>
            <Text style={[styles.kpiValue, { color: colors.textPrimary }]}>
              {activeCount}
              {member?.max_books_allowed ? (
                <Text style={[styles.kpiValueSub, { color: colors.textMuted }]}>
                  {" "}
                  / {member.max_books_allowed}
                </Text>
              ) : null}
            </Text>
            <Text style={[styles.kpiLabel, { color: colors.textSecondary }]}>
              Currently Borrowed
            </Text>
            {overdueCount > 0 && (
              <Text style={[styles.kpiAlertText, { color: isDark ? "#F87171" : "#DC2626" }]}>
                {overdueCount} overdue
              </Text>
            )}
          </View>

          {/* Past Returned */}
          <View
            style={[
              styles.kpiCard,
              { backgroundColor: colors.cardBg, borderColor: colors.border },
            ]}
          >
            <View
              style={[
                styles.kpiIconBox,
                { backgroundColor: isDark ? "rgba(14, 165, 233, 0.2)" : "#E0F2FE" },
              ]}
            >
              <Ionicons name="time-outline" size={18} color={isDark ? "#38BDF8" : "#0284C7"} />
            </View>
            <Text style={[styles.kpiValue, { color: colors.textPrimary }]}>{historyCount}</Text>
            <Text style={[styles.kpiLabel, { color: colors.textSecondary }]}>Past Returned</Text>
          </View>
        </View>

        <View style={styles.kpiRow}>
          {/* Unpaid Fines */}
          <View
            style={[
              styles.kpiCard,
              { backgroundColor: colors.cardBg, borderColor: colors.border },
            ]}
          >
            <View
              style={[
                styles.kpiIconBox,
                {
                  backgroundColor:
                    unpaidFinesTotal > 0
                      ? isDark
                        ? "rgba(239, 68, 68, 0.2)"
                        : "#FEE2E2"
                      : isDark
                      ? "rgba(16, 185, 129, 0.2)"
                      : "#ECFDF5",
                },
              ]}
            >
              <Ionicons
                name="receipt-outline"
                size={18}
                color={
                  unpaidFinesTotal > 0
                    ? isDark
                      ? "#F87171"
                      : "#DC2626"
                    : isDark
                    ? "#34D399"
                    : "#059669"
                }
              />
            </View>
            <Text
              style={[
                styles.kpiValue,
                {
                  color:
                    unpaidFinesTotal > 0
                      ? isDark
                        ? "#F87171"
                        : "#DC2626"
                      : isDark
                      ? "#34D399"
                      : "#059669",
                },
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              ₹{formatLibraryCurrency(unpaidFinesTotal)}
            </Text>
            <Text style={[styles.kpiLabel, { color: colors.textSecondary }]}>Unpaid Fines</Text>
          </View>

          {/* TC No-Dues Status */}
          <View
            style={[
              styles.kpiCard,
              { backgroundColor: colors.cardBg, borderColor: colors.border },
            ]}
          >
            <View style={[styles.kpiIconBox, { backgroundColor: noDuesIconBg }]}>
              <Ionicons name={noDuesIcon} size={18} color={noDuesColor} />
            </View>
            <Text
              style={[styles.kpiStatusValue, { color: noDuesColor }]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {noDuesLabel}
            </Text>
            <Text style={[styles.kpiLabel, { color: colors.textSecondary }]}>
              TC No-Dues Status
            </Text>
          </View>
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  cardBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 14,
  },
  bannerIconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  bannerLabel: {
    fontSize: 10.5,
    fontWeight: "700",
    letterSpacing: 0.6,
    marginBottom: 2,
  },
  bannerTitle: {
    fontSize: 16,
    fontWeight: "800",
  },
  bannerSub: {
    fontSize: 12.5,
    marginTop: 2,
  },
  kpiGrid: {
    gap: 10,
    marginBottom: 16,
  },
  kpiRow: {
    flexDirection: "row",
    gap: 10,
  },
  kpiCard: {
    flex: 1,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
  },
  kpiIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 10,
  },
  kpiValue: {
    fontSize: 20,
    fontWeight: "800",
  },
  kpiValueSub: {
    fontSize: 13,
    fontWeight: "500",
  },
  kpiStatusValue: {
    fontSize: 17,
    fontWeight: "800",
  },
  kpiLabel: {
    fontSize: 12,
    fontWeight: "600",
    marginTop: 2,
  },
  kpiAlertText: {
    fontSize: 11.5,
    fontWeight: "700",
    marginTop: 3,
  },
});

export default LibrarySummaryCards;
