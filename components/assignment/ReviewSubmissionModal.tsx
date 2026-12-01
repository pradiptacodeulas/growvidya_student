import React from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../context/ThemeContext";
import {
  AssignmentQuestion,
  StructuredAnswerPayload,
} from "../../services/assignmentService";
import {
  getOptionLetter,
  normalizeAnswer,
} from "../../utils/assignmentHelpers";
import { AppBottomSheet } from "../common/AppBottomSheet";

interface ReviewSubmissionModalProps {
  visible: boolean;
  submitting: boolean;
  questions: AssignmentQuestion[];
  answers: Record<string, StructuredAnswerPayload>;
  answeredCount: number;
  handwrittenCount: number;
  unansweredNumbers: number[];
  onClose: () => void;
  onConfirmSubmit: () => void;
}

const getTrueFalseBadgeLetter = (answerText?: string | null): string =>
  String(answerText ?? "").trim().toLowerCase().startsWith("f") ? "F" : "T";

function ReviewSubmissionModalComponent({
  visible,
  submitting,
  questions,
  answers,
  answeredCount,
  handwrittenCount,
  unansweredNumbers,
  onClose,
  onConfirmSubmit,
}: ReviewSubmissionModalProps) {
  const { colors, isDark } = useTheme();

  const headerElement = (
    <View style={styles.reviewHeader}>
      <View style={styles.reviewHeaderLeft}>
        <Ionicons name="clipboard-outline" size={20} color={colors.primary} />
        <Text style={[styles.reviewTitle, { color: colors.textPrimary }]}>
          Review Your Answers
        </Text>
      </View>
      <TouchableOpacity
        onPress={() => !submitting && onClose()}
        disabled={submitting}
        hitSlop={8}
      >
        <Ionicons
          name="close-circle-outline"
          size={26}
          color={colors.textMuted}
        />
      </TouchableOpacity>
    </View>
  );

  const footerElement = (
    <View style={styles.reviewFooter}>
      <TouchableOpacity
        style={[
          styles.reviewCancelBtn,
          {
            backgroundColor: colors.surfaceSubtle,
            borderColor: colors.border,
          },
        ]}
        onPress={onClose}
        disabled={submitting}
      >
        <Text style={[styles.reviewCancelText, { color: colors.textPrimary }]}>
          Cancel
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={[
          styles.reviewConfirmBtn,
          { backgroundColor: "#10B981", opacity: submitting ? 0.7 : 1 },
        ]}
        onPress={onConfirmSubmit}
        disabled={submitting}
      >
        {submitting ? (
          <ActivityIndicator size="small" color="#FFFFFF" />
        ) : (
          <>
            <Ionicons name="send" size={15} color="#FFFFFF" />
            <Text style={styles.reviewConfirmText}>Confirm & Submit</Text>
          </>
        )}
      </TouchableOpacity>
    </View>
  );

  return (
    <AppBottomSheet
      visible={visible}
      onClose={onClose}
      enableDismiss={!submitting}
      header={headerElement}
      footer={footerElement}
    >
      {visible ? (
        <>
          <View style={styles.reviewStatsRow}>
            <View
              style={[
                styles.reviewStatPill,
                {
                  backgroundColor: isDark
                    ? "rgba(16, 185, 129, 0.16)"
                    : "#ECFDF5",
                },
              ]}
            >
              <Text
                style={[
                  styles.statPillText,
                  { color: isDark ? "#34D399" : "#059669" },
                ]}
              >
                Answered: {answeredCount} / {questions.length}
              </Text>
            </View>
            {handwrittenCount > 0 && (
              <View
                style={[
                  styles.reviewStatPill,
                  {
                    backgroundColor: isDark
                      ? "rgba(6, 182, 212, 0.16)"
                      : "#ECFEFF",
                  },
                ]}
              >
                <Text
                  style={[
                    styles.statPillText,
                    { color: isDark ? "#22D3EE" : "#0891B2" },
                  ]}
                >
                  Handwritten: {handwrittenCount}
                </Text>
              </View>
            )}
          </View>

          {unansweredNumbers.length > 0 && (
            <View
              style={[
                styles.unansweredWarning,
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
              <Ionicons name="warning-outline" size={18} color="#F59E0B" />
              <Text
                style={[
                  styles.unansweredWarningText,
                  { color: isDark ? "#FCD34D" : "#92400E" },
                ]}
              >
                Unanswered ({unansweredNumbers.length}):{" "}
                {unansweredNumbers.map((num) => `Q${num}`).join(", ")}. You can
                go back to finish or submit as-is.
              </Text>
            </View>
          )}

          <View style={styles.reviewList}>
            {questions.map((q, idx) => {
              const qAns = normalizeAnswer(answers[String(q.id)]);
              const qType = String(q.question_type || "MCQ").toUpperCase();
              const isHandwrittenMode = qAns.answer_mode === "HANDWRITTEN";
              const attachmentCount = qAns.attachments?.length ?? 0;

              let answered = false;
              let summaryText = "Unanswered";

              if (isHandwrittenMode) {
                if (attachmentCount > 0) {
                  answered = true;
                  summaryText = `Handwritten — ${attachmentCount} page${
                    attachmentCount === 1 ? "" : "s"
                  }`;
                }
              } else if (qType === "SHORT_ANSWER" || qType === "LONG_ANSWER") {
                const trimmedText = String(qAns.answer_text || "").trim();
                if (trimmedText.length > 0) {
                  answered = true;
                  summaryText = `Online — ${trimmedText}`;
                }
              } else {
                const selectedIdx = (q.options || []).findIndex(
                  (o) =>
                    qAns.selected_answer_id != null &&
                    Number(o.id) === Number(qAns.selected_answer_id)
                );
                const selectedOpt =
                  selectedIdx >= 0 ? q.options[selectedIdx] : null;
                if (selectedOpt) {
                  answered = true;
                  const prefix =
                    qType === "TRUE_FALSE"
                      ? getTrueFalseBadgeLetter(selectedOpt.answer)
                      : `Option ${getOptionLetter(selectedIdx)}`;
                  summaryText = `Online — ${prefix}: ${selectedOpt.answer}`;
                }
              }

              return (
                <View
                  key={String(q.id)}
                  style={[
                    styles.reviewItem,
                    {
                      backgroundColor: colors.surfaceSubtle,
                      borderColor: answered ? colors.border : "#F59E0B",
                    },
                  ]}
                >
                  <View style={styles.reviewItemTop}>
                    <Text
                      style={[
                        styles.reviewItemQ,
                        { color: colors.textPrimary },
                      ]}
                      numberOfLines={1}
                    >
                      Q{idx + 1}: {q.question}
                    </Text>
                    <Ionicons
                      name={
                        answered ? "checkmark-circle" : "alert-circle-outline"
                      }
                      size={16}
                      color={answered ? "#10B981" : "#F59E0B"}
                    />
                  </View>
                  <Text
                    style={[
                      styles.reviewItemSummary,
                      {
                        color: answered
                          ? colors.primary
                          : isDark
                          ? "#FBBF24"
                          : "#D97706",
                      },
                    ]}
                    numberOfLines={2}
                  >
                    {summaryText}
                  </Text>
                </View>
              );
            })}
          </View>
        </>
      ) : null}
    </AppBottomSheet>
  );
}

export const ReviewSubmissionModal = React.memo(ReviewSubmissionModalComponent);

const styles = StyleSheet.create({
  reviewHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  reviewHeaderLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  reviewTitle: {
    fontSize: 16.5,
    fontWeight: "700",
  },
  reviewStatsRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 10,
  },
  reviewStatPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  statPillText: {
    fontSize: 12,
    fontWeight: "700",
  },
  unansweredWarning: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    marginBottom: 12,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  unansweredWarningText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 18,
    fontWeight: "600",
  },
  reviewList: {
    marginBottom: 4,
  },
  reviewItem: {
    padding: 11,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 8,
    gap: 4,
  },
  reviewItemTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  reviewItemQ: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: "700",
  },
  reviewItemSummary: {
    fontSize: 12.5,
    fontWeight: "600",
  },
  reviewFooter: {
    flexDirection: "row",
    gap: 10,
  },
  reviewCancelBtn: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1,
  },
  reviewCancelText: {
    fontSize: 14,
    fontWeight: "700",
  },
  reviewConfirmBtn: {
    flex: 1.5,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    paddingVertical: 13,
    borderRadius: 12,
  },
  reviewConfirmText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
  },
});

export default ReviewSubmissionModal;
