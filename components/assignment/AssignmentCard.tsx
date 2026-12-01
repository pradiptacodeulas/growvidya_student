import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../context/ThemeContext";
import {
  AssignmentItem,
  formatAssignmentDate,
  formatTime12h,
} from "../../services/assignmentService";
import {
  AssignmentLifecycle,
  deriveAssignmentLifecycle,
  getAssignmentStatusVisuals,
} from "../../utils/assignmentHelpers";

interface AssignmentCardProps {
  item: AssignmentItem;
  lifecycle?: AssignmentLifecycle;
  onAttempt: (item: AssignmentItem) => void;
  onViewResult: (item: AssignmentItem) => void;
}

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

function AssignmentCardComponent({
  item,
  lifecycle: lifecycleProp,
  onAttempt,
  onViewResult,
}: AssignmentCardProps) {
  const { colors, isDark } = useTheme();
  const lifecycle = lifecycleProp ?? deriveAssignmentLifecycle(item);
  const visuals = getAssignmentStatusVisuals(lifecycle.displayStatus, isDark);

  const dueDateLabel = formatAssignmentDate(item.due_date);
  const endTimeLabel = formatTime12h(item.end_time);
  const startDateLabel = item.assigned_date
    ? formatAssignmentDate(item.assigned_date)
    : "";
  const startTimeLabel = formatTime12h(item.start_time);

  const maxAttemptsRaw = toFiniteNumber(item.max_attempts);
  const maxAttempts = Math.max(1, maxAttemptsRaw ?? 1);
  const attemptsUsed = Math.max(0, toFiniteNumber(item.attempts_used) ?? 0);
  const totalQuestions = Math.max(0, toFiniteNumber(item.total_questions) ?? 0);
  const totalMarks = toFiniteNumber(item.total_marks);
  const obtainedMarks = toFiniteNumber(item.obtained_marks);
  const passingMarks = toFiniteNumber(item.passing_marks);
  const scorePercent = toFiniteNumber(item.score_percentage);

  const evalStatusRaw = toFiniteNumber(
    (item as AssignmentItem & { evaluation_status?: number | string | null })
      .evaluation_status
  );
  const isPendingEvaluation = evalStatusRaw === 2;

  const explicitPassed = toOptionalBoolean(item.is_passed);
  const isPassedFlag: boolean | null =
    explicitPassed !== null
      ? explicitPassed
      : passingMarks != null && passingMarks > 0 && obtainedMarks != null
      ? obtainedMarks >= passingMarks
      : null;

  const scoreBadgeMeta = (() => {
    if (!lifecycle.isAttempted) return null;

    if (isPendingEvaluation) {
      return {
        label: "Pending",
        icon: "hourglass-outline" as keyof typeof Ionicons.glyphMap,
        bg: isDark ? "rgba(245, 158, 11, 0.16)" : "#FFFBEB",
        color: isDark ? "#FBBF24" : "#D97706",
      };
    }

    if (scorePercent == null) return null;

    const formattedScore = `${scorePercent.toFixed(2).replace(/\.00$/, "")}%`;

    if (isPassedFlag === true) {
      return {
        label: formattedScore,
        icon: "trophy-outline" as keyof typeof Ionicons.glyphMap,
        bg: isDark ? "rgba(16, 185, 129, 0.16)" : "#ECFDF5",
        color: isDark ? "#34D399" : "#059669",
      };
    }

    if (isPassedFlag === false) {
      return {
        label: formattedScore,
        icon: "alert-circle-outline" as keyof typeof Ionicons.glyphMap,
        bg: isDark ? "rgba(239, 68, 68, 0.16)" : "#FEF2F2",
        color: isDark ? "#F87171" : "#DC2626",
      };
    }

    return {
      label: formattedScore,
      icon: "ribbon-outline" as keyof typeof Ionicons.glyphMap,
      bg: colors.surfaceSubtle,
      color: colors.textSecondary,
    };
  })();

  const canResume = lifecycle.hasInProgress && !lifecycle.isExpired;

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.cardBg, borderColor: colors.border },
      ]}
    >
      {/* Top Row: Type & Status */}
      <View style={styles.cardTop}>
        <View style={styles.topLeftRow}>
          <View style={[styles.typeBadge, { backgroundColor: colors.primaryLight }]}>
            <Text style={[styles.typeText, { color: colors.primary }]}>
              {item.type_name || item.assignment_type || "Assignment"}
            </Text>
          </View>
          {Boolean(item.subject_name) && (
            <View
              style={[
                styles.subjectPill,
                {
                  backgroundColor: colors.surfaceSubtle,
                  borderColor: colors.border,
                },
              ]}
            >
              <Text
                style={[styles.subjectPillText, { color: colors.textSecondary }]}
                numberOfLines={1}
              >
                {item.subject_name}
              </Text>
            </View>
          )}
        </View>

        <View
          style={[
            styles.statusBadge,
            { backgroundColor: visuals.bg, borderColor: visuals.border },
          ]}
        >
          <Ionicons name={visuals.icon} size={13} color={visuals.color} />
          <Text style={[styles.statusText, { color: visuals.color }]}>
            {lifecycle.displayStatus}
          </Text>
        </View>
      </View>

      {/* Title */}
      <Text style={[styles.title, { color: colors.textPrimary }]} numberOfLines={2}>
        {item.title}
      </Text>

      {/* Schedule Row */}
      <View style={styles.scheduleContainer}>
        {startDateLabel ? (
          <View style={styles.scheduleRow}>
            <Ionicons name="calendar-outline" size={13} color={colors.textMuted} />
            <Text style={[styles.scheduleText, { color: colors.textSecondary }]}>
              Start: {startDateLabel}
              {startTimeLabel ? ` • ${startTimeLabel}` : ""}
            </Text>
          </View>
        ) : null}

        <View style={styles.scheduleRow}>
          <Ionicons
            name="alarm-outline"
            size={13}
            color={lifecycle.isExpired ? "#EF4444" : colors.textMuted}
          />
          <Text
            style={[
              styles.scheduleText,
              {
                color: lifecycle.isExpired
                  ? isDark
                    ? "#F87171"
                    : "#DC2626"
                  : colors.textSecondary,
                fontWeight: lifecycle.isExpired ? "600" : "500",
              },
            ]}
          >
            Due: {dueDateLabel}
            {endTimeLabel ? ` • ${endTimeLabel}` : ""}
          </Text>
        </View>
      </View>

      {/* Metadata Chips */}
      <View style={styles.metaGrid}>
        <View
          style={[
            styles.metaChip,
            { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
          ]}
        >
          <Ionicons name="help-circle-outline" size={13} color={colors.primary} />
          <Text style={[styles.metaChipText, { color: colors.textSecondary }]}>
            {totalQuestions} Q{totalQuestions === 1 ? "" : "s"}
          </Text>
        </View>

        <View
          style={[
            styles.metaChip,
            { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
          ]}
        >
          <Ionicons name="stopwatch-outline" size={13} color={colors.primary} />
          <Text style={[styles.metaChipText, { color: colors.textSecondary }]}>
            {item.duration_minutes ? `${item.duration_minutes} mins` : "Untimed"}
          </Text>
        </View>

        {totalMarks != null && (
          <View
            style={[
              styles.metaChip,
              { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
            ]}
          >
            <Ionicons name="ribbon-outline" size={13} color="#F59E0B" />
            <Text style={[styles.metaChipText, { color: colors.textSecondary }]}>
              {lifecycle.isAttempted &&
              !isPendingEvaluation &&
              obtainedMarks != null
                ? `${obtainedMarks} / ${totalMarks} Marks`
                : `${totalMarks} Marks`}
            </Text>
          </View>
        )}

        <View
          style={[
            styles.metaChip,
            { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
          ]}
        >
          <Ionicons name="repeat-outline" size={13} color={colors.textMuted} />
          <Text style={[styles.metaChipText, { color: colors.textSecondary }]}>
            Attempts: {attemptsUsed} / {maxAttempts}
          </Text>
        </View>
      </View>

      {/* Footer: Score & Lifecycle Action Buttons */}
      <View style={[styles.cardFooter, { borderTopColor: colors.border }]}>
        {scoreBadgeMeta ? (
          <View
            style={[
              styles.scoreBadge,
              { backgroundColor: scoreBadgeMeta.bg },
            ]}
          >
            <Ionicons
              name={scoreBadgeMeta.icon}
              size={13}
              color={scoreBadgeMeta.color}
            />
            <Text style={[styles.scoreText, { color: scoreBadgeMeta.color }]}>
              {scoreBadgeMeta.label}
            </Text>
          </View>
        ) : (
          <View />
        )}

        <View style={styles.actionsRow}>
          {canResume ? (
            <TouchableOpacity
              style={[styles.actionBtn, { backgroundColor: "#F59E0B" }]}
              onPress={() => onAttempt(item)}
              activeOpacity={0.8}
            >
              <Ionicons name="play" size={14} color="#FFFFFF" />
              <Text style={styles.actionBtnText}>Resume</Text>
            </TouchableOpacity>
          ) : lifecycle.isAttempted ? (
            <>
              <TouchableOpacity
                style={[
                  styles.actionBtnOutline,
                  {
                    borderColor: isDark ? "#34D399" : "#059669",
                    backgroundColor: isDark ? "rgba(16, 185, 129, 0.12)" : "#ECFDF5",
                  },
                ]}
                onPress={() => onViewResult(item)}
                activeOpacity={0.8}
              >
                <Ionicons
                  name="bar-chart-outline"
                  size={14}
                  color={isDark ? "#34D399" : "#059669"}
                />
                <Text
                  style={[
                    styles.actionBtnOutlineText,
                    { color: isDark ? "#34D399" : "#059669" },
                  ]}
                >
                  View Result
                </Text>
              </TouchableOpacity>

              {lifecycle.canReattempt && (
                <TouchableOpacity
                  style={[styles.actionBtn, { backgroundColor: colors.primary }]}
                  onPress={() => onAttempt(item)}
                  activeOpacity={0.8}
                >
                  <Ionicons name="refresh" size={14} color="#FFFFFF" />
                  <Text style={styles.actionBtnText}>Retry</Text>
                </TouchableOpacity>
              )}
            </>
          ) : lifecycle.isNotStarted ? (
            <View
              style={[
                styles.disabledPill,
                {
                  backgroundColor: isDark ? "rgba(6, 182, 212, 0.14)" : "#ECFEFF",
                  borderColor: isDark ? "rgba(6, 182, 212, 0.35)" : "#A5F3FC",
                },
              ]}
            >
              <Ionicons
                name="lock-closed-outline"
                size={13}
                color={isDark ? "#22D3EE" : "#0891B2"}
              />
              <Text
                style={[
                  styles.disabledPillText,
                  { color: isDark ? "#22D3EE" : "#0891B2" },
                ]}
              >
                Scheduled
              </Text>
            </View>
          ) : lifecycle.isExpired ? (
            <View
              style={[
                styles.disabledPill,
                {
                  backgroundColor: colors.surfaceSubtle,
                  borderColor: colors.border,
                },
              ]}
            >
              <Ionicons name="lock-closed-outline" size={13} color={colors.textMuted} />
              <Text style={[styles.disabledPillText, { color: colors.textMuted }]}>
                Closed
              </Text>
            </View>
          ) : lifecycle.canAttempt ? (
            <TouchableOpacity
              style={[styles.actionBtn, { backgroundColor: colors.primary }]}
              onPress={() => onAttempt(item)}
              activeOpacity={0.8}
            >
              <Ionicons name="create-outline" size={14} color="#FFFFFF" />
              <Text style={styles.actionBtnText}>Start Task</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    </View>
  );
}

export const AssignmentCard = React.memo(AssignmentCardComponent);

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 15,
    marginBottom: 12,
    elevation: 2,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
  },
  cardTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
    marginBottom: 10,
  },
  topLeftRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flex: 1,
    flexWrap: "wrap",
  },
  typeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  typeText: {
    fontSize: 11,
    fontWeight: "700",
  },
  subjectPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    maxWidth: 150,
  },
  subjectPillText: {
    fontSize: 11,
    fontWeight: "600",
  },
  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
    gap: 4,
  },
  statusText: {
    fontSize: 11,
    fontWeight: "700",
  },
  title: {
    fontSize: 16,
    fontWeight: "700",
    lineHeight: 22,
    marginBottom: 8,
  },
  scheduleContainer: {
    gap: 4,
    marginBottom: 10,
  },
  scheduleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  scheduleText: {
    fontSize: 12.5,
  },
  metaGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginBottom: 12,
  },
  metaChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  metaChipText: {
    fontSize: 11.5,
    fontWeight: "600",
  },
  cardFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderTopWidth: 1,
    paddingTop: 11,
    gap: 8,
  },
  scoreBadge: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    gap: 4,
  },
  scoreText: {
    fontSize: 12.5,
    fontWeight: "700",
  },
  actionsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  actionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 10,
  },
  actionBtnText: {
    color: "#FFFFFF",
    fontSize: 12.5,
    fontWeight: "700",
  },
  actionBtnOutline: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  actionBtnOutlineText: {
    fontSize: 12.5,
    fontWeight: "700",
  },
  disabledPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  disabledPillText: {
    fontSize: 12,
    fontWeight: "600",
  },
});

export default AssignmentCard;
