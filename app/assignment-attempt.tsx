import React, { useEffect, useState, useRef, useCallback, useMemo } from "react";
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  BackHandler,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import Toast from "react-native-toast-message";
import { useTheme } from "../context/ThemeContext";
import { useApp } from "../context/AppContext";
import { useAuth } from "../context/AuthContext";
import {
  assignmentService,
  AssignmentItem,
  AssignmentQuestion,
  StructuredAnswerPayload,
  AnswerMode,
  AssignmentServiceErrorMeta,
  formatAssignmentDate,
  formatTime12h,
} from "../services/assignmentService";
import { appDialog } from "../components/common/AppDialog";
import { ScreenHeader } from "../components/common/ScreenHeader";
import { KeyboardSpacer } from "../components/common/KeyboardSpacer";
import { ImageLightboxModal } from "../components/common/ImageLightboxModal";
import { ErrorState, LoadingState } from "../components/common/StateView";
import {
  AttemptTimer,
  TimerUrgency,
} from "../components/assignment/AttemptTimer";
import { QuestionAttemptCard } from "../components/assignment/QuestionAttemptCard";
import { ReviewSubmissionModal } from "../components/assignment/ReviewSubmissionModal";
import {
  AssignmentDraftAnswer,
  AssignmentDraftMap,
  useAssignmentDraft,
} from "../hooks/useAssignmentDraft";
import {
  MAX_IMAGE_SIZE_BYTES,
  MAX_IMAGES_PER_QUESTION,
  normalizeAnswer,
} from "../utils/assignmentHelpers";
import { getLocalFileSize } from "../utils/fileUtils";

interface StatusBlockState {
  type: "scheduled" | "expired" | "forbidden";
  title: string;
  message: string;
  meta?: AssignmentServiceErrorMeta;
}

const MAX_IMAGE_SIZE_MB =
  Math.round((MAX_IMAGE_SIZE_BYTES / (1024 * 1024)) * 10) / 10;

const AUTO_SUBMIT_UPLOAD_WAIT_MS = 8000;

const EMPTY_ANSWER: AssignmentDraftAnswer = Object.freeze({
  answer_mode: "ONLINE",
  selected_answer_id: null,
  answer_text: "",
  online_text: "",
  handwritten_note: "",
  attachments: [],
});

const getSingleParam = (value?: string | string[]): string => {
  const first = Array.isArray(value) ? value[0] : value;
  return first != null ? String(first).trim() : "";
};

const normalizeDraftAnswer = (
  raw?: AssignmentDraftAnswer | StructuredAnswerPayload
): AssignmentDraftAnswer => {
  const base = normalizeAnswer(raw);
  const draftRaw = raw as AssignmentDraftAnswer | undefined;
  const mode: AnswerMode =
    base.answer_mode === "HANDWRITTEN" ? "HANDWRITTEN" : "ONLINE";
  const onlineText =
    typeof draftRaw?.online_text === "string"
      ? draftRaw.online_text
      : mode === "ONLINE"
      ? base.answer_text || ""
      : "";
  const handwrittenNote =
    typeof draftRaw?.handwritten_note === "string"
      ? draftRaw.handwritten_note
      : mode === "HANDWRITTEN"
      ? base.answer_text || ""
      : "";

  return {
    answer_mode: mode,
    selected_answer_id: base.selected_answer_id ?? null,
    answer_text: mode === "HANDWRITTEN" ? handwrittenNote : onlineText,
    online_text: onlineText,
    handwritten_note: handwrittenNote,
    attachments: Array.isArray(base.attachments) ? base.attachments : [],
  };
};

const isEffectiveQuestionAnswered = (
  q: AssignmentQuestion,
  answersMap: AssignmentDraftMap
): boolean => {
  const ans = normalizeDraftAnswer(answersMap[String(q.id)]);
  if (ans.answer_mode === "HANDWRITTEN") {
    return (ans.attachments?.length ?? 0) > 0;
  }
  const qType = String(q.question_type || "MCQ").toUpperCase();
  if (qType === "SHORT_ANSWER" || qType === "LONG_ANSWER") {
    return String(ans.answer_text || "").trim().length > 0;
  }
  return ans.selected_answer_id != null;
};

const parseServerSubmissions = (
  questionsList: AssignmentQuestion[]
): AssignmentDraftMap => {
  const map: AssignmentDraftMap = {};
  questionsList.forEach((q) => {
    const sub = q.studentSubmission;
    if (!sub) return;

    let parsedAttachments: string[] = [];
    if (Array.isArray(sub.attachments)) {
      parsedAttachments = sub.attachments.filter(
        (u): u is string => typeof u === "string" && u.trim().length > 0
      );
    } else if (typeof sub.attachment_urls === "string" && sub.attachment_urls.trim()) {
      try {
        const maybeArr = JSON.parse(sub.attachment_urls);
        if (Array.isArray(maybeArr)) {
          parsedAttachments = maybeArr.filter(
            (u): u is string => typeof u === "string" && u.trim().length > 0
          );
        }
      } catch {
        parsedAttachments = sub.attachment_urls
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
      }
    }

    const mode: AnswerMode =
      sub.answer_mode === "HANDWRITTEN" ||
      (sub.answer_mode !== "ONLINE" && parsedAttachments.length > 0)
        ? "HANDWRITTEN"
        : "ONLINE";

    const selectedId =
      sub.selected_answer_id != null &&
      String(sub.selected_answer_id).trim() !== "" &&
      Number.isFinite(Number(sub.selected_answer_id))
        ? Number(sub.selected_answer_id)
        : null;
    const textVal = typeof sub.answer_text === "string" ? sub.answer_text : "";

    map[String(q.id)] = {
      answer_mode: mode,
      selected_answer_id: selectedId,
      answer_text: textVal,
      online_text: mode === "ONLINE" ? textVal : "",
      handwritten_note: mode === "HANDWRITTEN" ? textVal : "",
      attachments: parsedAttachments,
    };
  });
  return map;
};

const inferAssetMimeAndName = (
  asset: ImagePicker.ImagePickerAsset,
  qKey: string,
  idx: number
): { name: string; mimeType: string } => {
  const cleanUri = (asset.uri || "").split("?")[0].split("#")[0];
  const fileNameRaw = (asset.fileName || "").trim();
  const extMatch = (fileNameRaw || cleanUri)
    .toLowerCase()
    .match(/\.([a-z0-9]{2,5})$/);
  const extFromPath = extMatch ? extMatch[1] : "";

  let mimeType = (asset.mimeType || "").trim().toLowerCase();
  if (!mimeType || !mimeType.includes("/")) {
    switch (extFromPath) {
      case "png":
        mimeType = "image/png";
        break;
      case "webp":
        mimeType = "image/webp";
        break;
      case "gif":
        mimeType = "image/gif";
        break;
      case "heic":
        mimeType = "image/heic";
        break;
      case "heif":
        mimeType = "image/heif";
        break;
      default:
        mimeType = "image/jpeg";
        break;
    }
  }

  let ext = extFromPath;
  if (!ext) {
    if (mimeType.includes("png")) ext = "png";
    else if (mimeType.includes("webp")) ext = "webp";
    else if (mimeType.includes("gif")) ext = "gif";
    else if (mimeType.includes("heic")) ext = "heic";
    else if (mimeType.includes("heif")) ext = "heif";
    else ext = "jpg";
  }

  const name =
    fileNameRaw && fileNameRaw.includes(".")
      ? fileNameRaw
      : `handwritten_q${qKey}_${Date.now()}_${idx}.${ext}`;

  return { name, mimeType };
};

export default function AssignmentAttemptScreen() {
  const { colors, isDark } = useTheme();
  const router = useRouter();
  const navigation = useNavigation();
  const { token, user } = useAuth();
  const { fetchAssignments, fetchDashboard } = useApp();

  const params = useLocalSearchParams<{
    id?: string | string[];
    title?: string | string[];
  }>();
  const assignmentId = getSingleParam(params.id);
  const paramTitle = getSingleParam(params.title);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [statusBlock, setStatusBlock] = useState<StatusBlockState | null>(null);

  const [assignment, setAssignment] = useState<AssignmentItem | null>(null);
  const [activeAttemptId, setActiveAttemptId] = useState<string | number | null>(
    null
  );
  const [attemptNumber, setAttemptNumber] = useState<number | null>(null);
  const [maxAttempts, setMaxAttempts] = useState<number>(1);
  const [questions, setQuestions] = useState<AssignmentQuestion[]>([]);
  const [answers, setAnswers] = useState<AssignmentDraftMap>({});
  const [uploadingByQuestion, setUploadingByQuestion] = useState<
    Record<string, boolean>
  >({});

  const [timerInitialSeconds, setTimerInitialSeconds] = useState<number | null>(
    null
  );
  const [timerInstanceKey, setTimerInstanceKey] = useState(0);
  const [timerUrgency, setTimerUrgency] = useState<TimerUrgency>("normal");
  const [isTimerExpired, setIsTimerExpired] = useState(false);
  const [autoSubmitFailed, setAutoSubmitFailed] = useState(false);

  const [showReviewModal, setShowReviewModal] = useState(false);
  const [previewImage, setPreviewImage] = useState<{
    url: string;
    title: string;
  } | null>(null);

  const answersRef = useRef<AssignmentDraftMap>({});
  const questionsRef = useRef<AssignmentQuestion[]>([]);
  const autoSubmittedRef = useRef(false);
  const isMountedRef = useRef(true);
  const loadControllerRef = useRef<AbortController | null>(null);
  const inFlightUploadsRef = useRef<Set<Promise<void>>>(new Set());
  const allowNavigationRef = useRef(false);
  const isTimerExpiredRef = useRef(false);

  questionsRef.current = questions;
  isTimerExpiredRef.current = isTimerExpired;

  const { loadDraft, saveDraft, clearDraft } = useAssignmentDraft({
    studentId: user?.id,
    assignmentId,
    attemptId: activeAttemptId,
  });

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      loadControllerRef.current?.abort();
    };
  }, []);

  const isTimerLow = timerUrgency === "low" || timerUrgency === "critical" || timerUrgency === "expired";
  const isTimerCritical = timerUrgency === "critical" || timerUrgency === "expired";

  const answeredCount = useMemo(
    () =>
      questions.filter((q) => isEffectiveQuestionAnswered(q, answers)).length,
    [questions, answers]
  );

  const handwrittenCount = useMemo(
    () =>
      questions.filter((q) => {
        const ans = normalizeDraftAnswer(answers[String(q.id)]);
        return (
          ans.answer_mode === "HANDWRITTEN" &&
          (ans.attachments?.length ?? 0) > 0
        );
      }).length,
    [questions, answers]
  );

  const unansweredNumbers = useMemo(
    () =>
      questions
        .map((q, idx) => ({ q, num: idx + 1 }))
        .filter(({ q }) => !isEffectiveQuestionAnswered(q, answers))
        .map(({ num }) => num),
    [questions, answers]
  );

  const executeSubmission = useCallback(
    async (isAutoSubmit = false) => {
      if (!assignmentId || autoSubmittedRef.current) return;
      autoSubmittedRef.current = true;
      setShowReviewModal(false);
      setAutoSubmitFailed(false);
      setSubmitting(true);

      try {
        if (isAutoSubmit) {
          Toast.show({
            type: "info",
            text1: "Time is up!",
            text2: "Submitting your assignment...",
          });
        }

        const payload: Record<string, StructuredAnswerPayload> = {};
        Object.entries(answersRef.current).forEach(([qId, val]) => {
          const norm = normalizeDraftAnswer(val);
          if (norm.answer_mode === "HANDWRITTEN") {
            payload[qId] = {
              answer_mode: "HANDWRITTEN",
              selected_answer_id: null,
              answer_text: norm.answer_text || "",
              attachments: norm.attachments || [],
            };
          } else {
            payload[qId] = {
              answer_mode: "ONLINE",
              selected_answer_id:
                norm.selected_answer_id != null
                  ? Number(norm.selected_answer_id)
                  : null,
              answer_text: norm.answer_text || "",
              attachments: [],
            };
          }
        });

        const res = await assignmentService.submitAssignment(
          assignmentId,
          payload,
          isAutoSubmit
        );

        if (!isMountedRef.current) return;

        if (res.success && res.data) {
          await clearDraft();
          fetchAssignments();
          fetchDashboard();

          const evalStatus = Number(res.data.evaluationStatus ?? 1);
          if (evalStatus === 2) {
            Toast.show({
              type: "success",
              text1: isAutoSubmit
                ? "Auto-Submitted for Evaluation"
                : "Assignment Submitted!",
              text2: "Submitted for teacher evaluation.",
            });
          } else {
            const scoreStr =
              res.data.scorePercentage != null &&
              Number.isFinite(Number(res.data.scorePercentage))
                ? `${Number(res.data.scorePercentage)}%`
                : "—";
            Toast.show({
              type: "success",
              text1: isAutoSubmit
                ? "Time's Up — Auto-Submitted"
                : "Assignment Submitted!",
              text2:
                res.data.obtainedMarks != null && res.data.totalMarks != null
                  ? `Score: ${res.data.obtainedMarks}/${res.data.totalMarks} Marks (${scoreStr})`
                  : `Scored ${res.data.correctAnswersCount}/${res.data.totalQuestions} (${scoreStr})`,
            });
          }

          allowNavigationRef.current = true;
          router.replace({
            pathname: "/assignment-result",
            params: {
              id: assignmentId,
              title: assignment?.title || paramTitle || "",
            },
          });
        } else {
          autoSubmittedRef.current = false;
          if (isAutoSubmit || isTimerExpiredRef.current) {
            setAutoSubmitFailed(true);
          }
          Toast.show({
            type: "error",
            text1: "Submission Failed",
            text2: res.error || "Could not submit your assignment.",
          });
        }
      } catch (err: any) {
        if (!isMountedRef.current) return;
        autoSubmittedRef.current = false;
        if (isAutoSubmit || isTimerExpiredRef.current) {
          setAutoSubmitFailed(true);
        }
        Toast.show({
          type: "error",
          text1: "Submission Error",
          text2: err?.message || "Network error submitting assignment.",
        });
      } finally {
        if (isMountedRef.current) {
          setSubmitting(false);
        }
      }
    },
    [
      assignmentId,
      assignment?.title,
      paramTitle,
      clearDraft,
      fetchAssignments,
      fetchDashboard,
      router,
    ]
  );

  const handleTimerExpire = useCallback(async () => {
    if (!isMountedRef.current) return;
    setIsTimerExpired(true);

    if (questionsRef.current.length === 0) return;

    // Wait briefly (up to 8s) for any in-flight handwritten photo uploads before auto-submitting
    if (inFlightUploadsRef.current.size > 0) {
      const deadline = Date.now() + AUTO_SUBMIT_UPLOAD_WAIT_MS;
      while (
        inFlightUploadsRef.current.size > 0 &&
        Date.now() < deadline &&
        isMountedRef.current
      ) {
        const remainingWait = Math.max(0, deadline - Date.now());
        if (remainingWait <= 0) break;
        const snapshot = Array.from(inFlightUploadsRef.current);
        await Promise.race([
          Promise.allSettled(snapshot),
          new Promise<void>((resolve) => setTimeout(resolve, remainingWait)),
        ]);
      }
    }

    if (!isMountedRef.current) return;
    await executeSubmission(true);
  }, [executeSubmission]);

  const loadAttempt = useCallback(async () => {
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
      return;
    }

    const controller = new AbortController();
    loadControllerRef.current = controller;

    setLoading(true);
    setErrorMsg("");
    setStatusBlock(null);
    setAssignment(null);
    setActiveAttemptId(null);
    setAttemptNumber(null);
    setQuestions([]);
    answersRef.current = {};
    setAnswers({});
    setUploadingByQuestion({});
    setTimerInitialSeconds(null);
    setTimerUrgency("normal");
    setIsTimerExpired(false);
    setAutoSubmitFailed(false);
    setShowReviewModal(false);
    setPreviewImage(null);
    autoSubmittedRef.current = false;
    allowNavigationRef.current = false;

    try {
      const res = await assignmentService.getAssignmentForAttempt(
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

      if (!res.success) {
        if (res.status === 403) {
          const meta = res.errors;
          if (meta?.isNotStarted) {
            setStatusBlock({
              type: "scheduled",
              title: "Assignment Not Yet Open",
              message:
                res.error ||
                "This assignment is scheduled for a future time and cannot be started yet.",
              meta,
            });
          } else if (meta?.isExpired) {
            setStatusBlock({
              type: "expired",
              title: "Assignment Closed",
              message:
                res.error ||
                "The deadline for this assignment has passed. Submissions are closed.",
              meta,
            });
          } else {
            setStatusBlock({
              type: "forbidden",
              title: "Unavailable",
              message:
                res.error ||
                "You do not have access to attempt this assignment.",
              meta,
            });
          }
        } else {
          setErrorMsg(res.error || "Failed to load assignment questions.");
        }
        return;
      }

      const data = res.data;
      if (!data) {
        setErrorMsg("Assignment data was empty.");
        return;
      }

      if (data.alreadyAttempted && !data.activeAttempt) {
        Toast.show({
          type: "info",
          text1: "Already Completed",
          text2: "Opening your submitted assignment result.",
        });
        allowNavigationRef.current = true;
        router.replace({
          pathname: "/assignment-result",
          params: {
            id: assignmentId,
            title: data.assignment?.title || paramTitle || "",
          },
        });
        return;
      }

      if (data.isNotStarted) {
        setStatusBlock({
          type: "scheduled",
          title: "Assignment Not Yet Open",
          message: "This assignment has not started yet.",
        });
        return;
      }

      if (data.isExpired) {
        setStatusBlock({
          type: "expired",
          title: "Assignment Closed",
          message: "The deadline for this assignment has expired.",
        });
        return;
      }

      const loadedQuestions = Array.isArray(data.questions)
        ? data.questions
        : [];
      const resolvedAttemptId = data.activeAttempt?.id ?? null;

      // Hydrate answers from server submission + local persisted draft (draft overrides server)
      const serverAnswers = parseServerSubmissions(loadedQuestions);
      const localDraft = await loadDraft(resolvedAttemptId);

      if (!isMountedRef.current || controller.signal.aborted) return;

      const mergedAnswers: AssignmentDraftMap = {
        ...serverAnswers,
        ...(localDraft || {}),
      };

      answersRef.current = mergedAnswers;
      setAnswers(mergedAnswers);
      setAssignment(data.assignment || null);
      setActiveAttemptId(resolvedAttemptId);
      setMaxAttempts(
        Math.max(
          1,
          Number(data.maxAttempts ?? data.assignment?.max_attempts) || 1
        )
      );
      setAttemptNumber(
        data.activeAttempt?.attempt_number ??
          (data.attemptsUsed != null ? Number(data.attemptsUsed) + 1 : 1)
      );
      setQuestions(loadedQuestions);

      if (data.remainingSeconds != null) {
        const parsedSecs = Number(data.remainingSeconds);
        if (Number.isFinite(parsedSecs)) {
          setTimerInitialSeconds(Math.max(0, Math.floor(parsedSecs)));
          setTimerInstanceKey((k) => k + 1);
        }
      }
    } catch (err: any) {
      if (!isMountedRef.current || controller.signal.aborted) return;
      setErrorMsg(err?.message || "Failed to load assignment.");
    } finally {
      if (isMountedRef.current && !controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [assignmentId, token, paramTitle, router, loadDraft]);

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
    loadAttempt();
    return () => {
      loadControllerRef.current?.abort();
    };
  }, [token, assignmentId, loadAttempt]);

  const hasRunningTimer = timerInitialSeconds != null && !isTimerExpired;

  const shouldGuardBack =
    !loading &&
    !statusBlock &&
    !errorMsg &&
    !submitting &&
    !autoSubmittedRef.current &&
    (answeredCount > 0 || hasRunningTimer);

  const shouldGuardBackRef = useRef(shouldGuardBack);
  const hasRunningTimerRef = useRef(hasRunningTimer);
  shouldGuardBackRef.current = shouldGuardBack;
  hasRunningTimerRef.current = hasRunningTimer;

  // Cross-platform unsaved-changes guard (handles iOS swipe-back, header back, and Android back)
  useEffect(() => {
    const unsubscribe = navigation.addListener("beforeRemove", (e) => {
      if (allowNavigationRef.current || !shouldGuardBackRef.current) {
        return;
      }

      e.preventDefault();
      appDialog.confirm({
        title: "Leave Assignment?",
        message: hasRunningTimerRef.current
          ? "Your timer will keep running if you leave. Your entered answers are saved as a draft on this device. Leave anyway?"
          : "Your entered answers have not been submitted yet (saved as a draft on this device). Leave anyway?",
        confirmText: "Leave",
        cancelText: "Stay",
        destructive: true,
        onConfirm: () => {
          allowNavigationRef.current = true;
          navigation.dispatch(e.data.action);
        },
      });
    });

    return unsubscribe;
  }, [navigation]);

  const handleBackPress = useCallback(() => {
    if (previewImage) {
      setPreviewImage(null);
      return;
    }
    if (showReviewModal) {
      setShowReviewModal(false);
      return;
    }
    router.back();
  }, [previewImage, showReviewModal, router]);

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      handleBackPress();
      return true;
    });
    return () => sub.remove();
  }, [handleBackPress]);

  const updateAnswer = useCallback(
    (
      questionId: number | string,
      updater: (curr: AssignmentDraftAnswer) => AssignmentDraftAnswer
    ) => {
      const key = String(questionId);
      const curr = normalizeDraftAnswer(answersRef.current[key]);
      const updated = updater(curr);
      const next: AssignmentDraftMap = {
        ...answersRef.current,
        [key]: updated,
      };
      answersRef.current = next;
      setAnswers(next);
      saveDraft(next);
    },
    [saveDraft]
  );

  const handleModeChange = useCallback(
    (questionId: number | string, mode: AnswerMode) => {
      updateAnswer(questionId, (curr) => ({
        ...curr,
        answer_mode: mode,
        answer_text:
          mode === "HANDWRITTEN"
            ? curr.handwritten_note ?? ""
            : curr.online_text ?? "",
      }));
    },
    [updateAnswer]
  );

  const handleSelectOption = useCallback(
    (questionId: number | string, optionId: number | string) => {
      updateAnswer(questionId, (curr) => ({
        ...curr,
        answer_mode: "ONLINE",
        selected_answer_id: Number(optionId),
      }));
    },
    [updateAnswer]
  );

  const handleTextChange = useCallback(
    (questionId: number | string, text: string) => {
      updateAnswer(questionId, (curr) => {
        if (curr.answer_mode === "HANDWRITTEN") {
          return {
            ...curr,
            answer_text: text,
            handwritten_note: text,
          };
        }
        return {
          ...curr,
          answer_text: text,
          online_text: text,
        };
      });
    },
    [updateAnswer]
  );

  const handleRemoveImage = useCallback(
    (questionId: number | string, imgIndex: number) => {
      updateAnswer(questionId, (curr) => ({
        ...curr,
        attachments: (curr.attachments || []).filter((_, i) => i !== imgIndex),
      }));
    },
    [updateAnswer]
  );

  const uploadPickedAssets = useCallback(
    async (
      questionId: number | string,
      pickedAssets: ImagePicker.ImagePickerAsset[],
      replaceIndex: number | null = null
    ) => {
      if (!pickedAssets || pickedAssets.length === 0) return;

      const key = String(questionId);
      const current = normalizeDraftAnswer(answersRef.current[key]);
      const existingAttachments = current.attachments || [];
      const existingCount = existingAttachments.length;
      const originalUriAtReplace =
        replaceIndex !== null &&
        replaceIndex >= 0 &&
        replaceIndex < existingCount
          ? existingAttachments[replaceIndex]
          : null;

      if (
        replaceIndex === null &&
        existingCount + pickedAssets.length > MAX_IMAGES_PER_QUESTION
      ) {
        Toast.show({
          type: "warning",
          text1: "Image Limit Exceeded",
          text2: `You can upload up to ${MAX_IMAGES_PER_QUESTION} photos per question.`,
        });
        return;
      }

      for (const asset of pickedAssets) {
        let sizeBytes = 0;
        try {
          sizeBytes = await getLocalFileSize(asset.uri, asset.fileSize);
        } catch {
          sizeBytes = 0;
        }

        if (sizeBytes <= 0) {
          Toast.show({
            type: "warning",
            text1: "File Size Could Not Be Verified",
            text2: `Proceeding with upload. Ensure photos are ${MAX_IMAGE_SIZE_MB} MB or smaller.`,
          });
        } else if (sizeBytes > MAX_IMAGE_SIZE_BYTES) {
          Toast.show({
            type: "error",
            text1: "File Too Large",
            text2: `Each photo must be ${MAX_IMAGE_SIZE_MB} MB or smaller.`,
          });
          return;
        }
      }

      if (!isMountedRef.current) return;
      setUploadingByQuestion((prev) => ({ ...prev, [key]: true }));

      const uploadTask = (async () => {
        try {
          const uploadRes = await assignmentService.uploadHandwrittenImages(
            pickedAssets.map((a, idx) => {
              const { name, mimeType } = inferAssetMimeAndName(a, key, idx);
              return {
                uri: a.uri,
                name,
                mimeType,
              };
            })
          );

          if (!isMountedRef.current) return;

          if (!uploadRes.success || uploadRes.files.length === 0) {
            Toast.show({
              type: "error",
              text1: "Upload Failed",
              text2:
                uploadRes.error || "Could not upload handwritten photo(s).",
            });
            return;
          }

          updateAnswer(questionId, (curr) => {
            const nextList = [...(curr.attachments || [])];
            if (replaceIndex !== null) {
              let targetIdx = -1;
              if (
                originalUriAtReplace != null &&
                replaceIndex >= 0 &&
                replaceIndex < nextList.length &&
                nextList[replaceIndex] === originalUriAtReplace
              ) {
                targetIdx = replaceIndex;
              } else if (originalUriAtReplace != null) {
                targetIdx = nextList.indexOf(originalUriAtReplace);
              } else if (replaceIndex >= 0 && replaceIndex < nextList.length) {
                targetIdx = replaceIndex;
              }

              if (targetIdx >= 0 && targetIdx < nextList.length) {
                nextList[targetIdx] = uploadRes.files[0];
              } else if (nextList.length < MAX_IMAGES_PER_QUESTION) {
                nextList.push(uploadRes.files[0]);
              }
            } else {
              nextList.push(...uploadRes.files);
            }
            return {
              ...curr,
              answer_mode: "HANDWRITTEN",
              answer_text: curr.handwritten_note ?? "",
              attachments: nextList.slice(0, MAX_IMAGES_PER_QUESTION),
            };
          });

          Toast.show({
            type: "success",
            text1:
              replaceIndex !== null ? "Photo Replaced" : "Photo(s) Uploaded",
            text2:
              replaceIndex !== null
                ? "Handwritten page updated."
                : `${uploadRes.files.length} handwritten page(s) attached.`,
          });
        } catch (err: any) {
          if (!isMountedRef.current) return;
          Toast.show({
            type: "error",
            text1: "Upload Error",
            text2: err?.message || "Failed to upload photo.",
          });
        } finally {
          if (isMountedRef.current) {
            setUploadingByQuestion((prev) => ({ ...prev, [key]: false }));
          }
        }
      })();

      inFlightUploadsRef.current.add(uploadTask);
      try {
        await uploadTask;
      } finally {
        inFlightUploadsRef.current.delete(uploadTask);
      }
    },
    [updateAnswer]
  );

  const handleTakePhoto = useCallback(
    async (
      questionId: number | string,
      replaceIndex: number | null = null
    ) => {
      const key = String(questionId);
      const current = normalizeDraftAnswer(answersRef.current[key]);
      if (
        replaceIndex === null &&
        (current.attachments?.length ?? 0) >= MAX_IMAGES_PER_QUESTION
      ) {
        Toast.show({
          type: "warning",
          text1: "Maximum Reached",
          text2: `Up to ${MAX_IMAGES_PER_QUESTION} photos allowed per question.`,
        });
        return;
      }

      try {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          Toast.show({
            type: "warning",
            text1: "Camera Permission Needed",
            text2:
              "Allow camera access in settings to capture handwritten photos.",
          });
          return;
        }

        const result = await ImagePicker.launchCameraAsync({
          mediaTypes: ["images"],
          quality: 0.85,
        });

        if (!isMountedRef.current) return;
        if (!result.canceled && result.assets?.length) {
          await uploadPickedAssets(
            questionId,
            result.assets.slice(0, 1),
            replaceIndex
          );
        }
      } catch (err: any) {
        if (!isMountedRef.current) return;
        Toast.show({
          type: "error",
          text1: "Camera Error",
          text2:
            err?.message || "Unable to open camera. Please try again.",
        });
      }
    },
    [uploadPickedAssets]
  );

  const handlePickFromGallery = useCallback(
    async (
      questionId: number | string,
      replaceIndex: number | null = null
    ) => {
      const key = String(questionId);
      const current = normalizeDraftAnswer(answersRef.current[key]);
      const existingCount = current.attachments?.length ?? 0;
      const remainingSlots = MAX_IMAGES_PER_QUESTION - existingCount;

      if (replaceIndex === null && remainingSlots <= 0) {
        Toast.show({
          type: "warning",
          text1: "Maximum Reached",
          text2: `Up to ${MAX_IMAGES_PER_QUESTION} photos allowed per question.`,
        });
        return;
      }

      try {
        const result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ["images"],
          allowsMultipleSelection: replaceIndex === null,
          selectionLimit: replaceIndex === null ? remainingSlots : 1,
          quality: 0.85,
        });

        if (!isMountedRef.current) return;
        if (!result.canceled && result.assets?.length) {
          const assets =
            replaceIndex !== null
              ? result.assets.slice(0, 1)
              : result.assets.slice(0, remainingSlots);
          await uploadPickedAssets(questionId, assets, replaceIndex);
        }
      } catch (err: any) {
        if (!isMountedRef.current) return;
        Toast.show({
          type: "error",
          text1: "Gallery Error",
          text2:
            err?.message || "Unable to open photo library. Please try again.",
        });
      }
    },
    [uploadPickedAssets]
  );

  const handleTakePhotoNew = useCallback(
    (questionId: number | string) => {
      void handleTakePhoto(questionId, null);
    },
    [handleTakePhoto]
  );

  const handlePickFromGalleryNew = useCallback(
    (questionId: number | string) => {
      void handlePickFromGallery(questionId, null);
    },
    [handlePickFromGallery]
  );

  const handleReplacePhoto = useCallback(
    (questionId: number | string, imgIndex: number) => {
      appDialog.show({
        title: `Replace Page ${imgIndex + 1}`,
        message: "Choose how you want to replace this handwritten photo.",
        variant: "info",
        icon: "camera-outline",
        buttons: [
          {
            text: "Take Photo",
            style: "default",
            onPress: () => {
              void handleTakePhoto(questionId, imgIndex);
            },
          },
          {
            text: "Choose from Gallery",
            style: "default",
            onPress: () => {
              void handlePickFromGallery(questionId, imgIndex);
            },
          },
          {
            text: "Cancel",
            style: "cancel",
          },
        ],
      });
    },
    [handleTakePhoto, handlePickFromGallery]
  );

  const handlePreviewImage = useCallback(
    (image: { url: string; title: string }) => {
      if (!image?.url) return;
      setPreviewImage(image);
    },
    []
  );

  const handleOpenReview = useCallback(() => {
    if (submitting) return;

    const anyUploading = Object.values(uploadingByQuestion).some(Boolean);
    if (anyUploading) {
      Toast.show({
        type: "warning",
        text1: "Upload in Progress",
        text2: "Please wait until all handwritten photos finish uploading.",
      });
      return;
    }

    // If timer has already expired, allow immediate submission even with 0 answers
    if (isTimerExpired) {
      void executeSubmission(true);
      return;
    }

    if (answeredCount === 0) {
      Toast.show({
        type: "warning",
        text1: "No Answers Provided",
        text2: "Please answer at least one question before submitting.",
      });
      return;
    }

    setShowReviewModal(true);
  }, [submitting, uploadingByQuestion, isTimerExpired, answeredCount, executeSubmission]);

  const handleCloseReview = useCallback(() => {
    setShowReviewModal(false);
  }, []);

  const handleConfirmManualSubmit = useCallback(() => {
    void executeSubmission(false);
  }, [executeSubmission]);

  const progressRatio =
    questions.length > 0 ? answeredCount / questions.length : 0;

  const isTimerActive =
    !loading && !statusBlock && !errorMsg && timerInitialSeconds != null;

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.background }]}
      edges={["left", "right", "bottom"]}
    >
      <ScreenHeader
        title={assignment?.title || paramTitle || "Attempt Assignment"}
        onBackPress={handleBackPress}
      />

      {loading ? (
        <View style={styles.stateContainer}>
          <LoadingState message="Loading assignment questions..." />
        </View>
      ) : statusBlock ? (
        <View style={styles.stateContainer}>
          <View
            style={[
              styles.statusIconCircle,
              {
                backgroundColor:
                  statusBlock.type === "scheduled"
                    ? isDark
                      ? "rgba(6, 182, 212, 0.16)"
                      : "#ECFEFF"
                    : isDark
                    ? "rgba(239, 68, 68, 0.16)"
                    : "#FEF2F2",
              },
            ]}
          >
            <Ionicons
              name={
                statusBlock.type === "scheduled"
                  ? "calendar-outline"
                  : statusBlock.type === "expired"
                  ? "hourglass-outline"
                  : "lock-closed-outline"
              }
              size={38}
              color={
                statusBlock.type === "scheduled"
                  ? isDark
                    ? "#22D3EE"
                    : "#0891B2"
                  : isDark
                  ? "#F87171"
                  : "#DC2626"
              }
            />
          </View>
          <Text style={[styles.stateTitle, { color: colors.textPrimary }]}>
            {statusBlock.title}
          </Text>
          <Text style={[styles.stateSubtitle, { color: colors.textSecondary }]}>
            {statusBlock.message}
          </Text>
          {statusBlock.meta?.assigned_date &&
            statusBlock.type === "scheduled" && (
              <View
                style={[
                  styles.metaNoticeBox,
                  {
                    backgroundColor: colors.surfaceSubtle,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Text
                  style={[styles.metaNoticeText, { color: colors.textPrimary }]}
                >
                  Opens: {formatAssignmentDate(statusBlock.meta.assigned_date)}
                  {statusBlock.meta.start_time
                    ? ` at ${formatTime12h(statusBlock.meta.start_time)}`
                    : ""}
                </Text>
              </View>
            )}
          <TouchableOpacity
            style={[
              styles.primaryActionBtn,
              styles.soloActionMargin,
              { backgroundColor: colors.primary },
            ]}
            onPress={() => router.back()}
          >
            <Ionicons name="arrow-back" size={16} color="#FFFFFF" />
            <Text style={styles.primaryActionBtnText}>Back to Assignments</Text>
          </TouchableOpacity>
        </View>
      ) : errorMsg ? (
        <View style={styles.errorStateWrap}>
          <ErrorState
            title="Unable to Load Assignment"
            message={errorMsg}
            onRetry={assignmentId && token ? () => void loadAttempt() : undefined}
          />
          <View style={styles.errorActionsRow}>
            <TouchableOpacity
              style={[
                styles.secondaryActionBtn,
                {
                  backgroundColor: colors.surfaceSubtle,
                  borderColor: colors.border,
                },
              ]}
              onPress={() => router.back()}
            >
              <Text
                style={[
                  styles.secondaryActionBtnText,
                  { color: colors.textPrimary },
                ]}
              >
                Go Back
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <View style={styles.flexOne}>
          {/* Sticky Timer & Progress Header */}
          <View
            style={[
              styles.stickyBar,
              {
                backgroundColor: isTimerCritical
                  ? isDark
                    ? "rgba(239, 68, 68, 0.18)"
                    : "#FEF2F2"
                  : isTimerLow
                  ? isDark
                    ? "rgba(245, 158, 11, 0.18)"
                    : "#FFFBEB"
                  : colors.surface,
                borderBottomColor: isTimerCritical
                  ? "#EF4444"
                  : isTimerLow
                  ? "#F59E0B"
                  : colors.border,
              },
            ]}
          >
            <View style={styles.stickyTopRow}>
              <View style={styles.stickyLeft}>
                <View
                  style={[
                    styles.answeredBadge,
                    { backgroundColor: colors.primaryLight },
                  ]}
                >
                  <Text
                    style={[
                      styles.answeredBadgeText,
                      { color: colors.primary },
                    ]}
                  >
                    Answered {answeredCount} / {questions.length}
                  </Text>
                </View>

                {attemptNumber != null && (
                  <Text
                    style={[styles.attemptMeta, { color: colors.textSecondary }]}
                  >
                    Attempt #{attemptNumber}/{maxAttempts}
                  </Text>
                )}

                {handwrittenCount > 0 && (
                  <View
                    style={[
                      styles.handwrittenMiniBadge,
                      {
                        backgroundColor: isDark
                          ? "rgba(6, 182, 212, 0.18)"
                          : "#ECFEFF",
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
                        styles.handwrittenMiniText,
                        { color: isDark ? "#22D3EE" : "#0891B2" },
                      ]}
                    >
                      {handwrittenCount}
                    </Text>
                  </View>
                )}
              </View>

              <AttemptTimer
                key={timerInstanceKey}
                initialSeconds={timerInitialSeconds}
                active={isTimerActive}
                paused={submitting}
                onExpire={handleTimerExpire}
                onUrgencyChange={setTimerUrgency}
              />
            </View>

            <View
              style={[
                styles.progressTrack,
                { backgroundColor: colors.surfaceSubtle },
              ]}
            >
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${Math.round(progressRatio * 100)}%`,
                    backgroundColor:
                      answeredCount === questions.length && questions.length > 0
                        ? "#10B981"
                        : colors.primary,
                  },
                ]}
              />
            </View>

            {/* Sticky Retry Banner if Auto-Submit Failed After Time Expired */}
            {isTimerExpired && autoSubmitFailed && !submitting && (
              <View
                style={[
                  styles.expiredRetryBanner,
                  {
                    backgroundColor: isDark
                      ? "rgba(239, 68, 68, 0.2)"
                      : "#FEE2E2",
                    borderColor: "#EF4444",
                  },
                ]}
              >
                <View style={styles.expiredRetryTextWrap}>
                  <Ionicons name="alert-circle" size={18} color="#EF4444" />
                  <Text
                    style={[
                      styles.expiredRetryText,
                      { color: isDark ? "#FCA5A5" : "#991B1B" },
                    ]}
                  >
                    Time&apos;s up, but automatic submission failed. Tap to
                    retry now.
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.expiredRetryBtn}
                  onPress={() => void executeSubmission(true)}
                  activeOpacity={0.85}
                >
                  <Ionicons name="refresh" size={14} color="#FFFFFF" />
                  <Text style={styles.expiredRetryBtnText}>
                    Time&apos;s Up — Retry Submission
                  </Text>
                </TouchableOpacity>
              </View>
            )}
          </View>

          <ScrollView
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {/* Assignment Info Banner */}
            {assignment && (
              <View
                style={[
                  styles.infoCard,
                  { backgroundColor: colors.cardBg, borderColor: colors.border },
                ]}
              >
                <View style={styles.infoPillsRow}>
                  {assignment.duration_minutes ? (
                    <View
                      style={[
                        styles.infoPill,
                        { backgroundColor: colors.primaryLight },
                      ]}
                    >
                      <Ionicons
                        name="time-outline"
                        size={12}
                        color={colors.primary}
                      />
                      <Text
                        style={[styles.infoPillText, { color: colors.primary }]}
                      >
                        {assignment.duration_minutes} mins
                      </Text>
                    </View>
                  ) : null}

                  {assignment.total_marks != null &&
                    Number.isFinite(Number(assignment.total_marks)) && (
                      <View
                        style={[
                          styles.infoPill,
                          {
                            backgroundColor: isDark
                              ? "rgba(245, 158, 11, 0.16)"
                              : "#FFFBEB",
                          },
                        ]}
                      >
                        <Ionicons
                          name="ribbon-outline"
                          size={12}
                          color="#D97706"
                        />
                        <Text
                          style={[
                            styles.infoPillText,
                            { color: isDark ? "#FBBF24" : "#B45309" },
                          ]}
                        >
                          {Number(assignment.total_marks)} Marks
                          {assignment.passing_marks != null &&
                          Number.isFinite(Number(assignment.passing_marks)) &&
                          Number(assignment.passing_marks) > 0
                            ? ` (Pass: ${Number(assignment.passing_marks)})`
                            : ""}
                        </Text>
                      </View>
                    )}
                </View>

                <Text
                  style={[styles.infoMetaLine, { color: colors.textSecondary }]}
                >
                  Due: {formatAssignmentDate(assignment.due_date)}
                  {assignment.end_time
                    ? ` • ${formatTime12h(assignment.end_time)}`
                    : ""}{" "}
                  | {questions.length} Question
                  {questions.length === 1 ? "" : "s"}
                </Text>
              </View>
            )}

            {/* Assignment Instructions Banner */}
            {Boolean(
              assignment?.instructions && assignment.instructions.trim()
            ) && (
              <View
                style={[
                  styles.instructionsCard,
                  {
                    backgroundColor: isDark
                      ? "rgba(59, 130, 246, 0.14)"
                      : "#EFF6FF",
                    borderColor: isDark
                      ? "rgba(59, 130, 246, 0.35)"
                      : "#BFDBFE",
                  },
                ]}
              >
                <View style={styles.instructionsHeader}>
                  <Ionicons
                    name="information-circle"
                    size={16}
                    color={isDark ? "#60A5FA" : "#2563EB"}
                  />
                  <Text
                    style={[
                      styles.instructionsTitle,
                      { color: isDark ? "#93C5FD" : "#1D4ED8" },
                    ]}
                  >
                    Assignment Instructions
                  </Text>
                </View>
                <Text
                  style={[
                    styles.instructionsText,
                    { color: colors.textPrimary },
                  ]}
                >
                  {assignment?.instructions}
                </Text>
              </View>
            )}

            {/* Questions List */}
            {questions.length === 0 ? (
              <View
                style={[
                  styles.emptyCard,
                  { backgroundColor: colors.cardBg, borderColor: colors.border },
                ]}
              >
                <Ionicons
                  name="document-text-outline"
                  size={40}
                  color={colors.textMuted}
                />
                <Text
                  style={[styles.emptyText, { color: colors.textSecondary }]}
                >
                  No questions found in this assignment.
                </Text>
              </View>
            ) : (
              questions.map((q, qIdx) => {
                const qKey = String(q.id);
                return (
                  <QuestionAttemptCard
                    key={qKey}
                    question={q}
                    index={qIdx}
                    answer={answers[qKey] ?? EMPTY_ANSWER}
                    isUploading={Boolean(uploadingByQuestion[qKey])}
                    submitting={submitting}
                    onModeChange={handleModeChange}
                    onSelectOption={handleSelectOption}
                    onTextChange={handleTextChange}
                    onTakePhoto={handleTakePhotoNew}
                    onPickFromGallery={handlePickFromGalleryNew}
                    onReplacePhoto={handleReplacePhoto}
                    onRemoveImage={handleRemoveImage}
                    onPreviewImage={handlePreviewImage}
                  />
                );
              })
            )}

            {/* Review & Submit Button */}
            {questions.length > 0 && (
              <TouchableOpacity
                style={[
                  styles.submitBtn,
                  {
                    backgroundColor: isTimerExpired
                      ? "#EF4444"
                      : colors.primary,
                    opacity: submitting ? 0.7 : 1,
                  },
                ]}
                onPress={handleOpenReview}
                disabled={submitting}
                activeOpacity={0.85}
              >
                {submitting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Ionicons
                      name={
                        isTimerExpired
                          ? "refresh"
                          : "checkmark-done-circle-outline"
                      }
                      size={20}
                      color="#FFFFFF"
                    />
                    <Text style={styles.submitBtnText}>
                      {isTimerExpired
                        ? "Time's Up — Submit Now"
                        : "Review & Submit Assignment"}
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            )}
          </ScrollView>
          <KeyboardSpacer insideBottomSafeArea />
        </View>
      )}

      <ReviewSubmissionModal
        visible={showReviewModal}
        submitting={submitting}
        questions={questions}
        answers={answers}
        answeredCount={answeredCount}
        handwrittenCount={handwrittenCount}
        unansweredNumbers={unansweredNumbers}
        onClose={handleCloseReview}
        onConfirmSubmit={handleConfirmManualSubmit}
      />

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
  flexOne: {
    flex: 1,
  },
  stateContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 28,
  },
  errorStateWrap: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 20,
  },
  statusIconCircle: {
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
  metaNoticeBox: {
    marginTop: 14,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  metaNoticeText: {
    fontSize: 13,
    fontWeight: "600",
  },
  errorActionsRow: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 10,
    marginTop: 14,
  },
  soloActionMargin: {
    marginTop: 18,
  },
  primaryActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: 12,
  },
  primaryActionBtnText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
  },
  secondaryActionBtn: {
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
  },
  secondaryActionBtnText: {
    fontSize: 14,
    fontWeight: "600",
  },
  stickyBar: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 8,
  },
  stickyTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  stickyLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
    flex: 1,
  },
  answeredBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  answeredBadgeText: {
    fontSize: 12,
    fontWeight: "700",
  },
  attemptMeta: {
    fontSize: 12,
    fontWeight: "600",
  },
  handwrittenMiniBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 8,
  },
  handwrittenMiniText: {
    fontSize: 11,
    fontWeight: "700",
  },
  progressTrack: {
    height: 5,
    borderRadius: 3,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: 3,
  },
  expiredRetryBanner: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
    gap: 8,
  },
  expiredRetryTextWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  expiredRetryText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: "600",
    lineHeight: 17,
  },
  expiredRetryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#EF4444",
    paddingVertical: 9,
    borderRadius: 8,
  },
  expiredRetryBtnText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 36,
  },
  infoCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 13,
    marginBottom: 12,
    gap: 8,
  },
  infoPillsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  infoPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  infoPillText: {
    fontSize: 12,
    fontWeight: "700",
  },
  infoMetaLine: {
    fontSize: 12.5,
    fontWeight: "500",
  },
  instructionsCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 13,
    marginBottom: 14,
  },
  instructionsHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 4,
  },
  instructionsTitle: {
    fontSize: 13,
    fontWeight: "700",
  },
  instructionsText: {
    fontSize: 13,
    lineHeight: 19,
  },
  emptyCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 32,
    alignItems: "center",
    gap: 8,
  },
  emptyText: {
    fontSize: 14,
  },
  submitBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 15,
    borderRadius: 14,
    marginTop: 6,
    elevation: 3,
  },
  submitBtnText: {
    color: "#FFFFFF",
    fontSize: 15.5,
    fontWeight: "700",
  },
});
