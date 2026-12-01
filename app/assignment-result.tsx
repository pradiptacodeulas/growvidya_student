import React, { useEffect, useState, useCallback, useRef } from "react";
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTheme } from "../context/ThemeContext";
import { useAuth } from "../context/AuthContext";
import {
  assignmentService,
  AssignmentResultData,
  formatAssignmentDateTime,
  isDueDateExpiredLocal,
} from "../services/assignmentService";
import { ScreenHeader } from "../components/common/ScreenHeader";
import { ImageLightboxModal } from "../components/common/ImageLightboxModal";
import { ResultQuestionCard } from "../components/assignment/ResultQuestionCard";

const getSingleParam = (value?: string | string[]): string => {
  const first = Array.isArray(value) ? value[0] : value;
  return first != null ? String(first).trim() : "";
};

const toFiniteNumber = (val: unknown): number | null => {
  if (val === null || val === undefined) return null;
  if (typeof val === "string" && val.trim() === "") return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
};

const toOptionalBoolean = (val: unknown): boolean | null => {
  if (val === true || val === 1) return true;
  if (val === false || val === 0) return false;
  if (typeof val === "string") {
    const trimmed = val.trim().toLowerCase();
    if (trimmed === "1" || trimmed === "true") return true;
    if (trimmed === "0" || trimmed === "false") return false;
  }
  return null;
};

export default function AssignmentResultScreen() {
  const { colors, isDark } = useTheme();
  const router = useRouter();
  const { token } = useAuth();

  const params = useLocalSearchParams<{
    id?: string | string[];
    title?: string | string[];
  }>();
  const assignmentId = getSingleParam(params.id);
  const paramTitle = getSingleParam(params.title);

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [data, setData] = useState<AssignmentResultData | null>(null);
  const [previewImage, setPreviewImage] = useState<{
    url: string;
    title: string;
  } | null>(null);

  const isMountedRef = useRef(true);
  const loadControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      loadControllerRef.current?.abort();
    };
  }, []);

  const loadResult = useCallback(async () => {
    loadControllerRef.current?.abort();

    if (!assignmentId) {
      if (!isMountedRef.current) return;
      setLoading(false);
      setErrorMsg("Invalid assignment ID.");
      return;
    }

    if (!token) {
      if (!isMountedRef.current) return;
      setLoading(false);
      setErrorMsg("Please sign in to view your assignment result.");
      return;
    }

    const controller = new AbortController();
    loadControllerRef.current = controller;

    setLoading(true);
    setErrorMsg("");
    setData(null);
    setPreviewImage(null);

    try {
      const res = await assignmentService.getAssignmentResult(
        assignmentId,
        controller.signal
      );
      if (
        !isMountedRef.current ||
        res.aborted ||
        controller.signal.aborted
      ) {
        return;
      }

      if (!res.success || !res.data) {
        setErrorMsg(res.error || "Failed to load assignment result.");
        return;
      }
      setData(res.data);
    } catch (err: any) {
      if (!isMountedRef.current || controller.signal.aborted) return;
      setErrorMsg(err?.message || "Failed to load assignment result.");
    } finally {
      if (isMountedRef.current && !controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [assignmentId, token]);

  useEffect(() => {
    if (!assignmentId) {
      setErrorMsg("Invalid assignment ID.");
      setLoading(false);
      return;
    }
    if (!token) {
      setLoading(false);
      return;
    }
    loadResult();
    return () => {
      loadControllerRef.current?.abort();
    };
  }, [token, assignmentId, loadResult]);

  const handlePreviewImage = useCallback(
    (img: { url: string; title: string }) => {
      if (!img?.url) return;
      try {
        router.push({
          pathname: "/image-viewer",
          params: {
            url: img.url,
            title: img.title || "Handwritten Answer",
          },
        });
      } catch {
        setPreviewImage(img);
      }
    },
    [router]
  );

  const assignment = data?.assignment;
  const attempt = data?.attempt ?? null;
  const questions = Array.isArray(data?.questions) ? data.questions : [];

  const attemptsUsed = Math.max(
    0,
    toFiniteNumber(data?.attemptsUsed) ?? (attempt ? 1 : 0)
  );
  const maxAttempts = Math.max(
    1,
    toFiniteNumber(data?.maxAttempts) ??
      toFiniteNumber(assignment?.max_attempts) ??
      1
  );

  const isExpired = assignment
    ? assignment.is_expired !== undefined
      ? Boolean(assignment.is_expired)
      : isDueDateExpiredLocal(assignment.due_date, assignment.end_time)
    : true;

  const canRetry =
    Boolean(attempt) &&
    attemptsUsed < maxAttempts &&
    !isExpired &&
    !assignment?.has_in_progress &&
    !assignment?.is_not_started;

  const isPendingEvaluation = Number(attempt?.evaluation_status) === 2;
  const isAutoSubmitted = Number(attempt?.is_auto_submitted) === 1;
  const isPassed: boolean | null = toOptionalBoolean(attempt?.is_passed);

  const correctCountNum = toFiniteNumber(attempt?.correct_answers);
  const totalCountNum =
    toFiniteNumber(attempt?.total_questions) ?? questions.length;
  const obtainedMarksNum = toFiniteNumber(attempt?.obtained_marks);
  const totalMarksNum =
    toFiniteNumber(attempt?.total_marks) ??
    toFiniteNumber(assignment?.total_marks);
  const scorePctNum = toFiniteNumber(attempt?.score_percentage);
  const passingMarksNum = toFiniteNumber(assignment?.passing_marks);

  const marksDisplay = isPendingEvaluation
    ? "Pending"
    : obtainedMarksNum != null && totalMarksNum != null
    ? `${obtainedMarksNum} / ${totalMarksNum}`
    : obtainedMarksNum != null
    ? String(obtainedMarksNum)
    : "—";

  const scoreDisplay = isPendingEvaluation
    ? "Pending"
    : scorePctNum != null
    ? `${scorePctNum.toFixed(2)}%`
    : "—";

  const hasExplicitPassingMarks =
    passingMarksNum != null && passingMarksNum > 0;
  const passingDisplay = hasExplicitPassingMarks
    ? `${passingMarksNum} M`
    : "Not set";

  const correctSummaryLabel = isPendingEvaluation
    ? correctCountNum != null && correctCountNum > 0
      ? `Auto-Graded Correct: ${correctCountNum} / ${totalCountNum} • Provisional (Pending Evaluation)`
      : "Score & Correct Count: Provisional (Pending Evaluation)"
    : correctCountNum != null
    ? `Correct Answers: ${correctCountNum} / ${totalCountNum}`
    : `Correct Answers: — / ${totalCountNum}`;

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.background }]}
      edges={["left", "right", "bottom"]}
    >
      <ScreenHeader
        title={assignment?.title || paramTitle || "Assignment Result"}
      />

      {loading ? (
        <View style={styles.stateContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={[styles.stateSubtitle, { color: colors.textSecondary }]}>
            Loading assignment result...
          </Text>
        </View>
      ) : errorMsg ? (
        <View style={styles.stateContainer}>
          <Ionicons name="alert-circle-outline" size={48} color="#EF4444" />
          <Text style={[styles.stateTitle, { color: colors.textPrimary }]}>
            Unable to Load Result
          </Text>
          <Text style={[styles.stateSubtitle, { color: colors.textSecondary }]}>
            {errorMsg}
          </Text>
          <View style={styles.stateBtnRow}>
            <TouchableOpacity
              style={[
                styles.secondaryBtn,
                { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
              ]}
              onPress={() => router.back()}
            >
              <Text style={[styles.secondaryBtnText, { color: colors.textPrimary }]}>
                Back
              </Text>
            </TouchableOpacity>
            {Boolean(assignmentId && token) && (
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
                onPress={() => loadResult()}
              >
                <Ionicons name="refresh" size={16} color="#FFFFFF" />
                <Text style={styles.primaryBtnText}>Retry</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      ) : !attempt ? (
        <View style={styles.stateContainer}>
          <View
            style={[styles.emptyCircle, { backgroundColor: colors.surfaceSubtle }]}
          >
            <Ionicons
              name="document-text-outline"
              size={38}
              color={colors.textMuted}
            />
          </View>
          <Text style={[styles.stateTitle, { color: colors.textPrimary }]}>
            No Completed Attempt Found Yet
          </Text>
          <Text style={[styles.stateSubtitle, { color: colors.textSecondary }]}>
            Complete and submit this assignment first to view your score and
            question breakdown.
          </Text>
          <TouchableOpacity
            style={[
              styles.primaryBtn,
              styles.soloBtnMargin,
              { backgroundColor: colors.primary },
            ]}
            onPress={() => router.back()}
          >
            <Ionicons name="arrow-back" size={16} color="#FFFFFF" />
            <Text style={styles.primaryBtnText}>Back to Assignments</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Result Summary Card */}
          <View
            style={[
              styles.summaryCard,
              { backgroundColor: colors.cardBg, borderColor: colors.border },
            ]}
          >
            {/* Top Pills */}
            <View style={styles.summaryPillsRow}>
              <View
                style={[styles.metaPill, { backgroundColor: colors.primaryLight }]}
              >
                <Text style={[styles.metaPillText, { color: colors.primary }]}>
                  Attempt #{attempt.attempt_number || attemptsUsed || 1} of{" "}
                  {maxAttempts}
                </Text>
              </View>

              {isAutoSubmitted && (
                <View
                  style={[
                    styles.metaPill,
                    {
                      backgroundColor: isDark
                        ? "rgba(6, 182, 212, 0.18)"
                        : "#ECFEFF",
                    },
                  ]}
                >
                  <Ionicons
                    name="stopwatch-outline"
                    size={12}
                    color={isDark ? "#22D3EE" : "#0891B2"}
                  />
                  <Text
                    style={[
                      styles.metaPillText,
                      { color: isDark ? "#22D3EE" : "#0891B2" },
                    ]}
                  >
                    Auto-Submitted
                  </Text>
                </View>
              )}

              {!isPendingEvaluation && isPassed !== null && (
                <View
                  style={[
                    styles.metaPill,
                    {
                      backgroundColor: isPassed
                        ? isDark
                          ? "rgba(16, 185, 129, 0.18)"
                          : "#ECFDF5"
                        : isDark
                        ? "rgba(239, 68, 68, 0.18)"
                        : "#FEF2F2",
                    },
                  ]}
                >
                  <Ionicons
                    name={isPassed ? "checkmark-circle" : "close-circle"}
                    size={13}
                    color={
                      isPassed
                        ? isDark
                          ? "#34D399"
                          : "#059669"
                        : isDark
                        ? "#F87171"
                        : "#DC2626"
                    }
                  />
                  <Text
                    style={[
                      styles.metaPillText,
                      {
                        color: isPassed
                          ? isDark
                            ? "#34D399"
                            : "#059669"
                          : isDark
                          ? "#F87171"
                          : "#DC2626",
                      },
                    ]}
                  >
                    {isPassed ? "Passed" : "Below Passing Marks"}
                  </Text>
                </View>
              )}
            </View>

            <Text style={[styles.summaryTitle, { color: colors.textPrimary }]}>
              {assignment?.title || "Assignment Result"}
            </Text>

            <View style={styles.submittedRow}>
              <Ionicons name="time-outline" size={13} color={colors.textMuted} />
              <Text style={[styles.submittedText, { color: colors.textSecondary }]}>
                Submitted:{" "}
                {formatAssignmentDateTime(
                  attempt.submitted_at || attempt.attempted_at
                )}
              </Text>
            </View>

            {/* Pending Teacher Evaluation Banner */}
            {isPendingEvaluation && (
              <View
                style={[
                  styles.pendingEvalBanner,
                  {
                    backgroundColor: isDark
                      ? "rgba(245, 158, 11, 0.16)"
                      : "#FFFBEB",
                    borderColor: isDark
                      ? "rgba(245, 158, 11, 0.4)"
                      : "#FDE68A",
                  },
                ]}
              >
                <Ionicons
                  name="hourglass-outline"
                  size={20}
                  color={isDark ? "#FBBF24" : "#D97706"}
                />
                <View style={styles.pendingEvalBodyWrap}>
                  <Text
                    style={[
                      styles.pendingEvalTitle,
                      { color: isDark ? "#FCD34D" : "#B45309" },
                    ]}
                  >
                    Pending Teacher Evaluation
                  </Text>
                  <Text
                    style={[
                      styles.pendingEvalBody,
                      { color: isDark ? "#FDE68A" : "#92400E" },
                    ]}
                  >
                    Your handwritten or descriptive answers are awaiting teacher
                    review. Final marks will update once graded.
                  </Text>
                </View>
              </View>
            )}

            {/* Metrics Grid */}
            <View
              style={[
                styles.metricsRow,
                {
                  backgroundColor: colors.surfaceSubtle,
                  borderColor: colors.border,
                },
              ]}
            >
              <View style={styles.metricCol}>
                <Text style={[styles.metricLabel, { color: colors.textMuted }]}>
                  Marks
                </Text>
                <Text
                  style={[
                    styles.metricValue,
                    {
                      color: isPendingEvaluation
                        ? isDark
                          ? "#FBBF24"
                          : "#D97706"
                        : colors.textPrimary,
                    },
                  ]}
                >
                  {marksDisplay}
                </Text>
              </View>

              <View
                style={[styles.metricDivider, { backgroundColor: colors.border }]}
              />

              <View style={styles.metricCol}>
                <Text style={[styles.metricLabel, { color: colors.textMuted }]}>
                  Score
                </Text>
                <Text
                  style={[
                    styles.metricValue,
                    {
                      color: isPendingEvaluation
                        ? isDark
                          ? "#FBBF24"
                          : "#D97706"
                        : colors.primary,
                    },
                  ]}
                >
                  {scoreDisplay}
                </Text>
              </View>

              <View
                style={[styles.metricDivider, { backgroundColor: colors.border }]}
              />

              <View style={styles.metricCol}>
                <Text style={[styles.metricLabel, { color: colors.textMuted }]}>
                  Passing
                </Text>
                <Text
                  style={[
                    styles.metricValue,
                    {
                      color: hasExplicitPassingMarks
                        ? colors.textPrimary
                        : colors.textMuted,
                    },
                  ]}
                >
                  {passingDisplay}
                </Text>
              </View>
            </View>

            <Text style={[styles.correctSummary, { color: colors.textSecondary }]}>
              {correctSummaryLabel}
            </Text>

            {canRetry && (
              <TouchableOpacity
                style={[styles.retryAttemptBtn, { backgroundColor: colors.primary }]}
                onPress={() =>
                  router.replace({
                    pathname: "/assignment-attempt",
                    params: {
                      id: assignmentId,
                      title: assignment?.title || "",
                    },
                  })
                }
                activeOpacity={0.85}
              >
                <Ionicons name="refresh" size={16} color="#FFFFFF" />
                <Text style={styles.retryAttemptBtnText}>
                  Retry Assignment ({maxAttempts - attemptsUsed} Left)
                </Text>
              </TouchableOpacity>
            )}
          </View>

          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
            Question Breakdown ({questions.length})
          </Text>

          {questions.map((q, qIdx) => (
            <ResultQuestionCard
              key={String(q.id)}
              question={q}
              index={qIdx}
              isPendingEvaluation={isPendingEvaluation}
              onPreviewImage={handlePreviewImage}
            />
          ))}

          <TouchableOpacity
            style={[
              styles.bottomBackBtn,
              { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
            ]}
            onPress={() => router.back()}
          >
            <Ionicons name="arrow-back" size={16} color={colors.textPrimary} />
            <Text style={[styles.bottomBackBtnText, { color: colors.textPrimary }]}>
              Back to Assignments
            </Text>
          </TouchableOpacity>
        </ScrollView>
      )}

      <ImageLightboxModal
        visible={Boolean(previewImage)}
        url={previewImage?.url}
        title={previewImage?.title}
        onClose={() => setPreviewImage(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  stateContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 28,
  },
  emptyCircle: {
    width: 74,
    height: 74,
    borderRadius: 37,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  stateTitle: {
    fontSize: 18,
    fontWeight: "700",
    textAlign: "center",
    marginTop: 6,
  },
  stateSubtitle: {
    fontSize: 13.5,
    textAlign: "center",
    marginTop: 8,
    lineHeight: 20,
  },
  stateBtnRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 18,
  },
  soloBtnMargin: {
    marginTop: 18,
  },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: 12,
  },
  primaryBtnText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
  },
  secondaryBtn: {
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
  },
  secondaryBtnText: {
    fontSize: 14,
    fontWeight: "600",
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 36,
  },
  summaryCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    marginBottom: 18,
  },
  summaryPillsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginBottom: 10,
  },
  metaPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  metaPillText: {
    fontSize: 11.5,
    fontWeight: "700",
  },
  summaryTitle: {
    fontSize: 18,
    fontWeight: "700",
    marginBottom: 6,
  },
  submittedRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginBottom: 12,
  },
  submittedText: {
    fontSize: 12.5,
  },
  pendingEvalBanner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 12,
  },
  pendingEvalBodyWrap: {
    flex: 1,
  },
  pendingEvalTitle: {
    fontSize: 13.5,
    fontWeight: "700",
    marginBottom: 2,
  },
  pendingEvalBody: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  metricsRow: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 12,
    marginBottom: 10,
  },
  metricCol: {
    flex: 1,
    alignItems: "center",
  },
  metricDivider: {
    width: 1,
    height: 30,
  },
  metricLabel: {
    fontSize: 11,
    fontWeight: "600",
    marginBottom: 3,
  },
  metricValue: {
    fontSize: 15.5,
    fontWeight: "800",
  },
  correctSummary: {
    fontSize: 12.5,
    fontWeight: "600",
    textAlign: "center",
  },
  retryAttemptBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    marginTop: 14,
    paddingVertical: 11,
    borderRadius: 12,
  },
  retryAttemptBtnText: {
    color: "#FFFFFF",
    fontSize: 13.5,
    fontWeight: "700",
  },
  sectionTitle: {
    fontSize: 16.5,
    fontWeight: "700",
    marginBottom: 12,
  },
  bottomBackBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 4,
  },
  bottomBackBtnText: {
    fontSize: 14,
    fontWeight: "700",
  },
});
