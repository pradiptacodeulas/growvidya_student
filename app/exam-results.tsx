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

const getSubjectBreakdown = (sub: any): { label: string; value: string | number }[] => {
  const chips: { label: string; value: string | number }[] = [];
  const seenLabels = new Set<string>();

  const isValidPrimitive = (val: unknown): val is string | number =>
    (typeof val === "string" && val.trim() !== "") ||
    (typeof val === "number" && Number.isFinite(val));

  if (isValidPrimitive(sub.practical)) {
    chips.push({ label: "Practical", value: sub.practical });
    seenLabels.add("practical");
  }
  if (isValidPrimitive(sub.assessment)) {
    chips.push({ label: "Assessment", value: sub.assessment });
    seenLabels.add("assessment");
  }
  if (isValidPrimitive(sub.theory)) {
    chips.push({ label: "Theory", value: sub.theory });
    seenLabels.add("theory");
  }

  if (sub.marks_by_type && typeof sub.marks_by_type === "object" && !Array.isArray(sub.marks_by_type)) {
    Object.entries(sub.marks_by_type).forEach(([typeName, val]) => {
      const cleanName = String(typeName || "").trim();
      if (!cleanName || !isValidPrimitive(val)) return;
      const lower = cleanName.toLowerCase();
      if (seenLabels.has(lower)) return;
      seenLabels.add(lower);
      chips.push({ label: cleanName, value: val });
    });
  }

  return chips;
};

export default function ExamResultsScreen() {
  const { colors, isDark } = useTheme();

  const fetchResults = useCallback(async (signal: AbortSignal) => {
    const list = await dashboardService.getExamResults(signal);
    return Array.isArray(list) ? list : [];
  }, []);

  const { data: exams, loading, refreshing, error, refresh, retry } = useFetchResource<any[]>(
    fetchResults,
    {
      initialData: [],
      fallbackError: "Failed to load exam results.",
    }
  );

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.background }]}
      edges={["left", "right"]}
    >
      <ScreenHeader title="Exam Results" loading={loading && !refreshing} />

      {Boolean(error) && exams.length > 0 && <InlineErrorBanner message={error} onRetry={retry} />}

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
        {loading && exams.length === 0 ? (
          <LoadingState message="Loading examination results..." />
        ) : error && exams.length === 0 ? (
          <ErrorState
            title="Failed to Load Exam Results"
            message={error}
            onRetry={retry}
          />
        ) : exams.length === 0 ? (
          <EmptyState
            icon="ribbon-outline"
            title="No Exam Results Published"
            subtitle="Exam marksheets will appear here once published."
          />
        ) : (
          exams.map((exam, eIdx) => {
            const subjects: any[] = Array.isArray(exam.subjects)
              ? exam.subjects
              : Array.isArray(exam.marks)
              ? exam.marks
              : [];

            const overallGrade = String(exam.overallGrade || exam.grade || "").trim();
            const hasValidOverallGrade = Boolean(overallGrade && overallGrade !== "-");

            const classLabel = String(exam.class_name || "").trim();
            const sessionLabel = String(exam.academic_year || "").trim();
            const metaParts = [
              sessionLabel ? `Session: ${sessionLabel}` : "",
              classLabel ? `Class: ${classLabel}` : "",
            ].filter(Boolean);

            const hasPercentage = String(exam.percentage ?? "").trim() !== "";
            const hasTotals =
              exam.totalMarks !== undefined &&
              exam.totalMarks !== null &&
              Number(exam.totalMarks) > 0;

            return (
              <View
                key={exam.exam_result_id ?? exam.id ?? eIdx}
                style={[
                  styles.examCard,
                  { backgroundColor: colors.cardBg, borderColor: colors.border },
                ]}
              >
                <View style={[styles.examHeader, { borderBottomColor: colors.border }]}>
                  <View style={{ flex: 1, marginRight: 10 }}>
                    <Text style={[styles.examTitle, { color: colors.textPrimary }]}>
                      {exam.exam_name || exam.name || `Examination ${eIdx + 1}`}
                    </Text>
                    {metaParts.length > 0 ? (
                      <Text style={[styles.examMeta, { color: colors.textMuted }]}>
                        {metaParts.join(" • ")}
                      </Text>
                    ) : null}
                  </View>
                  <View style={styles.badgeGroup}>
                    {hasPercentage && (
                      <View style={[styles.badge, { backgroundColor: colors.primaryLight }]}>
                        <Text style={[styles.badgeText, { color: colors.primary }]}>
                          {exam.percentage}%
                        </Text>
                      </View>
                    )}
                    {overallGrade ? (
                      <View
                        style={[
                          styles.badge,
                          {
                            backgroundColor: hasValidOverallGrade
                              ? isDark
                                ? "rgba(16, 185, 129, 0.2)"
                                : "#10B98120"
                              : colors.surfaceSubtle,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.badgeText,
                            {
                              color: hasValidOverallGrade ? "#10B981" : colors.textMuted,
                            },
                          ]}
                        >
                          {overallGrade}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </View>

                {/* Overall Marks Summary Strip */}
                {hasTotals && (
                  <View
                    style={[
                      styles.overallStrip,
                      {
                        backgroundColor: colors.surfaceSubtle,
                        borderBottomColor: colors.border,
                      },
                    ]}
                  >
                    <View style={styles.overallStripItem}>
                      <Ionicons name="stats-chart-outline" size={14} color={colors.primary} />
                      <Text style={[styles.overallStripLabel, { color: colors.textSecondary }]}>
                        Total Marks:
                      </Text>
                      <Text style={[styles.overallStripValue, { color: colors.textPrimary }]}>
                        {exam.obtainedMarks ?? 0} / {exam.totalMarks}
                      </Text>
                    </View>
                    <Text style={[styles.overallStripCount, { color: colors.textMuted }]}>
                      {subjects.length} {subjects.length === 1 ? "Subject" : "Subjects"}
                    </Text>
                  </View>
                )}

                {subjects.map((sub, sIdx) => {
                  const obtained =
                    sub.obtained ?? sub.marks_obtained ?? sub.obtained_marks ?? sub.marks ?? 0;
                  const obtainedStr = String(obtained ?? "").trim();
                  const numObtained = Number(obtainedStr);
                  const isNumericObtained = obtainedStr !== "" && Number.isFinite(numObtained);
                  const isAbsentOrFailText = /^(ab|abs|absent|f|fail)$/i.test(obtainedStr);

                  const fullMarks = sub.full_marks ?? sub.max_marks ?? 0;
                  const subGrade = String(sub.grade_name || sub.grade || "").trim();
                  const hasValidSubGrade = Boolean(subGrade && subGrade !== "-");

                  const passMarksStr = String(sub.pass_marks ?? "").trim();
                  const numPassMarks = Number(passMarksStr);
                  const hasPassMarks = passMarksStr !== "" && Number.isFinite(numPassMarks);

                  let obtainedColor = colors.textPrimary;
                  if (!isNumericObtained) {
                    obtainedColor = isAbsentOrFailText ? "#EF4444" : colors.textMuted;
                  } else if (hasPassMarks) {
                    obtainedColor = numObtained < numPassMarks ? "#EF4444" : "#10B981";
                  }

                  const breakdown = getSubjectBreakdown(sub);

                  return (
                    <View
                      key={sub.subject_id ?? sub.id ?? sIdx}
                      style={[
                        styles.subjectContainer,
                        sIdx < subjects.length - 1 && {
                          borderBottomWidth: 1,
                          borderBottomColor: colors.border,
                        },
                      ]}
                    >
                      <View style={styles.subjectRow}>
                        <Text
                          style={[styles.subjectName, { color: colors.textPrimary }]}
                          numberOfLines={2}
                        >
                          {sub.subject_name || sub.subject || sub.name || `Subject ${sIdx + 1}`}
                        </Text>

                        <View style={styles.marksWrap}>
                          <Text style={[styles.obtainedText, { color: obtainedColor }]}>
                            {obtained}
                          </Text>
                          {Number(fullMarks) > 0 && (
                            <Text style={[styles.fullMarksText, { color: colors.textMuted }]}>
                              {" "}
                              / {fullMarks}
                            </Text>
                          )}
                        </View>

                        {subGrade ? (
                          <View
                            style={[
                              styles.subGradeBadge,
                              {
                                backgroundColor: hasValidSubGrade
                                  ? colors.primaryLight
                                  : colors.surfaceSubtle,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.gradeText,
                                {
                                  color: hasValidSubGrade ? colors.primary : colors.textMuted,
                                },
                              ]}
                            >
                              {subGrade}
                            </Text>
                          </View>
                        ) : null}
                      </View>

                      {breakdown.length > 0 && (
                        <View style={styles.breakdownRow}>
                          {breakdown.map((b) => (
                            <View
                              key={b.label}
                              style={[
                                styles.breakdownChip,
                                {
                                  backgroundColor: colors.surfaceSubtle,
                                  borderColor: colors.border,
                                },
                              ]}
                            >
                              <Text
                                style={[styles.breakdownLabel, { color: colors.textMuted }]}
                              >
                                {b.label}:
                              </Text>
                              <Text
                                style={[styles.breakdownValue, { color: colors.primary }]}
                              >
                                {b.value}
                              </Text>
                            </View>
                          ))}
                        </View>
                      )}
                    </View>
                  );
                })}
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
  examCard: {
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 16,
    overflow: "hidden",
  },
  examHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 14,
    borderBottomWidth: 1,
  },
  examTitle: { fontSize: 15.5, fontWeight: "700" },
  examMeta: { fontSize: 12, marginTop: 3 },
  badgeGroup: { flexDirection: "row", gap: 6, alignItems: "center" },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  badgeText: { fontSize: 12, fontWeight: "700" },
  overallStrip: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderBottomWidth: 1,
  },
  overallStripItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  overallStripLabel: { fontSize: 12, fontWeight: "600" },
  overallStripValue: { fontSize: 13, fontWeight: "800" },
  overallStripCount: { fontSize: 11.5, fontWeight: "600" },
  subjectContainer: {
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  subjectRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  subjectName: { flex: 1, fontSize: 14, fontWeight: "600" },
  marksWrap: {
    flexDirection: "row",
    alignItems: "baseline",
  },
  obtainedText: { fontSize: 14, fontWeight: "800" },
  fullMarksText: { fontSize: 12.5, fontWeight: "600" },
  subGradeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    minWidth: 32,
    alignItems: "center",
  },
  gradeText: { fontSize: 12, fontWeight: "700" },
  breakdownRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 8,
  },
  breakdownChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 7,
    borderWidth: 1,
  },
  breakdownLabel: { fontSize: 11, fontWeight: "600" },
  breakdownValue: { fontSize: 11.5, fontWeight: "700" },
});
