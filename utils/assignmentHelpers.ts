import {
  AssignmentItem,
  AssignmentQuestion,
  AssignmentStatus,
  StructuredAnswerPayload,
} from "../services/assignmentService";

export const QUESTION_TYPE_LABELS: Record<string, string> = {
  MCQ: "Multiple Choice",
  TRUE_FALSE: "True / False",
  SHORT_ANSWER: "Short Answer",
  LONG_ANSWER: "Long Answer",
};

export const MAX_IMAGES_PER_QUESTION = 5;
export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export const getOptionLetter = (index: number): string => String.fromCharCode(65 + index);

export const formatCountdown = (totalSeconds: number | null): string => {
  if (totalSeconds == null || totalSeconds < 0) return "00:00";
  const secs = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(secs / 3600);
  const minutes = Math.floor((secs % 3600) / 60);
  const remainingSecs = secs % 60;
  if (hours > 0) {
    return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(
      remainingSecs
    ).padStart(2, "0")}`;
  }
  return `${String(minutes).padStart(2, "0")}:${String(remainingSecs).padStart(2, "0")}`;
};

export const createEmptyAnswer = (): StructuredAnswerPayload => ({
  answer_mode: "ONLINE",
  selected_answer_id: null,
  answer_text: "",
  attachments: [],
});

export const normalizeAnswer = (raw?: StructuredAnswerPayload): StructuredAnswerPayload => {
  if (!raw) return createEmptyAnswer();
  return {
    answer_mode:
      raw.answer_mode ||
      (Array.isArray(raw.attachments) && raw.attachments.length > 0 ? "HANDWRITTEN" : "ONLINE"),
    selected_answer_id: raw.selected_answer_id ?? null,
    answer_text: raw.answer_text ?? "",
    attachments: Array.isArray(raw.attachments) ? raw.attachments : [],
  };
};

export const isQuestionAnswered = (
  q: AssignmentQuestion,
  answers: Record<string, StructuredAnswerPayload>
): boolean => {
  const ans = normalizeAnswer(answers[String(q.id)]);
  if ((ans.attachments?.length ?? 0) > 0) return true;
  const qType = String(q.question_type || "MCQ").toUpperCase();
  if (qType === "SHORT_ANSWER" || qType === "LONG_ANSWER") {
    return String(ans.answer_text || "").trim().length > 0;
  }
  return ans.selected_answer_id != null;
};

export interface AssignmentLifecycle {
  hasInProgress: boolean;
  isNotStarted: boolean;
  isAttempted: boolean;
  isExpired: boolean;
  canReattempt: boolean;
  canAttempt: boolean;
  displayStatus: AssignmentStatus;
}

export const deriveAssignmentLifecycle = (item: AssignmentItem): AssignmentLifecycle => {
  const hasInProgress = Boolean(item.has_in_progress) || item.status === "In Progress";
  const isNotStarted = Boolean(item.is_not_started) || item.status === "Scheduled";
  const isAttempted =
    item.status === "Attempted" ||
    (item.attempt_id != null && !hasInProgress && (item.attempts_used ?? 1) > 0);
  const isExpired = item.status === "Expired" || (Boolean(item.is_expired) && !isAttempted);
  const canReattempt = Boolean(item.can_reattempt);
  const canAttempt =
    item.can_attempt !== undefined
      ? Boolean(item.can_attempt)
      : !isAttempted && !isExpired && !isNotStarted;

  let displayStatus: AssignmentStatus = "Pending";
  if (hasInProgress) {
    displayStatus = "In Progress";
  } else if (isAttempted) {
    displayStatus = "Attempted";
  } else if (isNotStarted) {
    displayStatus = "Scheduled";
  } else if (isExpired) {
    displayStatus = "Expired";
  }

  return {
    hasInProgress,
    isNotStarted,
    isAttempted,
    isExpired,
    canReattempt,
    canAttempt,
    displayStatus,
  };
};

export const getAssignmentStatusVisuals = (status: AssignmentStatus, isDark: boolean) => {
  switch (status) {
    case "In Progress":
      return {
        bg: isDark ? "rgba(59, 130, 246, 0.18)" : "#EFF6FF",
        border: isDark ? "rgba(59, 130, 246, 0.4)" : "#BFDBFE",
        color: isDark ? "#60A5FA" : "#2563EB",
        icon: "play-circle" as const,
      };
    case "Attempted":
      return {
        bg: isDark ? "rgba(16, 185, 129, 0.18)" : "#ECFDF5",
        border: isDark ? "rgba(16, 185, 129, 0.4)" : "#A7F3D0",
        color: isDark ? "#34D399" : "#059669",
        icon: "checkmark-circle" as const,
      };
    case "Scheduled":
      return {
        bg: isDark ? "rgba(6, 182, 212, 0.18)" : "#ECFEFF",
        border: isDark ? "rgba(6, 182, 212, 0.4)" : "#A5F3FC",
        color: isDark ? "#22D3EE" : "#0891B2",
        icon: "calendar-outline" as const,
      };
    case "Expired":
      return {
        bg: isDark ? "rgba(239, 68, 68, 0.18)" : "#FEF2F2",
        border: isDark ? "rgba(239, 68, 68, 0.4)" : "#FECACA",
        color: isDark ? "#F87171" : "#DC2626",
        icon: "alert-circle" as const,
      };
    case "Pending":
    default:
      return {
        bg: isDark ? "rgba(245, 158, 11, 0.18)" : "#FFFBEB",
        border: isDark ? "rgba(245, 158, 11, 0.4)" : "#FDE68A",
        color: isDark ? "#FBBF24" : "#D97706",
        icon: "time-outline" as const,
      };
  }
};
