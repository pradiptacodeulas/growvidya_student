import React, { useState, useCallback, useMemo } from "react";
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
import {
  dashboardService,
  LibraryCirculationItem,
  LibraryFineItem,
  LibraryOverviewData,
} from "../services/dashboardService";
import { ScreenHeader } from "../components/common/ScreenHeader";
import {
  EmptyState,
  ErrorState,
  InlineErrorBanner,
  LoadingState,
} from "../components/common/StateView";
import {
  FineCard,
  formatLibraryCurrency,
  parseNumericAmount,
} from "../components/library/FineCard";
import { LibrarySummaryCards } from "../components/library/LibrarySummaryCards";
import { formatDisplayDate, parseSafeLocalDate } from "../utils/dateUtils";

type TabKey = "borrowed" | "history" | "fines";

const formatDate = (val?: string | null): string => {
  if (!val) return "-";
  const formatted = formatDisplayDate(val, "");
  return formatted || String(val);
};

const getCalendarDayDiff = (dueDate?: string | null): number | null => {
  const parsed = parseSafeLocalDate(dueDate);
  if (!parsed) return null;
  const now = new Date();
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const dueUtc = Date.UTC(parsed.year, parsed.monthIndex, parsed.day);
  return Math.round((dueUtc - todayUtc) / 86400000);
};

const getLoanStatusMeta = (status: string, isDark: boolean) => {
  switch (String(status || "").toUpperCase()) {
    case "ISSUED":
      return {
        label: "Borrowed",
        bg: isDark ? "rgba(91, 120, 246, 0.2)" : "#EEF2FF",
        color: isDark ? "#818CF8" : "#3D5EE1",
      };
    case "OVERDUE":
      return {
        label: "Overdue",
        bg: isDark ? "rgba(239, 68, 68, 0.22)" : "#FEE2E2",
        color: isDark ? "#F87171" : "#DC2626",
      };
    case "RETURNED":
      return {
        label: "Returned",
        bg: isDark ? "rgba(16, 185, 129, 0.2)" : "#ECFDF5",
        color: isDark ? "#34D399" : "#059669",
      };
    case "DAMAGED_RETURN":
      return {
        label: "Returned Damaged",
        bg: isDark ? "rgba(239, 68, 68, 0.22)" : "#FEE2E2",
        color: isDark ? "#F87171" : "#DC2626",
      };
    case "LOST_REPORTED":
      return {
        label: "Lost Reported",
        bg: isDark ? "rgba(148, 163, 184, 0.22)" : "#1F2937",
        color: isDark ? "#E2E8F0" : "#FFFFFF",
      };
    default:
      return {
        label: status || "-",
        bg: isDark ? "#1C2230" : "#F1F5F9",
        color: isDark ? "#9CA3AF" : "#475569",
      };
  }
};

const getConditionMeta = (condition?: string | null, isDark = false) => {
  switch (String(condition || "").toUpperCase()) {
    case "GOOD":
      return {
        label: "Good Condition",
        bg: isDark ? "rgba(16, 185, 129, 0.18)" : "#ECFDF5",
        color: isDark ? "#34D399" : "#059669",
      };
    case "FAIR":
      return {
        label: "Fair Condition",
        bg: isDark ? "rgba(14, 165, 233, 0.18)" : "#E0F2FE",
        color: isDark ? "#38BDF8" : "#0284C7",
      };
    case "DAMAGED":
      return {
        label: "Damaged",
        bg: isDark ? "rgba(239, 68, 68, 0.2)" : "#FEE2E2",
        color: isDark ? "#F87171" : "#DC2626",
      };
    case "LOST":
      return {
        label: "Lost",
        bg: isDark ? "rgba(148, 163, 184, 0.22)" : "#1F2937",
        color: isDark ? "#E2E8F0" : "#FFFFFF",
      };
    default:
      return null;
  }
};

const getDueHelper = (dueDate?: string | null, loanStatus?: string, isDark = false) => {
  const diffDays = getCalendarDayDiff(dueDate);
  if (diffDays === null) return null;

  if (diffDays < 0) {
    const overdueDays = Math.abs(diffDays);
    return {
      text: `${overdueDays} day${overdueDays === 1 ? "" : "s"} overdue`,
      color: isDark ? "#F87171" : "#DC2626",
    };
  }

  if (String(loanStatus || "").toUpperCase() === "OVERDUE") {
    return {
      text: "Overdue",
      color: isDark ? "#F87171" : "#DC2626",
    };
  }

  if (diffDays === 0) {
    return {
      text: "Due today",
      color: isDark ? "#FBBF24" : "#D97706",
    };
  }

  return {
    text: `Due in ${diffDays} day${diffDays === 1 ? "" : "s"}`,
    color: diffDays <= 3 ? (isDark ? "#FBBF24" : "#D97706") : isDark ? "#9CA3AF" : "#6B7280",
  };
};

export default function LibraryScreen() {
  const { colors, isDark } = useTheme();
  const [activeTab, setActiveTab] = useState<TabKey>("borrowed");

  const fetchOverview = useCallback(
    (signal: AbortSignal) => dashboardService.getLibraryOverview(signal),
    []
  );

  const { data, loading, refreshing, error, refresh, retry } =
    useFetchResource<LibraryOverviewData | null>(fetchOverview, {
      initialData: null,
      fallbackError: "Failed to load library records.",
    });

  const activeCirculations = useMemo<LibraryCirculationItem[]>(
    () => (Array.isArray(data?.activeCirculations) ? data.activeCirculations : []),
    [data]
  );

  const historyCirculations = useMemo<LibraryCirculationItem[]>(
    () => (Array.isArray(data?.historyCirculations) ? data.historyCirculations : []),
    [data]
  );

  const fines = useMemo<LibraryFineItem[]>(
    () => (Array.isArray(data?.fines) ? data.fines : []),
    [data]
  );

  const overdueCount = useMemo(
    () =>
      activeCirculations.filter((c) => {
        if (String(c.loan_status).toUpperCase() === "OVERDUE") return true;
        const diffDays = getCalendarDayDiff(c.due_date);
        return diffDays !== null && diffDays < 0;
      }).length,
    [activeCirculations]
  );

  const unpaidFines = useMemo(
    () =>
      fines.filter((f) => {
        const st = String(f.fine_status || "").toUpperCase();
        return st === "UNPAID" || st === "PARTIAL";
      }),
    [fines]
  );

  const unpaidFinesTotal = useMemo(() => {
    if (data?.noDues && data.noDues.unpaidFinesTotal !== undefined) {
      return parseNumericAmount(data.noDues.unpaidFinesTotal);
    }
    return unpaidFines.reduce((sum, f) => sum + parseNumericAmount(f.balance_amount), 0);
  }, [data?.noDues, unpaidFines]);

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.background }]}
      edges={["left", "right"]}
    >
      <ScreenHeader title="Library" loading={loading && !refreshing} />

      {Boolean(error) && Boolean(data) && <InlineErrorBanner message={error} onRetry={retry} />}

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
        {loading && !data ? (
          <LoadingState message="Loading library records..." />
        ) : error && !data ? (
          <ErrorState title="Failed to Load Library" message={error} onRetry={retry} />
        ) : (
          <>
            <LibrarySummaryCards
              member={data?.member}
              noDues={data?.noDues}
              activeCount={activeCirculations.length}
              historyCount={historyCirculations.length}
              overdueCount={overdueCount}
              unpaidFinesTotal={unpaidFinesTotal}
            />

            {/* Compact Unpaid Fines Alert Banner (shown on Active/History tabs to avoid duplicating Fines tab) */}
            {unpaidFines.length > 0 && activeTab !== "fines" && (
              <View
                style={[
                  styles.alertBanner,
                  {
                    backgroundColor: isDark ? "rgba(239, 68, 68, 0.08)" : "#FEF2F2",
                    borderColor: isDark ? "rgba(239, 68, 68, 0.35)" : "#FECACA",
                  },
                ]}
              >
                <View style={styles.alertHeader}>
                  <Ionicons
                    name="warning-outline"
                    size={20}
                    color={isDark ? "#F87171" : "#DC2626"}
                  />
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[
                        styles.alertTitle,
                        { color: isDark ? "#FCA5A5" : "#B91C1C" },
                      ]}
                    >
                      Pending Book Problems & Fines ({unpaidFines.length})
                    </Text>
                    <Text style={[styles.alertSub, { color: colors.textSecondary }]}>
                      ₹{formatLibraryCurrency(unpaidFinesTotal)} due. Ask your parent/guardian to
                      settle pending dues via the Parent Portal or at the school office.
                    </Text>
                  </View>
                </View>

                <TouchableOpacity
                  style={[
                    styles.alertActionBtn,
                    {
                      backgroundColor: isDark ? "rgba(239, 68, 68, 0.2)" : "#FEE2E2",
                      borderColor: isDark ? "rgba(239, 68, 68, 0.45)" : "#FCA5A5",
                    },
                  ]}
                  onPress={() => setActiveTab("fines")}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.alertActionText,
                      { color: isDark ? "#FCA5A5" : "#B91C1C" },
                    ]}
                  >
                    View Fines ({unpaidFines.length})
                  </Text>
                  <Ionicons
                    name="arrow-forward"
                    size={14}
                    color={isDark ? "#FCA5A5" : "#B91C1C"}
                  />
                </TouchableOpacity>
              </View>
            )}

            {/* 3-Tab Segmented Control */}
            <View
              style={[
                styles.segmentBar,
                { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
              ]}
            >
              {(
                [
                  { key: "borrowed", label: `Borrowed (${activeCirculations.length})` },
                  { key: "history", label: `History (${historyCirculations.length})` },
                  { key: "fines", label: `Fines (${fines.length})` },
                ] as { key: TabKey; label: string }[]
              ).map((tab) => {
                const isActive = activeTab === tab.key;
                return (
                  <TouchableOpacity
                    key={tab.key}
                    style={[
                      styles.segmentBtn,
                      isActive && {
                        backgroundColor: colors.cardBg,
                        shadowColor: "#000",
                        shadowOpacity: isDark ? 0.25 : 0.08,
                        shadowRadius: 4,
                        shadowOffset: { width: 0, height: 1 },
                        elevation: 2,
                      },
                    ]}
                    onPress={() => setActiveTab(tab.key)}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.segmentText,
                        {
                          color: isActive ? colors.primary : colors.textSecondary,
                          fontWeight: isActive ? "700" : "600",
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {tab.label}
                    </Text>
                    {tab.key === "fines" && unpaidFines.length > 0 && (
                      <View style={styles.tabAlertDot} />
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Tab 1: Currently Borrowed */}
            {activeTab === "borrowed" && (
              <View style={styles.listSection}>
                {activeCirculations.length === 0 ? (
                  <EmptyState
                    icon="book-outline"
                    title="No Borrowed Books"
                    subtitle="You do not have any library books currently issued."
                  />
                ) : (
                  activeCirculations.map((item, idx) => {
                    const statusMeta = getLoanStatusMeta(item.loan_status, isDark);
                    const dueHelper = getDueHelper(item.due_date, item.loan_status, isDark);
                    return (
                      <View
                        key={item.id ?? idx}
                        style={[
                          styles.itemCard,
                          { backgroundColor: colors.cardBg, borderColor: colors.border },
                        ]}
                      >
                        <View style={styles.itemHeaderRow}>
                          <Text
                            style={[styles.loanRefText, { color: colors.textMuted }]}
                            numberOfLines={1}
                          >
                            {item.library_name || "School Library"}
                            {item.loan_no ? ` • ${item.loan_no}` : ""}
                          </Text>
                          <View style={[styles.pillBadge, { backgroundColor: statusMeta.bg }]}>
                            <Text style={[styles.pillBadgeText, { color: statusMeta.color }]}>
                              {statusMeta.label}
                            </Text>
                          </View>
                        </View>

                        <Text style={[styles.bookTitle, { color: colors.textPrimary }]}>
                          {item.book_title || "Untitled Book"}
                        </Text>
                        <Text style={[styles.metaLine, { color: colors.primary }]}>
                          Accession: {item.accession_no || "-"}
                          {item.isbn ? `  •  ISBN: ${item.isbn}` : ""}
                        </Text>

                        <View style={[styles.dateRow, { borderTopColor: colors.border }]}>
                          <View style={styles.dateBlock}>
                            <Text style={[styles.dateLabel, { color: colors.textMuted }]}>
                              ISSUED ON
                            </Text>
                            <Text style={[styles.dateValue, { color: colors.textPrimary }]}>
                              {formatDate(item.issue_date || item.issued_at)}
                            </Text>
                          </View>
                          <View style={[styles.dateBlock, { alignItems: "flex-end" }]}>
                            <Text style={[styles.dateLabel, { color: colors.textMuted }]}>
                              DUE DATE
                            </Text>
                            <Text style={[styles.dateValue, { color: colors.textPrimary }]}>
                              {formatDate(item.due_date)}
                            </Text>
                            {dueHelper && (
                              <Text style={[styles.dueHelperText, { color: dueHelper.color }]}>
                                {dueHelper.text}
                              </Text>
                            )}
                          </View>
                        </View>
                      </View>
                    );
                  })
                )}
              </View>
            )}

            {/* Tab 2: Past Borrowed History */}
            {activeTab === "history" && (
              <View style={styles.listSection}>
                {historyCirculations.length === 0 ? (
                  <EmptyState
                    icon="time-outline"
                    title="No Past History"
                    subtitle="Your returned library books will appear here."
                  />
                ) : (
                  historyCirculations.map((item, idx) => {
                    const statusMeta = getLoanStatusMeta(item.loan_status, isDark);
                    const condMeta = getConditionMeta(item.return_condition, isDark);
                    const fineAmt = parseNumericAmount(item.fine_amount);

                    return (
                      <View
                        key={item.id ?? idx}
                        style={[
                          styles.itemCard,
                          { backgroundColor: colors.cardBg, borderColor: colors.border },
                        ]}
                      >
                        <View style={styles.itemHeaderRow}>
                          <View style={[styles.pillBadge, { backgroundColor: statusMeta.bg }]}>
                            <Text style={[styles.pillBadgeText, { color: statusMeta.color }]}>
                              {statusMeta.label}
                            </Text>
                          </View>
                          {condMeta && (
                            <View style={[styles.pillBadge, { backgroundColor: condMeta.bg }]}>
                              <Text style={[styles.pillBadgeText, { color: condMeta.color }]}>
                                {condMeta.label}
                              </Text>
                            </View>
                          )}
                        </View>

                        <Text style={[styles.bookTitle, { color: colors.textPrimary }]}>
                          {item.book_title || "Untitled Book"}
                        </Text>
                        <Text style={[styles.metaLine, { color: colors.primary }]}>
                          Accession: {item.accession_no || "-"}
                          {item.loan_no ? `  •  ${item.loan_no}` : ""}
                        </Text>

                        <View style={[styles.dateRow, { borderTopColor: colors.border }]}>
                          <View style={styles.dateBlock}>
                            <Text style={[styles.dateLabel, { color: colors.textMuted }]}>
                              ISSUED ON
                            </Text>
                            <Text style={[styles.dateValue, { color: colors.textPrimary }]}>
                              {formatDate(item.issue_date || item.issued_at)}
                            </Text>
                          </View>
                          <View style={[styles.dateBlock, { alignItems: "flex-end" }]}>
                            <Text style={[styles.dateLabel, { color: colors.textMuted }]}>
                              RETURNED ON
                            </Text>
                            <Text style={[styles.dateValue, { color: colors.textPrimary }]}>
                              {formatDate(item.return_date || item.returned_at)}
                            </Text>
                          </View>
                        </View>

                        {!!item.remarks && (
                          <View
                            style={[
                              styles.remarkBox,
                              {
                                backgroundColor: colors.surfaceSubtle,
                                borderColor: colors.border,
                              },
                            ]}
                          >
                            <Ionicons
                              name="document-text-outline"
                              size={14}
                              color={colors.textSecondary}
                              style={{ marginTop: 1 }}
                            />
                            <Text style={[styles.remarkText, { color: colors.textPrimary }]}>
                              {item.remarks}
                            </Text>
                          </View>
                        )}

                        {fineAmt > 0 && (
                          <Text
                            style={[
                              styles.historyFineText,
                              { color: isDark ? "#F87171" : "#DC2626" },
                            ]}
                          >
                            Fine Assessed: ₹{formatLibraryCurrency(fineAmt)}
                          </Text>
                        )}
                      </View>
                    );
                  })
                )}
              </View>
            )}

            {/* Tab 3: All Damages & Fines */}
            {activeTab === "fines" && (
              <View style={styles.listSection}>
                {fines.length === 0 ? (
                  <EmptyState
                    icon="checkmark-circle-outline"
                    title="No Damages or Fines"
                    subtitle="You have no book damage, lost book, or overdue fine records."
                  />
                ) : (
                  <>
                    {fines.map((fine, idx) => (
                      <FineCard key={fine.id ?? idx} fine={fine} />
                    ))}
                    {unpaidFines.length > 0 && (
                      <View
                        style={[
                          styles.infoFooter,
                          {
                            backgroundColor: colors.surfaceSubtle,
                            borderColor: colors.border,
                          },
                        ]}
                      >
                        <Ionicons
                          name="information-circle-outline"
                          size={18}
                          color={colors.primary}
                        />
                        <Text style={[styles.infoFooterText, { color: colors.textSecondary }]}>
                          Online fine payment is available from the Parent Portal or directly at the
                          school office.
                        </Text>
                      </View>
                    )}
                  </>
                )}
              </View>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 32,
  },
  alertBanner: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    marginBottom: 16,
    gap: 10,
  },
  alertHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  alertTitle: {
    fontSize: 14,
    fontWeight: "800",
  },
  alertSub: {
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  alertActionBtn: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  alertActionText: {
    fontSize: 12,
    fontWeight: "700",
  },
  segmentBar: {
    flexDirection: "row",
    padding: 4,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 14,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 9,
    paddingHorizontal: 6,
    borderRadius: 9,
    gap: 5,
  },
  segmentText: {
    fontSize: 12.5,
  },
  tabAlertDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: "#EF4444",
  },
  listSection: {
    gap: 12,
  },
  itemCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
  },
  itemHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 8,
  },
  loanRefText: {
    fontSize: 11.5,
    fontWeight: "600",
    flex: 1,
  },
  pillBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 20,
  },
  pillBadgeText: {
    fontSize: 11,
    fontWeight: "700",
  },
  bookTitle: {
    fontSize: 15.5,
    fontWeight: "700",
    lineHeight: 21,
  },
  metaLine: {
    fontSize: 12.5,
    fontWeight: "600",
    marginTop: 3,
  },
  dateRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  dateBlock: {
    flex: 1,
  },
  dateLabel: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  dateValue: {
    fontSize: 13,
    fontWeight: "700",
  },
  dueHelperText: {
    fontSize: 11.5,
    fontWeight: "700",
    marginTop: 2,
  },
  remarkBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 7,
    marginTop: 10,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  remarkText: {
    fontSize: 12.5,
    lineHeight: 18,
    flex: 1,
  },
  historyFineText: {
    fontSize: 12.5,
    fontWeight: "700",
    marginTop: 8,
  },
  infoFooter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  infoFooterText: {
    fontSize: 12,
    lineHeight: 17,
    flex: 1,
  },
});
