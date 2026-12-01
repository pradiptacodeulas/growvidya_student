import { apiFetch } from "./apiClient";
import {
  formatDisplayDate,
  formatDisplayDateTime,
  formatTime12h as formatTime12hUtil,
  parseLocalDateTime,
} from "../utils/dateUtils";

export type AssignmentStatus =
  | "Pending"
  | "In Progress"
  | "Attempted"
  | "Scheduled"
  | "Expired";

export type QuestionType = "MCQ" | "TRUE_FALSE" | "SHORT_ANSWER" | "LONG_ANSWER";

export type AnswerMode = "ONLINE" | "HANDWRITTEN";

export interface AssignmentItem {
  id: number | string;
  school_id?: number;
  branch_id?: number | null;
  title: string;
  assignment_type_id?: number;
  assignment_type?: string;
  type_name?: string;
  class_id?: number;
  class_name?: string;
  section_id?: number | null;
  section_name?: string | null;
  subject_id?: number;
  subject_name: string;
  assigned_date?: string | null;
  start_time?: string | null;
  due_date?: string | null;
  end_time?: string | null;
  duration_minutes?: number | null;
  total_marks?: number | null;
  passing_marks?: number | null;
  max_attempts?: number;
  instructions?: string | null;
  assignment_status?: number;
  is_published?: number;
  created_on?: string;
  total_questions: number;
  attempts_used?: number;
  attempts_remaining?: number;
  in_progress_attempt_id?: number | null;
  in_progress_started_at?: string | null;
  attempt_id?: number | null;
  attempt_number?: number | null;
  correct_answers?: number | null;
  obtained_marks?: number | null;
  attempt_total_marks?: number | null;
  is_passed?: number | boolean | null;
  score_percentage?: string | number | null;
  attempted_at?: string | null;
  start_datetime?: string | null;
  end_datetime?: string | null;
  is_not_started?: boolean;
  is_expired?: boolean;
  is_available?: boolean;
  has_in_progress?: boolean;
  can_attempt?: boolean;
  can_reattempt?: boolean;
  server_now?: string;
  status: AssignmentStatus;
}

export interface AssignmentOption {
  id: number | string;
  question_id?: number | string;
  answer: string;
  is_correct?: number;
  status?: number;
}

export type QuestionOption = AssignmentOption;

export interface StudentSubmissionRecord {
  question_id?: number | string;
  selected_answer_id: number | string | null;
  answer_text?: string | null;
  answer_mode?: AnswerMode;
  attachment_urls?: string | null;
  attachments?: string[];
  teacher_remarks?: string | null;
  is_correct?: number;
  marks_awarded?: number;
}

export interface AssignmentQuestion {
  id: number | string;
  question: string;
  question_type?: QuestionType | string;
  question_type_label?: string;
  marks?: number;
  instructions?: string | null;
  correct_answer_text?: string | null;
  status?: number;
  options: AssignmentOption[];
  studentSubmission?: StudentSubmissionRecord | null;
}

export interface AssignmentAttemptRecord {
  id: number | string;
  assignment_id?: number | string;
  student_id?: number | string;
  attempt_number?: number;
  total_questions?: number;
  correct_answers?: number;
  obtained_marks?: number;
  total_marks?: number;
  score_percentage?: string | number;
  is_passed?: number | boolean;
  is_auto_submitted?: number | boolean;
  evaluation_status?: number;
  started_at?: string;
  submitted_at?: string;
  attempted_at?: string;
  status?: number;
}

export interface AssignmentAttemptData {
  assignment: AssignmentItem;
  activeAttempt?: {
    id: number | string;
    attempt_number: number;
    started_at: string;
  } | null;
  attempt?: AssignmentAttemptRecord | null;
  alreadyAttempted?: AssignmentAttemptRecord | boolean | null;
  attemptsUsed?: number;
  maxAttempts?: number;
  attemptsRemaining?: number;
  remainingSeconds?: number | null;
  serverNow?: string;
  isExpired?: boolean;
  isNotStarted?: boolean;
  questions: AssignmentQuestion[];
}

export interface AssignmentResultData {
  assignment: AssignmentItem;
  attempt: AssignmentAttemptRecord | null;
  attemptsHistory?: AssignmentAttemptRecord[];
  attemptsUsed?: number;
  maxAttempts?: number;
  questions: AssignmentQuestion[];
}

export interface StructuredAnswerPayload {
  answer_mode: AnswerMode;
  selected_answer_id?: number | null;
  answer_text?: string;
  attachments?: string[];
}

export interface SubmitAttemptResult {
  attemptId: number;
  attemptNumber?: number;
  totalQuestions: number;
  correctAnswersCount: number;
  obtainedMarks?: number;
  totalMarks?: number;
  passingMarks?: number | null;
  isPassed?: boolean;
  evaluationStatus?: number;
  scorePercentage: string | number;
}

export interface HandwrittenUploadAsset {
  uri: string;
  name?: string;
  mimeType?: string;
}

export interface AssignmentServiceErrorMeta {
  isNotStarted?: boolean;
  isExpired?: boolean;
  assigned_date?: string;
  start_time?: string;
  due_date?: string;
  end_time?: string;
  start_datetime?: string;
  end_datetime?: string;
  server_now?: string;
  [key: string]: any;
}

/**
 * Safely parse a date string into a local Date without UTC off-by-one shifts for YYYY-MM-DD strings.
 */
export const parseLocalDate = parseLocalDateTime;

/**
 * Check if a due date (with optional end_time) has passed in local time.
 */
export const isDueDateExpiredLocal = (
  dueDate?: string | null,
  endTime?: string | null
): boolean => {
  if (!dueDate) return false;
  const trimmed = String(dueDate).trim();
  const dateOnlyMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);

  let y: number;
  let m: number;
  let d: number;

  if (dateOnlyMatch) {
    y = Number(dateOnlyMatch[1]);
    m = Number(dateOnlyMatch[2]);
    d = Number(dateOnlyMatch[3]);
  } else {
    const parsed = parseLocalDate(trimmed);
    if (!parsed) return false;
    y = parsed.getFullYear();
    m = parsed.getMonth() + 1;
    d = parsed.getDate();
  }

  if (endTime) {
    const timeParts = String(endTime).trim().split(":");
    const hh = Number(timeParts[0]);
    const mm = Number(timeParts[1] ?? 0);
    const ss = Number(timeParts[2] ?? 59);
    if (!Number.isNaN(hh) && !Number.isNaN(mm)) {
      const deadline = new Date(y, m - 1, d, hh, mm, Number.isNaN(ss) ? 59 : ss, 999);
      return deadline < new Date();
    }
  }

  const endOfDay = new Date(y, m - 1, d, 23, 59, 59, 999);
  return endOfDay < new Date();
};

/**
 * Format date as "26 Nov 2026" (never leaks raw ISO strings).
 */
export const formatAssignmentDate = (dateStr?: string | null): string => {
  if (!dateStr) return "No deadline";
  return formatDisplayDate(dateStr, "—");
};

/**
 * Format date & time as "26 Nov 2026, 02:30 PM".
 */
export const formatAssignmentDateTime = (dateStr?: string | null): string => {
  return formatDisplayDateTime(dateStr, "—");
};

/**
 * Format HH:mm or HH:mm:ss string to 12-hour display e.g. "2:30 PM".
 */
export const formatTime12h = (timeStr?: string | null): string => {
  return formatTime12hUtil(timeStr, false);
};

const inferMimeFromName = (name?: string): string => {
  const lower = String(name || "").toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  return "image/jpeg";
};

const inferExtFromMime = (mime?: string): string => {
  const lower = String(mime || "").toLowerCase();
  if (lower.includes("png")) return "png";
  if (lower.includes("webp")) return "webp";
  return "jpg";
};

export const assignmentService = {
  /**
   * Get all published assignments for the logged-in student's class & section
   */
  async getAssignments(
    tokenOrSignal?: string | AbortSignal,
    options?: { signal?: AbortSignal }
  ): Promise<{
    success: boolean;
    data: AssignmentItem[];
    message?: string;
    status?: number;
    aborted?: boolean;
  }> {
    const signal =
      options?.signal ??
      (typeof tokenOrSignal === "object" && tokenOrSignal !== null
        ? tokenOrSignal
        : undefined);

    const res = await apiFetch("/student/assignments", {
      method: "GET",
      signal,
    });

    if (!res.success || !res.data) {
      return {
        success: false,
        data: [],
        message: res.message || res.error || "Failed to load assignments.",
        status: res.status,
        aborted: res.aborted,
      };
    }

    const rawList = Array.isArray(res.data) ? res.data : [];
    const items: AssignmentItem[] = rawList.map((item: any) => {
      const isExpired =
        item.is_expired !== undefined && item.is_expired !== null
          ? Boolean(item.is_expired)
          : item.status === "Expired" ||
            isDueDateExpiredLocal(item.due_date, item.end_time);

      return {
        ...item,
        type_name: item.type_name || item.assignment_type || "Assignment",
        subject_name: item.subject_name || "General",
        total_questions: Number(item.total_questions || 0),
        max_attempts: Math.max(1, Number(item.max_attempts) || 1),
        attempts_used: Number(item.attempts_used || 0),
        is_expired: isExpired,
      };
    });

    return {
      success: true,
      data: items,
      message: res.message,
      status: res.status,
    };
  },

  /**
   * Get assignment details, questions, and timer state for student attempt
   */
  async getAssignmentForAttempt(
    assignmentId: number | string,
    signal?: AbortSignal
  ): Promise<{
    success: boolean;
    data?: AssignmentAttemptData;
    error?: string;
    status?: number;
    errors?: AssignmentServiceErrorMeta;
    aborted?: boolean;
  }> {
    const res = await apiFetch(`/student/assignments/${assignmentId}/attempt`, {
      method: "GET",
      signal,
    });

    if (!res.success || !res.data) {
      const meta: AssignmentServiceErrorMeta | undefined =
        (res.errors && typeof res.errors === "object" ? res.errors : undefined) ||
        (res.data && typeof res.data === "object" ? res.data : undefined);

      return {
        success: false,
        error: res.message || res.error || "Failed to load assignment questions.",
        status: res.status,
        errors: meta,
        aborted: res.aborted,
      };
    }

    return {
      success: true,
      data: res.data as AssignmentAttemptData,
      status: res.status,
    };
  },

  /**
   * Upload handwritten answer photos to /upload/multiple
   * Does NOT strip file:// on iOS.
   */
  async uploadHandwrittenImages(
    assets: HandwrittenUploadAsset[]
  ): Promise<{ success: boolean; files: string[]; error?: string }> {
    if (!assets || assets.length === 0) {
      return { success: false, files: [], error: "No images selected." };
    }

    const formData = new FormData();
    formData.append("folder", "student/assignment_submissions");

    assets.forEach((asset, idx) => {
      const mimeType = asset.mimeType || inferMimeFromName(asset.name);
      const ext = inferExtFromMime(mimeType);
      const fileName =
        asset.name && asset.name.includes(".")
          ? asset.name
          : `handwritten_${Date.now()}_${idx}.${ext}`;

      formData.append("files", {
        uri: asset.uri,
        name: fileName,
        type: mimeType,
      } as any);
    });

    const res = await apiFetch(
      "/upload/multiple",
      {
        method: "POST",
        body: formData,
      },
      30000
    );

    if (!res.success) {
      return {
        success: false,
        files: [],
        error: res.message || res.error || "Failed to upload handwritten photo(s).",
      };
    }

    const rawFiles = Array.isArray(res.data?.files)
      ? res.data.files
      : Array.isArray(res.data)
      ? res.data
      : [];

    const paths: string[] = rawFiles
      .map((f: any) => (typeof f === "string" ? f : f?.file_path || f?.url || ""))
      .filter((p: string) => Boolean(p && p.trim()));

    if (paths.length === 0) {
      return {
        success: false,
        files: [],
        error: "Server returned no uploaded file paths. Please try again.",
      };
    }

    if (paths.length < assets.length) {
      return {
        success: false,
        files: paths,
        error: `Only ${paths.length} of ${assets.length} photo(s) uploaded. Please try again.`,
      };
    }

    return {
      success: true,
      files: paths,
    };
  },

  /**
   * Submit student answers for assignment attempt (structured online + handwritten payload)
   */
  async submitAssignment(
    assignmentId: number | string,
    answers: Record<string | number, StructuredAnswerPayload>,
    isAutoSubmit = false
  ): Promise<{
    success: boolean;
    data?: SubmitAttemptResult;
    error?: string;
    status?: number;
    errors?: AssignmentServiceErrorMeta;
  }> {
    const res = await apiFetch(
      `/student/assignments/${assignmentId}/submit`,
      {
        method: "POST",
        body: JSON.stringify({ answers, isAutoSubmit }),
      },
      30000
    );

    if (!res.success || !res.data) {
      const meta: AssignmentServiceErrorMeta | undefined =
        (res.errors && typeof res.errors === "object" ? res.errors : undefined) ||
        (res.data && typeof res.data === "object" ? res.data : undefined);

      return {
        success: false,
        error: res.message || res.error || "Failed to submit assignment.",
        status: res.status,
        errors: meta,
      };
    }

    return {
      success: true,
      data: res.data as SubmitAttemptResult,
      status: res.status,
    };
  },

  /**
   * Get result, attempt summary, and question-by-question breakdown
   */
  async getAssignmentResult(
    assignmentId: number | string,
    signal?: AbortSignal
  ): Promise<{
    success: boolean;
    data?: AssignmentResultData;
    error?: string;
    status?: number;
    errors?: AssignmentServiceErrorMeta;
    aborted?: boolean;
  }> {
    const res = await apiFetch(`/student/assignments/${assignmentId}/result`, {
      method: "GET",
      signal,
    });

    if (!res.success || !res.data) {
      const meta: AssignmentServiceErrorMeta | undefined =
        (res.errors && typeof res.errors === "object" ? res.errors : undefined) ||
        (res.data && typeof res.data === "object" ? res.data : undefined);

      return {
        success: false,
        error: res.message || res.error || "Failed to fetch assignment result.",
        status: res.status,
        errors: meta,
        aborted: res.aborted,
      };
    }

    return {
      success: true,
      data: res.data as AssignmentResultData,
      status: res.status,
    };
  },
};

export default assignmentService;
