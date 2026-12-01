import { useCallback, useEffect, useRef } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { StructuredAnswerPayload } from "../services/assignmentService";

export interface AssignmentDraftAnswer extends StructuredAnswerPayload {
  online_text?: string;
  handwritten_note?: string;
}

export type AssignmentDraftMap = Record<string, AssignmentDraftAnswer>;

interface UseAssignmentDraftOptions {
  studentId?: string | number | null;
  assignmentId?: string | number | null;
  attemptId?: string | number | null;
  debounceMs?: number;
}

interface StoredDraftEnvelope {
  version: 1;
  updatedAt: number;
  answers: AssignmentDraftMap;
}

export const buildAssignmentDraftKey = (
  studentId?: string | number | null,
  assignmentId?: string | number | null,
  attemptId?: string | number | null
): string | null => {
  const cleanAssignmentId =
    assignmentId != null ? String(assignmentId).trim() : "";
  if (!cleanAssignmentId) return null;

  const cleanStudentId =
    studentId != null && String(studentId).trim() !== ""
      ? String(studentId).trim()
      : "student";
  const cleanAttemptId =
    attemptId != null && String(attemptId).trim() !== ""
      ? String(attemptId).trim()
      : "active";

  return `@assignment_draft_${cleanStudentId}_${cleanAssignmentId}_${cleanAttemptId}`;
};

const sanitizeDraftMap = (raw: unknown): AssignmentDraftMap | null => {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;

  const record = raw as Record<string, any>;
  const source =
    record.version === 1 &&
    record.answers &&
    typeof record.answers === "object" &&
    !Array.isArray(record.answers)
      ? (record.answers as Record<string, any>)
      : record;

  const cleaned: AssignmentDraftMap = {};
  Object.entries(source).forEach(([qId, entry]) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return;
    const mode = entry.answer_mode === "HANDWRITTEN" ? "HANDWRITTEN" : "ONLINE";
    const selectedId =
      entry.selected_answer_id != null &&
      String(entry.selected_answer_id).trim() !== "" &&
      Number.isFinite(Number(entry.selected_answer_id))
        ? Number(entry.selected_answer_id)
        : null;
    const attachments = Array.isArray(entry.attachments)
      ? entry.attachments.filter(
          (item: unknown): item is string =>
            typeof item === "string" && item.trim().length > 0
        )
      : [];
    const answerText =
      typeof entry.answer_text === "string" ? entry.answer_text : "";
    const onlineText =
      typeof entry.online_text === "string"
        ? entry.online_text
        : mode === "ONLINE"
        ? answerText
        : "";
    const handwrittenNote =
      typeof entry.handwritten_note === "string"
        ? entry.handwritten_note
        : mode === "HANDWRITTEN"
        ? answerText
        : "";

    cleaned[qId] = {
      answer_mode: mode,
      selected_answer_id: selectedId,
      answer_text: mode === "HANDWRITTEN" ? handwrittenNote : onlineText,
      online_text: onlineText,
      handwritten_note: handwrittenNote,
      attachments,
    };
  });

  return cleaned;
};

export function useAssignmentDraft({
  studentId,
  assignmentId,
  attemptId,
  debounceMs = 400,
}: UseAssignmentDraftOptions) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestKeyRef = useRef<string | null>(
    buildAssignmentDraftKey(studentId, assignmentId, attemptId)
  );
  const pendingPayloadRef = useRef<{
    key: string;
    answers: AssignmentDraftMap;
  } | null>(null);

  latestKeyRef.current = buildAssignmentDraftKey(
    studentId,
    assignmentId,
    attemptId
  );

  const cancelPendingSave = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    pendingPayloadRef.current = null;
  }, []);

  const persistNow = useCallback(
    async (key: string, answers: AssignmentDraftMap): Promise<void> => {
      try {
        const envelope: StoredDraftEnvelope = {
          version: 1,
          updatedAt: Date.now(),
          answers,
        };
        await AsyncStorage.setItem(key, JSON.stringify(envelope));
      } catch {
        // Ignore AsyncStorage write failures so answering is never interrupted
      }
    },
    []
  );

  // Flush any pending debounced draft on unmount so switching apps/activities preserves latest edits
  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      const pending = pendingPayloadRef.current;
      pendingPayloadRef.current = null;
      if (pending) {
        void persistNow(pending.key, pending.answers);
      }
    };
  }, [persistNow]);

  const loadDraft = useCallback(
    async (
      overrideAttemptId?: string | number | null
    ): Promise<AssignmentDraftMap | null> => {
      const targetKey =
        overrideAttemptId !== undefined
          ? buildAssignmentDraftKey(studentId, assignmentId, overrideAttemptId)
          : latestKeyRef.current;
      if (!targetKey) return null;

      try {
        const raw = await AsyncStorage.getItem(targetKey);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        return sanitizeDraftMap(parsed);
      } catch {
        return null;
      }
    },
    [studentId, assignmentId]
  );

  const saveDraft = useCallback(
    (
      answers: AssignmentDraftMap,
      overrideAttemptId?: string | number | null
    ) => {
      const targetKey =
        overrideAttemptId !== undefined
          ? buildAssignmentDraftKey(studentId, assignmentId, overrideAttemptId)
          : latestKeyRef.current;
      if (!targetKey) return;

      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }

      pendingPayloadRef.current = { key: targetKey, answers };
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        const payload = pendingPayloadRef.current;
        pendingPayloadRef.current = null;
        if (payload) {
          void persistNow(payload.key, payload.answers);
        }
      }, debounceMs);
    },
    [studentId, assignmentId, debounceMs, persistNow]
  );

  const clearDraft = useCallback(
    async (overrideAttemptId?: string | number | null): Promise<void> => {
      cancelPendingSave();

      const keysToRemove = new Set<string>();
      const primaryKey =
        overrideAttemptId !== undefined
          ? buildAssignmentDraftKey(studentId, assignmentId, overrideAttemptId)
          : latestKeyRef.current;
      if (primaryKey) keysToRemove.add(primaryKey);

      const activeFallbackKey = buildAssignmentDraftKey(
        studentId,
        assignmentId,
        "active"
      );
      if (activeFallbackKey) keysToRemove.add(activeFallbackKey);

      if (keysToRemove.size === 0) return;

      try {
        await AsyncStorage.multiRemove(Array.from(keysToRemove));
      } catch {
        // Ignore AsyncStorage removal errors
      }
    },
    [studentId, assignmentId, cancelPendingSave]
  );

  return {
    loadDraft,
    saveDraft,
    clearDraft,
  };
}

export default useAssignmentDraft;
