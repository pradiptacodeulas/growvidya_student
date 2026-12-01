import React, { useState } from "react";
import { Image, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../context/ThemeContext";
import { AssignmentQuestion } from "../../services/assignmentService";
import { getFileUrl } from "../../services/apiClient";
import {
  getOptionLetter,
  QUESTION_TYPE_LABELS,
} from "../../utils/assignmentHelpers";

interface ResultQuestionCardProps {
  question: AssignmentQuestion;
  index: number;
  isPendingEvaluation: boolean;
  onPreviewImage: (image: { url: string; title: string }) => void;
}

const toFiniteNumber = (val: unknown): number | null => {
  if (val === null || val === undefined) return null;
  if (typeof val === "string" && val.trim() === "") return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
};

const getTrueFalseBadgeLetter = (answerText?: string | null): string =>
  String(answerText ?? "").trim().toLowerCase().startsWith("f") ? "F" : "T";

function ResultQuestionCardComponent({
  question: q,
  index: qIdx,
  isPendingEvaluation,
  onPreviewImage,
}: ResultQuestionCardProps) {
  const { colors, isDark } = useTheme();
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const sub = q.studentSubmission;
  const qType = String(q.question_type || "MCQ").toUpperCase();
  const typeLabel = q.question_type_label || QUESTION_TYPE_LABELS[qType] || qType;
  const isWritten = qType === "SHORT_ANSWER" || qType === "LONG_ANSWER";
  const attachments = Array.isArray(sub?.attachments)
    ? sub.attachments.filter((p) => typeof p === "string" && p.trim().length > 0)
    : [];
  const isHandwritten =
    sub?.answer_mode === "HANDWRITTEN" || attachments.length > 0;

  const hasSelectedOption =
    sub?.selected_answer_id != null &&
    String(sub.selected_answer_id).trim() !== "";
  const hasTextAnswer = Boolean(
    sub?.answer_text && String(sub.answer_text).trim().length > 0
  );
  const hasAttachments = attachments.length > 0;
  const isAnswered = Boolean(sub) && (hasSelectedOption || hasTextAnswer || hasAttachments);

  const isQCorrect = Number(sub?.is_correct) === 1;
  const rawMaxMarks = toFiniteNumber(q.marks);
  const maxMarks = rawMaxMarks != null && rawMaxMarks >= 0 ? rawMaxMarks : 1;
  const rawAwardedMarks = toFiniteNumber(sub?.marks_awarded);
  const awardedMarks =
    rawAwardedMarks != null ? rawAwardedMarks : isQCorrect ? maxMarks : 0;

  let pillLabel = "Incorrect";
  let pillIcon: keyof typeof Ionicons.glyphMap = "close-circle";
  let pillColor = isDark ? "#F87171" : "#DC2626";
  let pillBg = isDark ? "rgba(239, 68, 68, 0.16)" : "#FEF2F2";

  if (!isAnswered) {
    pillLabel = "Unanswered";
    pillIcon = "remove-circle-outline";
    pillColor = isDark ? "#94A3B8" : "#64748B";
    pillBg = isDark ? "rgba(148, 163, 184, 0.16)" : "#F1F5F9";
  } else if (
    isPendingEvaluation &&
    (isHandwritten || isWritten) &&
    !isQCorrect &&
    awardedMarks <= 0
  ) {
    pillLabel = "Under Review";
    pillIcon = "hourglass-outline";
    pillColor = isDark ? "#FBBF24" : "#D97706";
    pillBg = isDark ? "rgba(245, 158, 11, 0.16)" : "#FFFBEB";
  } else if (isQCorrect || (maxMarks > 0 && awardedMarks >= maxMarks)) {
    pillLabel = "Correct";
    pillIcon = "checkmark-circle";
    pillColor = isDark ? "#34D399" : "#059669";
    pillBg = isDark ? "rgba(16, 185, 129, 0.16)" : "#ECFDF5";
  } else if (!isQCorrect && awardedMarks > 0 && awardedMarks < maxMarks) {
    pillLabel = "Partial";
    pillIcon = "star-half-outline";
    pillColor = isDark ? "#FBBF24" : "#D97706";
    pillBg = isDark ? "rgba(245, 158, 11, 0.16)" : "#FFFBEB";
  } else if (
    isWritten &&
    !q.correct_answer_text &&
    hasTextAnswer &&
    rawAwardedMarks == null
  ) {
    pillLabel = "Submitted";
    pillIcon = "checkmark-done-outline";
    pillColor = isDark ? "#60A5FA" : "#2563EB";
    pillBg = isDark ? "rgba(59, 130, 246, 0.16)" : "#EFF6FF";
  }

  return (
    <View
      style={[
        styles.questionCard,
        { backgroundColor: colors.cardBg, borderColor: colors.border },
      ]}
    >
      {/* Question Card Header */}
      <View style={styles.qHeaderTop}>
        <View style={styles.qHeaderLeft}>
          <View style={[styles.qNumBadge, { backgroundColor: colors.primary }]}>
            <Text style={styles.qNumText}>Q{qIdx + 1}</Text>
          </View>
          <View
            style={[
              styles.qTypeBadge,
              {
                backgroundColor: colors.surfaceSubtle,
                borderColor: colors.border,
              },
            ]}
          >
            <Text style={[styles.qTypeText, { color: colors.textSecondary }]}>
              {typeLabel}
            </Text>
          </View>
          {isHandwritten && (
            <View
              style={[
                styles.handwrittenBadge,
                {
                  backgroundColor: isDark ? "rgba(6, 182, 212, 0.16)" : "#ECFEFF",
                },
              ]}
            >
              <Ionicons
                name="camera-outline"
                size={12}
                color={isDark ? "#22D3EE" : "#0891B2"}
              />
              <Text
                style={[
                  styles.handwrittenBadgeText,
                  { color: isDark ? "#22D3EE" : "#0891B2" },
                ]}
              >
                Handwritten
              </Text>
            </View>
          )}
        </View>
      </View>

      <View style={styles.qHeaderStatusRow}>
        <View
          style={[
            styles.marksAwardedPill,
            {
              backgroundColor: colors.surfaceSubtle,
              borderColor: colors.border,
            },
          ]}
        >
          <Text style={[styles.marksAwardedText, { color: colors.textPrimary }]}>
            {awardedMarks} / {maxMarks} Marks
          </Text>
        </View>

        <View style={[styles.statusPill, { backgroundColor: pillBg }]}>
          <Ionicons name={pillIcon} size={14} color={pillColor} />
          <Text style={[styles.statusPillText, { color: pillColor }]}>
            {pillLabel}
          </Text>
        </View>
      </View>

      {/* Question Text */}
      <Text style={[styles.questionText, { color: colors.textPrimary }]}>
        {q.question}
      </Text>

      {/* Handwritten Attachments Gallery */}
      {attachments.length > 0 && (
        <View
          style={[
            styles.galleryBox,
            {
              backgroundColor: colors.surfaceSubtle,
              borderColor: colors.border,
            },
          ]}
        >
          <Text style={[styles.boxHeading, { color: colors.textSecondary }]}>
            Your Submitted Handwritten Pages ({attachments.length})
          </Text>
          <View style={styles.galleryGrid}>
            {attachments.map((imgPath, i) => {
              const fullUrl = getFileUrl(imgPath);
              const imgKey = `${imgPath}-${i}`;
              const hasFailed = !fullUrl || Boolean(failedImages[imgKey]);

              return (
                <TouchableOpacity
                  key={imgKey}
                  style={[styles.galleryItem, { borderColor: colors.border }]}
                  onPress={() => {
                    if (!fullUrl) return;
                    onPreviewImage({
                      url: fullUrl,
                      title: `Question #${qIdx + 1} — Page ${i + 1}`,
                    });
                  }}
                  disabled={!fullUrl}
                  activeOpacity={0.85}
                >
                  {hasFailed ? (
                    <View style={styles.galleryFallback}>
                      <Ionicons
                        name="image-outline"
                        size={24}
                        color="rgba(255, 255, 255, 0.65)"
                      />
                      <Text style={styles.galleryFallbackText}>
                        Image unavailable
                      </Text>
                    </View>
                  ) : (
                    <Image
                      source={{ uri: fullUrl }}
                      style={styles.galleryImg}
                      resizeMode="cover"
                      onError={() =>
                        setFailedImages((prev) => ({ ...prev, [imgKey]: true }))
                      }
                    />
                  )}
                  <View style={styles.pageTag}>
                    <Text style={styles.pageTagText}>Page {i + 1}</Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      )}

      {/* Answer Review Section */}
      {isWritten ? (
        <View style={styles.writtenWrap}>
          <View
            style={[
              styles.answerBox,
              {
                backgroundColor: colors.surfaceSubtle,
                borderColor: colors.border,
              },
            ]}
          >
            <Text style={[styles.boxHeading, { color: colors.textSecondary }]}>
              {isHandwritten ? "Your Handwritten Note" : "Your Answer"}
            </Text>
            <Text
              style={[
                styles.answerBody,
                {
                  color: hasTextAnswer ? colors.textPrimary : colors.textMuted,
                  fontStyle: hasTextAnswer ? "normal" : "italic",
                },
              ]}
            >
              {hasTextAnswer
                ? sub?.answer_text
                : attachments.length > 0
                ? "Submitted as handwritten photo(s) above."
                : "No answer submitted."}
            </Text>
          </View>

          {Boolean(q.correct_answer_text) && (
            <View
              style={[
                styles.answerBox,
                {
                  backgroundColor: isDark ? "rgba(16, 185, 129, 0.14)" : "#ECFDF5",
                  borderColor: isDark ? "rgba(16, 185, 129, 0.4)" : "#A7F3D0",
                },
              ]}
            >
              <Text
                style={[
                  styles.boxHeading,
                  { color: isDark ? "#34D399" : "#059669" },
                ]}
              >
                Expected / Reference Answer
              </Text>
              <Text style={[styles.answerBody, { color: colors.textPrimary }]}>
                {q.correct_answer_text}
              </Text>
            </View>
          )}
        </View>
      ) : (
        <>
          <View style={styles.optionsList}>
            {(q.options || []).map((opt, oIdx) => {
              const isActualCorrect = Number(opt.is_correct) === 1;
              const isStudentChoice =
                hasSelectedOption &&
                Number(sub?.selected_answer_id) === Number(opt.id);
              const isWrongSelection = isStudentChoice && !isActualCorrect;

              let bgColor = colors.surfaceSubtle;
              let borderColor = colors.border;
              let indicatorBg = "transparent";
              let indicatorBorder = colors.border;
              let labelColor = colors.textPrimary;

              if (isActualCorrect) {
                bgColor = isDark ? "rgba(16, 185, 129, 0.16)" : "#ECFDF5";
                borderColor = "#10B981";
                indicatorBg = "#10B981";
                indicatorBorder = "#10B981";
                labelColor = isDark ? "#6EE7B7" : "#065F46";
              } else if (isWrongSelection) {
                bgColor = isDark ? "rgba(239, 68, 68, 0.16)" : "#FEF2F2";
                borderColor = "#EF4444";
                indicatorBg = "#EF4444";
                indicatorBorder = "#EF4444";
                labelColor = isDark ? "#FCA5A5" : "#991B1B";
              }

              const letter =
                qType === "TRUE_FALSE"
                  ? getTrueFalseBadgeLetter(opt.answer)
                  : getOptionLetter(oIdx);

              return (
                <View
                  key={String(opt.id)}
                  style={[
                    styles.optionItem,
                    {
                      backgroundColor: bgColor,
                      borderColor,
                      borderWidth: isActualCorrect || isWrongSelection ? 1.5 : 1,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.radioCircle,
                      {
                        borderColor: indicatorBorder,
                        backgroundColor: indicatorBg,
                      },
                    ]}
                  >
                    {isActualCorrect ? (
                      <Ionicons name="checkmark" size={12} color="#FFFFFF" />
                    ) : isWrongSelection ? (
                      <Ionicons name="close" size={12} color="#FFFFFF" />
                    ) : (
                      <Text
                        style={[
                          styles.optionLetterText,
                          { color: colors.textSecondary },
                        ]}
                      >
                        {letter}
                      </Text>
                    )}
                  </View>

                  <View style={styles.optionContent}>
                    <Text
                      style={[
                        styles.optionText,
                        {
                          color: labelColor,
                          fontWeight:
                            isActualCorrect || isWrongSelection ? "600" : "400",
                        },
                      ]}
                    >
                      {letter}. {opt.answer}
                    </Text>

                    {(isActualCorrect || isWrongSelection) && (
                      <View style={styles.optionTagsRow}>
                        {isActualCorrect && (
                          <View
                            style={[styles.optBadge, { backgroundColor: "#10B981" }]}
                          >
                            <Text style={styles.optBadgeText}>
                              {isStudentChoice
                                ? "Your Choice • Correct"
                                : "Correct Answer"}
                            </Text>
                          </View>
                        )}
                        {isWrongSelection && (
                          <View
                            style={[styles.optBadge, { backgroundColor: "#EF4444" }]}
                          >
                            <Text style={styles.optBadgeText}>Your Choice</Text>
                          </View>
                        )}
                      </View>
                    )}
                  </View>
                </View>
              );
            })}
          </View>

          {hasTextAnswer && (
            <View
              style={[
                styles.answerBox,
                styles.handwrittenNoteBox,
                {
                  backgroundColor: colors.surfaceSubtle,
                  borderColor: colors.border,
                },
              ]}
            >
              <Text style={[styles.boxHeading, { color: colors.textSecondary }]}>
                {isHandwritten ? "Your Handwritten Note" : "Your Answer"}
              </Text>
              <Text style={[styles.answerBody, { color: colors.textPrimary }]}>
                {sub?.answer_text}
              </Text>
            </View>
          )}
        </>
      )}

      {/* Teacher Remarks */}
      {Boolean(sub?.teacher_remarks && sub.teacher_remarks.trim()) && (
        <View
          style={[
            styles.remarksBox,
            {
              backgroundColor: colors.primaryLight,
              borderLeftColor: colors.primary,
            },
          ]}
        >
          <View style={styles.remarksHeader}>
            <Ionicons
              name="chatbubble-ellipses-outline"
              size={14}
              color={colors.primary}
            />
            <Text style={[styles.remarksLabel, { color: colors.primary }]}>
              Teacher Remarks
            </Text>
          </View>
          <Text style={[styles.remarksText, { color: colors.textPrimary }]}>
            {sub?.teacher_remarks}
          </Text>
        </View>
      )}
    </View>
  );
}

export const ResultQuestionCard = React.memo(ResultQuestionCardComponent);

const styles = StyleSheet.create({
  questionCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 15,
    marginBottom: 14,
  },
  qHeaderTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  qHeaderLeft: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
  },
  qNumBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  qNumText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "800",
  },
  qTypeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
  },
  qTypeText: {
    fontSize: 11.5,
    fontWeight: "600",
  },
  handwrittenBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  handwrittenBadgeText: {
    fontSize: 11.5,
    fontWeight: "700",
  },
  qHeaderStatusRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  marksAwardedPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  marksAwardedText: {
    fontSize: 12,
    fontWeight: "700",
  },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  statusPillText: {
    fontSize: 12,
    fontWeight: "700",
  },
  questionText: {
    fontSize: 15,
    fontWeight: "600",
    lineHeight: 22,
    marginBottom: 12,
  },
  galleryBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    marginBottom: 12,
  },
  boxHeading: {
    fontSize: 11.5,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.3,
    marginBottom: 6,
  },
  galleryGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  galleryItem: {
    width: "47%",
    height: 124,
    borderRadius: 10,
    borderWidth: 1,
    overflow: "hidden",
    backgroundColor: "#0F172A",
    position: "relative",
  },
  galleryImg: {
    width: "100%",
    height: "100%",
  },
  galleryFallback: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    padding: 8,
  },
  galleryFallbackText: {
    color: "rgba(255, 255, 255, 0.72)",
    fontSize: 11,
    fontWeight: "600",
    textAlign: "center",
  },
  pageTag: {
    position: "absolute",
    top: 6,
    left: 6,
    backgroundColor: "rgba(15, 23, 42, 0.8)",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  pageTagText: {
    color: "#FFFFFF",
    fontSize: 10.5,
    fontWeight: "700",
  },
  writtenWrap: {
    gap: 10,
  },
  answerBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
  },
  handwrittenNoteBox: {
    marginTop: 10,
  },
  answerBody: {
    fontSize: 14,
    lineHeight: 20,
  },
  optionsList: {
    gap: 8,
  },
  optionItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    padding: 12,
    borderRadius: 12,
    gap: 10,
  },
  radioCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  optionLetterText: {
    fontSize: 10.5,
    fontWeight: "700",
  },
  optionContent: {
    flex: 1,
    gap: 6,
  },
  optionText: {
    fontSize: 14,
    lineHeight: 20,
  },
  optionTagsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  optBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  optBadgeText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "700",
  },
  remarksBox: {
    marginTop: 12,
    padding: 11,
    borderRadius: 10,
    borderLeftWidth: 3,
    gap: 4,
  },
  remarksHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  remarksLabel: {
    fontSize: 12,
    fontWeight: "700",
  },
  remarksText: {
    fontSize: 13.5,
    lineHeight: 19,
  },
});

export default ResultQuestionCard;
