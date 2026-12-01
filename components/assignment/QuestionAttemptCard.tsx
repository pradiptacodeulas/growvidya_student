import React, { useState } from "react";
import {
  ActivityIndicator,
  Image,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../context/ThemeContext";
import {
  AnswerMode,
  AssignmentOption,
  AssignmentQuestion,
  StructuredAnswerPayload,
} from "../../services/assignmentService";
import { getFileUrl } from "../../services/apiClient";
import {
  getOptionLetter,
  MAX_IMAGE_SIZE_BYTES,
  MAX_IMAGES_PER_QUESTION,
  QUESTION_TYPE_LABELS,
} from "../../utils/assignmentHelpers";

const MAX_IMAGE_SIZE_MB =
  Math.round((MAX_IMAGE_SIZE_BYTES / (1024 * 1024)) * 10) / 10;

interface QuestionAttemptCardProps {
  question: AssignmentQuestion;
  index: number;
  answer: StructuredAnswerPayload;
  isUploading: boolean;
  submitting: boolean;
  onModeChange: (questionId: number | string, mode: AnswerMode) => void;
  onSelectOption: (questionId: number | string, optionId: number | string) => void;
  onTextChange: (questionId: number | string, text: string) => void;
  onTakePhoto: (questionId: number | string) => void;
  onPickFromGallery: (questionId: number | string) => void;
  onReplacePhoto: (questionId: number | string, imgIndex: number) => void;
  onRemoveImage: (questionId: number | string, imgIndex: number) => void;
  onPreviewImage: (image: { url: string; title: string }) => void;
}

const getTrueFalseBadgeLetter = (answerText?: string | null): string =>
  String(answerText ?? "").trim().toLowerCase().startsWith("f") ? "F" : "T";

function QuestionAttemptCardComponent({
  question: q,
  index: qIdx,
  answer: qAns,
  isUploading,
  submitting,
  onModeChange,
  onSelectOption,
  onTextChange,
  onTakePhoto,
  onPickFromGallery,
  onReplacePhoto,
  onRemoveImage,
  onPreviewImage,
}: QuestionAttemptCardProps) {
  const { colors, isDark } = useTheme();
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const qType = String(q.question_type || "MCQ").toUpperCase();
  const typeLabel = q.question_type_label || QUESTION_TYPE_LABELS[qType] || qType;
  const isHandwritten = qAns.answer_mode === "HANDWRITTEN";
  const attachments = qAns.attachments || [];

  const rawMarks =
    q.marks != null && String(q.marks).trim() !== "" ? Number(q.marks) : 1;
  const marks = Number.isFinite(rawMarks) ? rawMarks : 1;

  const modeSwitchDisabled = submitting || isUploading;
  const uploadDisabled =
    isUploading || submitting || attachments.length >= MAX_IMAGES_PER_QUESTION;

  const options = Array.isArray(q.options) ? q.options : [];

  const renderOption = (
    opt: AssignmentOption,
    oIdx: number,
    isTrueFalse: boolean
  ) => {
    const isSelected =
      qAns.selected_answer_id != null &&
      Number(qAns.selected_answer_id) === Number(opt.id);
    const badgeLetter = isTrueFalse
      ? getTrueFalseBadgeLetter(opt.answer)
      : getOptionLetter(oIdx);

    return (
      <TouchableOpacity
        key={String(opt.id)}
        style={[
          isTrueFalse ? styles.tfCard : styles.optionCard,
          {
            backgroundColor: isSelected
              ? colors.primaryLight
              : colors.surfaceSubtle,
            borderColor: isSelected ? colors.primary : colors.border,
            borderWidth: isSelected ? 1.5 : 1,
          },
        ]}
        onPress={() => onSelectOption(q.id, opt.id)}
        disabled={submitting}
        activeOpacity={0.75}
      >
        <View
          style={[
            styles.optionLetterCircle,
            {
              backgroundColor: isSelected ? colors.primary : colors.surface,
              borderColor: isSelected ? colors.primary : colors.border,
            },
          ]}
        >
          <Text
            style={[
              styles.optionLetterText,
              { color: isSelected ? "#FFFFFF" : colors.textSecondary },
            ]}
          >
            {badgeLetter}
          </Text>
        </View>
        <Text
          style={[
            isTrueFalse ? styles.tfLabel : styles.optionText,
            {
              color: isSelected ? colors.primary : colors.textPrimary,
              fontWeight: isSelected ? (isTrueFalse ? "700" : "600") : isTrueFalse ? "600" : "400",
            },
          ]}
        >
          {opt.answer}
        </Text>
      </TouchableOpacity>
    );
  };

  return (
    <View
      style={[
        styles.questionCard,
        { backgroundColor: colors.cardBg, borderColor: colors.border },
      ]}
    >
      {/* Question Header */}
      <View style={styles.questionHeader}>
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
        </View>

        <View
          style={[
            styles.marksBadge,
            {
              backgroundColor: isDark ? "rgba(245, 158, 11, 0.16)" : "#FEF3C7",
            },
          ]}
        >
          <Text
            style={[
              styles.marksText,
              { color: isDark ? "#FBBF24" : "#B45309" },
            ]}
          >
            {marks} Mark{marks !== 1 ? "s" : ""}
          </Text>
        </View>
      </View>

      {/* Question Stem */}
      <Text style={[styles.questionStem, { color: colors.textPrimary }]}>
        {q.question}
      </Text>

      {/* Per-Question Instructions */}
      {Boolean(q.instructions && q.instructions.trim()) && (
        <View
          style={[
            styles.qInstructionsBox,
            {
              backgroundColor: colors.surfaceSubtle,
              borderLeftColor: colors.primary,
            },
          ]}
        >
          <Ionicons
            name="bulb-outline"
            size={14}
            color={colors.primary}
            style={styles.bulbIcon}
          />
          <Text style={[styles.qInstructionsText, { color: colors.textSecondary }]}>
            {q.instructions}
          </Text>
        </View>
      )}

      {/* Online vs Handwritten Mode Switcher */}
      <View
        style={[
          styles.modeSwitcher,
          {
            backgroundColor: colors.surfaceSubtle,
            borderColor: colors.border,
            opacity: modeSwitchDisabled ? 0.65 : 1,
          },
        ]}
      >
        <TouchableOpacity
          style={[
            styles.modeTab,
            !isHandwritten && { backgroundColor: colors.primary },
          ]}
          onPress={() => onModeChange(q.id, "ONLINE")}
          disabled={modeSwitchDisabled}
          activeOpacity={0.8}
        >
          <Ionicons
            name={
              qType === "MCQ" || qType === "TRUE_FALSE"
                ? "radio-button-on-outline"
                : "create-outline"
            }
            size={14}
            color={!isHandwritten ? "#FFFFFF" : colors.textSecondary}
          />
          <Text
            style={[
              styles.modeTabText,
              { color: !isHandwritten ? "#FFFFFF" : colors.textSecondary },
            ]}
          >
            Online Answer
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.modeTab,
            isHandwritten && { backgroundColor: colors.primary },
          ]}
          onPress={() => onModeChange(q.id, "HANDWRITTEN")}
          disabled={modeSwitchDisabled}
          activeOpacity={0.8}
        >
          <Ionicons
            name="camera-outline"
            size={14}
            color={isHandwritten ? "#FFFFFF" : colors.textSecondary}
          />
          <Text
            style={[
              styles.modeTabText,
              { color: isHandwritten ? "#FFFFFF" : colors.textSecondary },
            ]}
          >
            Handwritten Photo
            {attachments.length > 0 ? ` (${attachments.length})` : ""}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Answer Input Area */}
      {!isHandwritten ? (
        qType === "SHORT_ANSWER" ? (
          <View style={styles.textInputSection}>
            <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
              Your Short Answer
            </Text>
            <TextInput
              style={[
                styles.singleLineInput,
                {
                  backgroundColor: colors.inputBg,
                  borderColor: colors.inputBorder,
                  color: colors.textPrimary,
                },
              ]}
              placeholder="Type your short answer..."
              placeholderTextColor={colors.textMuted}
              value={qAns.answer_text || ""}
              onChangeText={(txt) => onTextChange(q.id, txt)}
              editable={!submitting}
            />
          </View>
        ) : qType === "LONG_ANSWER" ? (
          <View style={styles.textInputSection}>
            <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
              Your Detailed Answer
            </Text>
            <TextInput
              style={[
                styles.multiLineInput,
                {
                  backgroundColor: colors.inputBg,
                  borderColor: colors.inputBorder,
                  color: colors.textPrimary,
                },
              ]}
              placeholder="Write your detailed answer..."
              placeholderTextColor={colors.textMuted}
              value={qAns.answer_text || ""}
              onChangeText={(txt) => onTextChange(q.id, txt)}
              multiline
              numberOfLines={4}
              textAlignVertical="top"
              editable={!submitting}
            />
          </View>
        ) : options.length === 0 ? (
          <View
            style={[
              styles.emptyOptionsBox,
              { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
            ]}
          >
            <Ionicons
              name="information-circle-outline"
              size={18}
              color={colors.textMuted}
            />
            <Text style={[styles.emptyOptionsText, { color: colors.textMuted }]}>
              No options available for this question.
            </Text>
          </View>
        ) : qType === "TRUE_FALSE" ? (
          <View style={styles.tfRow}>
            {options.map((opt, oIdx) => renderOption(opt, oIdx, true))}
          </View>
        ) : (
          <View style={styles.optionsList}>
            {options.map((opt, oIdx) => renderOption(opt, oIdx, false))}
          </View>
        )
      ) : (
        <View
          style={[
            styles.handwrittenPanel,
            { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.handwrittenHint, { color: colors.textSecondary }]}>
            Write your answer on paper and attach up to {MAX_IMAGES_PER_QUESTION}{" "}
            clear photos (max {MAX_IMAGE_SIZE_MB} MB each).
          </Text>

          <View style={styles.uploadButtonsRow}>
            <TouchableOpacity
              style={[
                styles.uploadActionBtn,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.primary,
                  opacity: uploadDisabled ? 0.5 : 1,
                },
              ]}
              onPress={() => onTakePhoto(q.id)}
              disabled={uploadDisabled}
              activeOpacity={0.8}
            >
              <Ionicons name="camera-outline" size={16} color={colors.primary} />
              <Text style={[styles.uploadActionText, { color: colors.primary }]}>
                Take Photo
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.uploadActionBtnFilled,
                {
                  backgroundColor: colors.primary,
                  opacity: uploadDisabled ? 0.5 : 1,
                },
              ]}
              onPress={() => onPickFromGallery(q.id)}
              disabled={uploadDisabled}
              activeOpacity={0.8}
            >
              {isUploading ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Ionicons name="images-outline" size={16} color="#FFFFFF" />
              )}
              <Text style={styles.uploadActionFilledText}>
                {isUploading ? "Uploading..." : "Upload Photos"}
              </Text>
            </TouchableOpacity>
          </View>

          {attachments.length === 0 ? (
            <View
              style={[
                styles.emptyUploadBox,
                { borderColor: colors.border, backgroundColor: colors.surface },
              ]}
            >
              <Ionicons
                name="cloud-upload-outline"
                size={26}
                color={colors.textMuted}
              />
              <Text style={[styles.emptyUploadText, { color: colors.textMuted }]}>
                No handwritten photos uploaded yet
              </Text>
            </View>
          ) : (
            <View style={styles.thumbGrid}>
              {attachments.map((imgPath, imgIdx) => {
                const fullUrl = getFileUrl(imgPath);
                const imgKey = `${imgPath}-${imgIdx}`;
                const hasFailed = !fullUrl || Boolean(failedImages[imgKey]);

                return (
                  <View
                    key={imgKey}
                    style={[
                      styles.thumbCard,
                      { backgroundColor: colors.surface, borderColor: colors.border },
                    ]}
                  >
                    <TouchableOpacity
                      style={styles.thumbImgWrap}
                      onPress={() => {
                        if (!fullUrl) return;
                        onPreviewImage({
                          url: fullUrl,
                          title: `Question #${qIdx + 1} — Page ${imgIdx + 1}`,
                        });
                      }}
                      disabled={!fullUrl}
                      activeOpacity={0.85}
                    >
                      {hasFailed ? (
                        <View style={styles.thumbFallback}>
                          <Ionicons
                            name="image-outline"
                            size={24}
                            color="rgba(255,255,255,0.65)"
                          />
                          <Text style={styles.thumbFallbackText}>
                            Preview unavailable
                          </Text>
                        </View>
                      ) : (
                        <Image
                          source={{ uri: fullUrl }}
                          style={styles.thumbImage}
                          resizeMode="cover"
                          onError={() =>
                            setFailedImages((prev) => ({
                              ...prev,
                              [imgKey]: true,
                            }))
                          }
                        />
                      )}
                      <View style={styles.pageTag}>
                        <Text style={styles.pageTagText}>Page {imgIdx + 1}</Text>
                      </View>
                    </TouchableOpacity>

                    <View
                      style={[
                        styles.thumbFooter,
                        { borderTopColor: colors.border },
                      ]}
                    >
                      <TouchableOpacity
                        style={styles.thumbBtn}
                        onPress={() => onReplacePhoto(q.id, imgIdx)}
                        disabled={isUploading || submitting}
                      >
                        <Ionicons
                          name="swap-horizontal-outline"
                          size={14}
                          color={colors.primary}
                        />
                        <Text
                          style={[styles.thumbBtnText, { color: colors.primary }]}
                        >
                          Replace
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={styles.thumbRemoveBtn}
                        onPress={() => onRemoveImage(q.id, imgIdx)}
                        disabled={isUploading || submitting}
                      >
                        <Ionicons name="close-circle" size={18} color="#EF4444" />
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })}
            </View>
          )}

          <View style={styles.noteWrap}>
            <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
              Optional Note (Handwritten Pages)
            </Text>
            <TextInput
              style={[
                styles.singleLineInput,
                {
                  backgroundColor: colors.inputBg,
                  borderColor: colors.inputBorder,
                  color: colors.textPrimary,
                },
              ]}
              placeholder="Add an optional note about your handwritten pages..."
              placeholderTextColor={colors.textMuted}
              value={qAns.answer_text || ""}
              onChangeText={(txt) => onTextChange(q.id, txt)}
              editable={!submitting}
            />
          </View>
        </View>
      )}
    </View>
  );
}

export const QuestionAttemptCard = React.memo(QuestionAttemptCardComponent);

const styles = StyleSheet.create({
  questionCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 15,
    marginBottom: 14,
  },
  questionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
    gap: 8,
  },
  qHeaderLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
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
  marksBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 10,
  },
  marksText: {
    fontSize: 11.5,
    fontWeight: "700",
  },
  questionStem: {
    fontSize: 15.5,
    fontWeight: "600",
    lineHeight: 22,
    marginBottom: 10,
  },
  qInstructionsBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 7,
    padding: 10,
    borderRadius: 8,
    borderLeftWidth: 3,
    marginBottom: 12,
  },
  bulbIcon: {
    marginTop: 1,
  },
  qInstructionsText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 18,
  },
  modeSwitcher: {
    flexDirection: "row",
    borderRadius: 10,
    borderWidth: 1,
    padding: 3,
    marginBottom: 12,
    gap: 4,
  },
  modeTab: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingVertical: 8,
    borderRadius: 8,
  },
  modeTabText: {
    fontSize: 12.5,
    fontWeight: "700",
  },
  textInputSection: {
    gap: 6,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: "600",
  },
  singleLineInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 44,
    fontSize: 14,
  },
  multiLineInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 110,
    fontSize: 14,
    lineHeight: 20,
  },
  emptyOptionsBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  emptyOptionsText: {
    fontSize: 13,
    flex: 1,
  },
  tfRow: {
    flexDirection: "row",
    gap: 10,
  },
  tfCard: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  tfLabel: {
    fontSize: 15,
  },
  optionsList: {
    gap: 8,
  },
  optionCard: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    borderRadius: 12,
    gap: 10,
  },
  optionLetterCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  optionLetterText: {
    fontSize: 12.5,
    fontWeight: "800",
  },
  optionText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
  },
  handwrittenPanel: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 10,
  },
  handwrittenHint: {
    fontSize: 12,
    lineHeight: 17,
  },
  uploadButtonsRow: {
    flexDirection: "row",
    gap: 8,
  },
  uploadActionBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  uploadActionText: {
    fontSize: 13,
    fontWeight: "700",
  },
  uploadActionBtnFilled: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
  },
  uploadActionFilledText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
  emptyUploadBox: {
    borderWidth: 1,
    borderStyle: "dashed",
    borderRadius: 10,
    paddingVertical: 20,
    alignItems: "center",
    gap: 6,
  },
  emptyUploadText: {
    fontSize: 12.5,
  },
  thumbGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  thumbCard: {
    width: "47%",
    borderRadius: 10,
    borderWidth: 1,
    overflow: "hidden",
  },
  thumbImgWrap: {
    height: 120,
    backgroundColor: "#0F172A",
    position: "relative",
  },
  thumbImage: {
    width: "100%",
    height: "100%",
  },
  thumbFallback: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    padding: 8,
  },
  thumbFallbackText: {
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
  thumbFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderTopWidth: 1,
  },
  thumbBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  thumbBtnText: {
    fontSize: 12,
    fontWeight: "700",
  },
  thumbRemoveBtn: {
    padding: 2,
  },
  noteWrap: {
    gap: 6,
  },
});

export default QuestionAttemptCard;
