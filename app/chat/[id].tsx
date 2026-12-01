import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  FlatList,
  Keyboard,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  ActivityIndicator,
  AppState,
} from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import Toast from "react-native-toast-message";
import type { Socket } from "socket.io-client";
import { useTheme } from "../../context/ThemeContext";
import { useAuth } from "../../context/AuthContext";
import { useApp } from "../../context/AppContext";
import { messageService, ChatMessage } from "../../services/messageService";
import { getFileUrl } from "../../services/apiClient";
import { Avatar } from "../../components/Avatar";
import { appDialog } from "../../components/common/AppDialog";
import { KeyboardSpacer } from "../../components/common/KeyboardSpacer";
import { ErrorState } from "../../components/common/StateView";
import { ChatMessageBubble } from "../../components/chat/ChatMessageBubble";
import { ChatAttachmentSheet } from "../../components/chat/ChatAttachmentSheet";
import { ChatComposer, SelectedAttachment } from "../../components/chat/ChatComposer";
import {
  connectSocket,
  getSocket,
  subscribeSocketChange,
  emitSendMessage,
  emitTyping,
  emitStopTyping,
  emitMarkRead,
} from "../../services/socket.service";
import {
  extractSafeFilename,
  getLocalFileSize,
  getVerifiedDownloadedMap,
  inferMimeType,
  openDocumentInSystemViewer,
  saveRemoteFileToDevice,
  stripUrlQuery,
} from "../../utils/fileUtils";

const MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024; // 15 MB

const getMyStudentId = (u: any): number =>
  Number(u?.id || u?.studentId || u?.student_id || u?.userId || 0);

const normalizeFileBasename = (file?: string | null): string => {
  if (!file) return "";
  return extractSafeFilename(stripUrlQuery(file), "").toLowerCase();
};

const waitForSheetDismissOnIOS = (): Promise<void> =>
  Platform.OS === "ios"
    ? new Promise((resolve) => setTimeout(resolve, 300))
    : Promise.resolve();

export default function ChatScreen() {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, token } = useAuth();
  const { setActiveChatKey, fetchUnreadCount } = useApp();

  const params = useLocalSearchParams<{
    id: string;
    role?: string;
    name?: string;
    picture?: string;
    code?: string;
    className?: string;
    sectionName?: string;
  }>();

  const contactId = Number(params.id);
  const isValidContact = Number.isFinite(contactId) && contactId > 0;
  const contactRole = (params.role || "teacher").toLowerCase();
  const isAdminContact =
    contactRole === "admin" || contactRole === "superadmin" || contactRole === "principal";
  const contactRoleLabel = isAdminContact ? "Admin" : "Teacher";
  const rawParamName = (params.name || "").trim();
  const contactName =
    rawParamName && rawParamName.toLowerCase() !== "chat" ? rawParamName : contactRoleLabel;
  const contactPicture = params.picture || "";
  const contactCode = params.code || "";
  const contactSubtitleDefault = isAdminContact
    ? "School Admin"
    : params.className
    ? `Class ${params.className}${params.sectionName ? ` - ${params.sectionName}` : ""}`
    : "Teacher";

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState("");
  const [selectedAttachment, setSelectedAttachment] = useState<SelectedAttachment | null>(null);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [downloadingUrl, setDownloadingUrl] = useState<string | null>(null);
  const [downloadedFiles, setDownloadedFiles] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [isOnline, setIsOnline] = useState(false);
  const [isContactTyping, setIsContactTyping] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);
  const [newMessagesBelow, setNewMessagesBelow] = useState(0);

  const isMountedRef = useRef(true);
  const isFocusedRef = useRef(false);
  const isActiveScreenRef = useRef(false);
  const hasLoadedConversationRef = useRef(false);
  const flatListRef = useRef<FlatList>(null);
  const messagesRef = useRef<ChatMessage[]>([]);
  const verifiedUrlsRef = useRef<Set<string>>(new Set());
  const downloadingUrlRef = useRef<string | null>(null);
  const isScrolledUpRef = useRef(false);
  const lastReceivedMsgIdRef = useRef<string | null>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const contactTypingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const conversationGenRef = useRef<number>(0);
  const fetchAbortRef = useRef<AbortController | null>(null);
  const loadMoreAbortRef = useRef<AbortController | null>(null);
  const loadedServerCountRef = useRef<number>(0);

  const bottomInset = Math.max(insets.bottom, 10);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Keep refs synchronized with messages state (avoids ref mutations inside state updaters)
  useEffect(() => {
    messagesRef.current = messages;
    loadedServerCountRef.current = messages.filter(
      (m) => !m.sending && !String(m.id).startsWith("temp_")
    ).length;
  }, [messages]);

  const isMessageOutgoing = useCallback(
    (item: ChatMessage) => {
      const senderId = Number(item.sender);
      const senderRole = String(item.sender_role || "").toLowerCase();
      const receiverId = Number(item.reciver);
      const receiverRole = String(item.receiver_role || "").toLowerCase();

      if (contactId && senderId === contactId && (!contactRole || senderRole === contactRole)) {
        return false;
      }
      if (contactId && receiverId === contactId && (!contactRole || receiverRole === contactRole)) {
        return true;
      }

      const myId = getMyStudentId(user);
      if (myId > 0) {
        if (senderId === myId && (!senderRole || senderRole === "student")) return true;
        if (receiverId === myId && (!receiverRole || receiverRole === "student")) return false;
      }

      if (senderRole === "student" && contactRole !== "student") return true;
      if (receiverRole === "student" && contactRole !== "student") return false;
      if (contactId && senderId === contactId) return false;
      if (contactId && receiverId === contactId) return true;

      return false;
    },
    [contactId, contactRole, user]
  );

  const isMessageOutgoingRef = useRef(isMessageOutgoing);
  useEffect(() => {
    isMessageOutgoingRef.current = isMessageOutgoing;
  }, [isMessageOutgoing]);

  const markReadAndRefreshUnread = useCallback(async () => {
    if (!isValidContact || !contactRole) return;
    const sock = getSocket();
    if (sock?.connected) {
      await new Promise<void>((resolve) => {
        let settled = false;
        const fallbackTimer = setTimeout(() => {
          if (!settled) {
            settled = true;
            resolve();
          }
        }, 3000);
        emitMarkRead(contactId, contactRole, () => {
          if (!settled) {
            settled = true;
            clearTimeout(fallbackTimer);
            resolve();
          }
        });
      });
    } else {
      await messageService.markAsRead(contactId, contactRole);
    }

    if (isMountedRef.current) {
      fetchUnreadCount();
    }
  }, [isValidContact, contactId, contactRole, fetchUnreadCount]);

  const fetchConversation = useCallback(
    async (silent = false) => {
      if (!isValidContact || !contactRole) {
        setLoading(false);
        setFetchError("Invalid conversation.");
        return;
      }

      const gen = conversationGenRef.current;
      if (fetchAbortRef.current) {
        fetchAbortRef.current.abort();
      }
      const controller = new AbortController();
      fetchAbortRef.current = controller;

      if (!silent) {
        setLoading(true);
        setFetchError(null);
      }

      try {
        const res = await messageService.getConversation(
          contactRole,
          contactId,
          50,
          0,
          controller.signal
        );
        if (
          !isMountedRef.current ||
          res.aborted ||
          controller.signal.aborted ||
          gen !== conversationGenRef.current
        ) {
          return;
        }

        if (res.success) {
          const reversed = [...res.messages].reverse();
          setMessages(reversed);
          hasLoadedConversationRef.current = true;
          setHasMore(Boolean(res.hasMore));
          setFetchError(null);
          if (res.contact) {
            setIsOnline(Boolean(res.contact.is_online));
          }
          fetchUnreadCount();
        } else if (!silent) {
          setFetchError(res.message || "Failed to load conversation.");
        }
      } catch (err: any) {
        if (
          !isMountedRef.current ||
          err?.aborted ||
          err?.name === "AbortError" ||
          controller.signal.aborted
        ) {
          return;
        }
        console.warn("Failed to fetch conversation:", err);
        if (!silent && gen === conversationGenRef.current) {
          setFetchError(err?.message || "Failed to load conversation.");
        }
      } finally {
        if (
          isMountedRef.current &&
          !silent &&
          !controller.signal.aborted &&
          gen === conversationGenRef.current
        ) {
          setLoading(false);
        }
      }
    },
    [isValidContact, contactId, contactRole, fetchUnreadCount]
  );

  const verifyAttachments = useCallback(async (list: ChatMessage[], forceAll = false) => {
    const attachmentItems = list
      .filter((m) => Number(m.status) !== 0 && Boolean(m.file))
      .map((m) => {
        const fullUrl = getFileUrl(m.file);
        return fullUrl
          ? {
              url: fullUrl,
              filename: extractSafeFilename(m.file, "document"),
              fileType: m.file_type || undefined,
            }
          : null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    if (attachmentItems.length === 0) return;

    const itemsToCheck = forceAll
      ? attachmentItems
      : attachmentItems.filter((item) => !verifiedUrlsRef.current.has(item.url));

    if (itemsToCheck.length === 0) return;

    const gen = conversationGenRef.current;
    try {
      const verified = await getVerifiedDownloadedMap(itemsToCheck);
      if (!isMountedRef.current || gen !== conversationGenRef.current) return;

      itemsToCheck.forEach((item) => verifiedUrlsRef.current.add(item.url));

      if (forceAll) {
        setDownloadedFiles(verified);
      } else if (Object.keys(verified).length > 0) {
        setDownloadedFiles((prev) => ({ ...prev, ...verified }));
      }
    } catch {
      // ignore disk verification errors
    }
  }, []);

  // Incrementally verify only newly arrived/loaded attachment URLs
  useEffect(() => {
    if (messages.length > 0) {
      verifyAttachments(messages, false);
    }
  }, [messages, verifyAttachments]);

  // Manage activeChatKey & focus-driven verification/reconciliation
  useFocusEffect(
    useCallback(() => {
      isFocusedRef.current = true;
      const isNowActive = isValidContact && AppState.currentState === "active";
      isActiveScreenRef.current = isNowActive;
      setActiveChatKey(isNowActive ? `${contactRole}_${contactId}` : null);

      if (hasLoadedConversationRef.current) {
        // Reconcile any messages received while viewing another screen (e.g. /image-viewer)
        if (isNowActive) {
          fetchConversation(true);
        }
        // Re-verify downloads once on screen focus (e.g. if deleted externally)
        if (messagesRef.current.length > 0) {
          verifyAttachments(messagesRef.current, true);
        }
      }

      return () => {
        isFocusedRef.current = false;
        isActiveScreenRef.current = false;
        setActiveChatKey(null);
      };
    }, [
      isValidContact,
      contactId,
      contactRole,
      setActiveChatKey,
      fetchConversation,
      verifyAttachments,
    ])
  );

  // Pause activeChatKey & read receipts when app is backgrounded; reconcile on foreground
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      const wasActive = isActiveScreenRef.current;
      const isNowActive =
        isValidContact && isFocusedRef.current && nextState === "active";
      isActiveScreenRef.current = isNowActive;
      setActiveChatKey(isNowActive ? `${contactRole}_${contactId}` : null);

      if (!wasActive && isNowActive && hasLoadedConversationRef.current) {
        fetchConversation(true);
      }
    });

    return () => {
      subscription.remove();
    };
  }, [isValidContact, contactId, contactRole, setActiveChatKey, fetchConversation]);

  const handleLoadMore = async () => {
    if (!isValidContact || loadingMore || !hasMore || loading) return;

    const gen = conversationGenRef.current;
    if (loadMoreAbortRef.current) {
      loadMoreAbortRef.current.abort();
    }
    const controller = new AbortController();
    loadMoreAbortRef.current = controller;

    setLoadingMore(true);

    try {
      const currentOffset = loadedServerCountRef.current;
      const res = await messageService.getConversation(
        contactRole,
        contactId,
        50,
        currentOffset,
        controller.signal
      );

      if (
        !isMountedRef.current ||
        res.aborted ||
        controller.signal.aborted ||
        gen !== conversationGenRef.current
      ) {
        return;
      }

      if (res.success) {
        if (res.messages.length > 0) {
          const olderReversed = [...res.messages].reverse();
          setMessages((prev) => {
            const existingIds = new Set(prev.map((m) => String(m.id)));
            const uniqueOlder = olderReversed.filter((m) => !existingIds.has(String(m.id)));
            return [...prev, ...uniqueOlder];
          });
          setHasMore(Boolean(res.hasMore));
        } else {
          setHasMore(false);
        }
      } else {
        Toast.show({
          type: "error",
          text1: "Could not load older messages",
          text2: res.message || "Please try again.",
        });
      }
    } catch (err: any) {
      if (
        !isMountedRef.current ||
        err?.aborted ||
        err?.name === "AbortError" ||
        controller.signal.aborted
      ) {
        return;
      }
      console.warn("Failed to load older messages:", err);
      if (gen === conversationGenRef.current) {
        Toast.show({
          type: "error",
          text1: "Could not load older messages",
          text2: "Please check your connection and try again.",
        });
      }
    } finally {
      if (
        isMountedRef.current &&
        !controller.signal.aborted &&
        gen === conversationGenRef.current
      ) {
        setLoadingMore(false);
      }
    }
  };

  useEffect(() => {
    conversationGenRef.current += 1;
    hasLoadedConversationRef.current = false;
    verifiedUrlsRef.current.clear();

    if (fetchAbortRef.current) {
      fetchAbortRef.current.abort();
      fetchAbortRef.current = null;
    }
    if (loadMoreAbortRef.current) {
      loadMoreAbortRef.current.abort();
      loadMoreAbortRef.current = null;
    }
    if (typingTimerRef.current) {
      clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    if (contactTypingTimerRef.current) {
      clearTimeout(contactTypingTimerRef.current);
      contactTypingTimerRef.current = null;
    }

    loadedServerCountRef.current = 0;
    isScrolledUpRef.current = false;
    lastReceivedMsgIdRef.current = null;
    downloadingUrlRef.current = null;
    setShowScrollToBottom(false);
    setNewMessagesBelow(0);
    setMessages([]);
    setFetchError(null);
    setIsOnline(false);
    setIsContactTyping(false);
    setHasMore(false);
    setLoadingMore(false);
    setSending(false);
    setUploadingAttachment(false);
    setDownloadingUrl(null);
    setInputText("");
    setSelectedAttachment(null);
    setDownloadedFiles({});
    setLoading(true);

    fetchConversation(false);

    return () => {
      if (fetchAbortRef.current) {
        fetchAbortRef.current.abort();
        fetchAbortRef.current = null;
      }
      if (loadMoreAbortRef.current) {
        loadMoreAbortRef.current.abort();
        loadMoreAbortRef.current = null;
      }
      if (typingTimerRef.current) {
        clearTimeout(typingTimerRef.current);
        typingTimerRef.current = null;
      }
      if (contactTypingTimerRef.current) {
        clearTimeout(contactTypingTimerRef.current);
        contactTypingTimerRef.current = null;
      }
      if (isValidContact && contactRole) {
        emitStopTyping(contactId, contactRole);
      }
    };
  }, [isValidContact, contactId, contactRole, fetchConversation]);

  useEffect(() => {
    if (!token || !isValidContact) return;
    let isEffectActive = true;
    let activeSocket: Socket | null = null;
    let detachListeners: (() => void) | null = null;

    const handleReceive = (newMsg: any) => {
      if (!newMsg || !isMountedRef.current) return;
      const senderId = Number(newMsg.sender);
      const senderRole = String(newMsg.sender_role || "").toLowerCase();

      if (senderId === contactId && senderRole === contactRole) {
        if (contactTypingTimerRef.current) {
          clearTimeout(contactTypingTimerRef.current);
          contactTypingTimerRef.current = null;
        }
        setIsContactTyping(false);

        setMessages((prev) => {
          if (prev.some((m) => String(m.id) === String(newMsg.id))) return prev;
          return [newMsg, ...prev];
        });

        if (isScrolledUpRef.current && String(newMsg.id) !== lastReceivedMsgIdRef.current) {
          lastReceivedMsgIdRef.current = String(newMsg.id);
          setNewMessagesBelow((prev) => prev + 1);
        }

        // Only mark incoming messages as read when this chat is actively focused in the foreground
        if (isActiveScreenRef.current) {
          markReadAndRefreshUnread();
        }
      }
    };

    const handleMessageSent = (newMsg: any) => {
      if (!newMsg || !isMountedRef.current) return;
      const receiverId = Number(newMsg.reciver);
      const receiverRole = String(newMsg.receiver_role || "").toLowerCase();

      if (receiverId === contactId && receiverRole === contactRole) {
        const incomingTrimmed = (newMsg.message || "").trim();
        const incomingFileBase = normalizeFileBasename(newMsg.file);

        setMessages((prev) => {
          if (prev.some((m) => String(m.id) === String(newMsg.id))) return prev;

          const optimisticIdx = prev.findIndex(
            (m) =>
              m.sending &&
              String(m.id).startsWith("temp_") &&
              (m.message || "").trim() === incomingTrimmed &&
              normalizeFileBasename(m.file) === incomingFileBase
          );
          if (optimisticIdx >= 0) {
            const copy = [...prev];
            copy[optimisticIdx] = { ...newMsg, sending: false };
            return copy;
          }

          return [{ ...newMsg, sending: false }, ...prev];
        });
      }
    };

    const handleUserTyping = (data: any) => {
      if (!isMountedRef.current) return;
      const sid = Number(data?.senderId);
      const srole = String(data?.senderRole || "").toLowerCase();
      if (sid === contactId && srole === contactRole) {
        setIsContactTyping(true);
        if (contactTypingTimerRef.current) {
          clearTimeout(contactTypingTimerRef.current);
        }
        contactTypingTimerRef.current = setTimeout(() => {
          if (isMountedRef.current) {
            setIsContactTyping(false);
          }
          contactTypingTimerRef.current = null;
        }, 6000);
      }
    };

    const handleUserStopTyping = (data: any) => {
      if (!isMountedRef.current) return;
      const sid = Number(data?.senderId);
      const srole = String(data?.senderRole || "").toLowerCase();
      if (sid === contactId && srole === contactRole) {
        if (contactTypingTimerRef.current) {
          clearTimeout(contactTypingTimerRef.current);
          contactTypingTimerRef.current = null;
        }
        setIsContactTyping(false);
      }
    };

    const handleMessagesRead = (data: any) => {
      if (!isMountedRef.current) return;
      const readerId = Number(data?.readerId);
      const readerRole = String(data?.readerRole || "").toLowerCase();
      if (readerId === contactId && readerRole === contactRole) {
        setMessages((prev) => {
          let changed = false;
          const next = prev.map((m) => {
            if (!m.sending && Number(m.seen) !== 1 && isMessageOutgoingRef.current(m)) {
              changed = true;
              return { ...m, seen: 1 };
            }
            return m;
          });
          return changed ? next : prev;
        });
      }
    };

    const handleOnlineList = (onlineKeys: string[]) => {
      if (!Array.isArray(onlineKeys) || !isMountedRef.current) return;
      const key = `${contactRole}_${contactId}`;
      setIsOnline(onlineKeys.map((k) => String(k).toLowerCase()).includes(key));
    };

    const handleUserOnline = (data: any) => {
      if (!isMountedRef.current) return;
      if (
        Number(data?.userId) === contactId &&
        String(data?.role || "").toLowerCase() === contactRole
      ) {
        setIsOnline(true);
      }
    };

    const handleUserOffline = (data: any) => {
      if (!isMountedRef.current) return;
      if (
        Number(data?.userId) === contactId &&
        String(data?.role || "").toLowerCase() === contactRole
      ) {
        setIsOnline(false);
      }
    };

    const handleMessageDeleted = (data: any) => {
      if (!isMountedRef.current || !data?.messageId) return;
      setMessages((prev) =>
        prev.map((m) =>
          String(m.id) === String(data.messageId)
            ? {
                ...m,
                message: "This message was deleted",
                file: null,
                file_type: null,
                status: 0,
              }
            : m
        )
      );
    };

    const handleReconnect = () => {
      if (!isMountedRef.current || !hasLoadedConversationRef.current) return;
      if (isActiveScreenRef.current) {
        fetchConversation(true);
      }
    };

    const attachToSocket = (sock: Socket | null) => {
      if (activeSocket === sock) return;
      if (detachListeners) {
        detachListeners();
        detachListeners = null;
      }
      activeSocket = sock;
      if (!sock) return;

      sock.on("connect", handleReconnect);
      sock.on("receive_message", handleReceive);
      sock.on("message_sent", handleMessageSent);
      sock.on("user_typing", handleUserTyping);
      sock.on("user_stop_typing", handleUserStopTyping);
      sock.on("messages_read", handleMessagesRead);
      sock.on("online_users_list", handleOnlineList);
      sock.on("user_online", handleUserOnline);
      sock.on("user_offline", handleUserOffline);
      sock.on("message_deleted", handleMessageDeleted);

      detachListeners = () => {
        sock.off("connect", handleReconnect);
        sock.off("receive_message", handleReceive);
        sock.off("message_sent", handleMessageSent);
        sock.off("user_typing", handleUserTyping);
        sock.off("user_stop_typing", handleUserStopTyping);
        sock.off("messages_read", handleMessagesRead);
        sock.off("online_users_list", handleOnlineList);
        sock.off("user_online", handleUserOnline);
        sock.off("user_offline", handleUserOffline);
        sock.off("message_deleted", handleMessageDeleted);
      };
    };

    const unsubscribeSocketChange = subscribeSocketChange((nextSocket) => {
      if (!isEffectActive) return;
      attachToSocket(nextSocket);
    });

    connectSocket(token).then((sock) => {
      if (isEffectActive && sock) {
        attachToSocket(sock);
      }
    });

    return () => {
      isEffectActive = false;
      unsubscribeSocketChange();
      if (detachListeners) {
        detachListeners();
        detachListeners = null;
      }
      activeSocket = null;
    };
  }, [
    token,
    isValidContact,
    contactId,
    contactRole,
    markReadAndRefreshUnread,
    fetchConversation,
  ]);

  const handleInputChange = useCallback(
    (text: string) => {
      setInputText(text);
      if (!isValidContact) return;

      if (typingTimerRef.current) {
        clearTimeout(typingTimerRef.current);
        typingTimerRef.current = null;
      }

      if (text.trim().length === 0) {
        emitStopTyping(contactId, contactRole);
        return;
      }

      emitTyping(contactId, contactRole);
      typingTimerRef.current = setTimeout(() => {
        emitStopTyping(contactId, contactRole);
        typingTimerRef.current = null;
      }, 2000);
    },
    [isValidContact, contactId, contactRole]
  );

  const handleOpenAttachMenu = useCallback(() => {
    setShowAttachMenu(true);
  }, []);

  const handleRemoveAttachment = useCallback(() => {
    setSelectedAttachment(null);
  }, []);

  const validateAttachmentSize = async (
    uri: string,
    reportedSize?: number | null
  ): Promise<boolean> => {
    const fileSize = await getLocalFileSize(uri, reportedSize);
    if (fileSize > MAX_ATTACHMENT_BYTES) {
      appDialog.alert(
        "File Too Large",
        "Attachments must be 15 MB or smaller. Please choose a smaller file."
      );
      return false;
    }
    return true;
  };

  const handlePickImage = async () => {
    const pickGen = conversationGenRef.current;
    setShowAttachMenu(false);
    await waitForSheetDismissOnIOS();
    if (!isMountedRef.current || pickGen !== conversationGenRef.current) return;

    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        quality: 0.8,
        allowsEditing: false,
      });

      if (!isMountedRef.current || pickGen !== conversationGenRef.current) return;

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        if (!(await validateAttachmentSize(asset.uri, asset.fileSize))) return;
        if (!isMountedRef.current || pickGen !== conversationGenRef.current) return;

        const inferredName =
          asset.fileName || extractSafeFilename(asset.uri, `Photo_${Date.now()}.jpg`);
        const inferredMime = inferMimeType(inferredName, asset.mimeType || undefined, asset.uri);
        setSelectedAttachment({
          uri: asset.uri,
          name: inferredName,
          type: inferredMime === "*/*" ? "image/jpeg" : inferredMime,
          size: asset.fileSize,
        });
      }
    } catch {
      if (isMountedRef.current) {
        appDialog.alert("Error", "Failed to select photo");
      }
    }
  };

  const handleTakePhoto = async () => {
    const pickGen = conversationGenRef.current;
    setShowAttachMenu(false);
    await waitForSheetDismissOnIOS();
    if (!isMountedRef.current || pickGen !== conversationGenRef.current) return;

    try {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (!isMountedRef.current || pickGen !== conversationGenRef.current) return;
      if (status !== "granted") {
        appDialog.alert("Permission Denied", "Camera permission is required to capture photos.");
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ["images"],
        quality: 0.8,
      });

      if (!isMountedRef.current || pickGen !== conversationGenRef.current) return;

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        if (!(await validateAttachmentSize(asset.uri, asset.fileSize))) return;
        if (!isMountedRef.current || pickGen !== conversationGenRef.current) return;

        const inferredName =
          asset.fileName || extractSafeFilename(asset.uri, `Photo_${Date.now()}.jpg`);
        const inferredMime = inferMimeType(inferredName, asset.mimeType || undefined, asset.uri);
        setSelectedAttachment({
          uri: asset.uri,
          name: inferredName,
          type: inferredMime === "*/*" ? "image/jpeg" : inferredMime,
          size: asset.fileSize,
        });
      }
    } catch {
      if (isMountedRef.current) {
        appDialog.alert("Error", "Failed to capture photo");
      }
    }
  };

  const handlePickDocument = async () => {
    const pickGen = conversationGenRef.current;
    setShowAttachMenu(false);
    await waitForSheetDismissOnIOS();
    if (!isMountedRef.current || pickGen !== conversationGenRef.current) return;

    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: [
          "application/pdf",
          "application/msword",
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          "application/vnd.ms-excel",
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "text/csv",
          "application/vnd.ms-powerpoint",
          "application/vnd.openxmlformats-officedocument.presentationml.presentation",
          "text/plain",
          "image/*",
        ],
        copyToCacheDirectory: true,
      });

      if (!isMountedRef.current || pickGen !== conversationGenRef.current) return;

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        if (!(await validateAttachmentSize(asset.uri, asset.size))) return;
        if (!isMountedRef.current || pickGen !== conversationGenRef.current) return;

        const inferredName = asset.name || extractSafeFilename(asset.uri, "Document");
        const inferredMime = inferMimeType(inferredName, asset.mimeType || undefined, asset.uri);
        setSelectedAttachment({
          uri: asset.uri,
          name: inferredName,
          type: inferredMime === "*/*" ? "application/octet-stream" : inferredMime,
          size: asset.size,
        });
      }
    } catch {
      if (isMountedRef.current) {
        appDialog.alert("Error", "Failed to select document");
      }
    }
  };

  const uploadAttachmentFile = async (asset: SelectedAttachment) => {
    const fileSize = await getLocalFileSize(asset.uri, asset.size);
    if (fileSize > MAX_ATTACHMENT_BYTES) {
      throw new Error("Attachments must be 15 MB or smaller.");
    }

    const formData = new FormData();
    const filename = asset.name || extractSafeFilename(asset.uri, "attachment");
    const inferredMime = inferMimeType(filename, asset.type || undefined, asset.uri);
    const type = inferredMime === "*/*" ? "application/octet-stream" : inferredMime;

    formData.append("file", {
      uri: asset.uri,
      name: filename,
      type,
    } as any);
    formData.append("folder", "messages");

    const res = await messageService.uploadAttachment(formData);
    if (!res.success) {
      throw new Error(res.error || "Failed to upload attachment");
    }

    return {
      filePath: res.filePath || res.fileUrl || "",
      fileType: res.fileType || type,
      fileName: res.fileName || filename,
      url: res.fileUrl || "",
    };
  };

  const handleDownloadAttachment = useCallback(
    async (url: string, filename?: string, fileType?: string) => {
      if (!url || downloadingUrlRef.current) return;
      const downloadGen = conversationGenRef.current;
      downloadingUrlRef.current = url;
      setDownloadingUrl(url);

      try {
        const result = await saveRemoteFileToDevice(url, filename, fileType);
        if (!isMountedRef.current) return;

        if (result.saved) {
          if (downloadGen === conversationGenRef.current) {
            verifiedUrlsRef.current.add(url);
            setDownloadedFiles((prev) => ({ ...prev, [url]: result.uri || url }));
          }
          if (result.alreadyExists) {
            Toast.show({
              type: "info",
              text1: "Already downloaded",
              text2: "This file is already saved on your device.",
            });
          } else if (result.usedFallback) {
            const folderLabel = result.category === "images" ? "Images" : "Documents";
            Toast.show({
              type: "success",
              text1: "Saved to app storage",
              text2: `Saved in app ${folderLabel} folder.`,
            });
          } else {
            Toast.show({
              type: "success",
              text1: "Downloaded successfully",
            });
          }
        }
      } catch (err: any) {
        console.warn("Direct download error:", err);
        if (isMountedRef.current) {
          Toast.show({
            type: "error",
            text1: "Download failed",
            text2: "Please try again",
          });
        }
      } finally {
        downloadingUrlRef.current = null;
        if (isMountedRef.current && downloadGen === conversationGenRef.current) {
          setDownloadingUrl(null);
        }
      }
    },
    []
  );

  const handlePreviewImage = useCallback(
    (url: string) => {
      Keyboard.dismiss();
      router.push({
        pathname: "/image-viewer",
        params: { url, title: contactName },
      });
    },
    [router, contactName]
  );

  const handleOpenDocument = useCallback(
    async (url: string, filename?: string, fileType?: string) => {
      try {
        await openDocumentInSystemViewer(url, filename, fileType);
      } catch (err: any) {
        console.warn("openDocumentInSystemViewer error:", err);
        appDialog.alert(
          "Cannot Open Document",
          "Could not open this document with the system viewer. Please ensure a compatible document viewer app is installed."
        );
      }
    },
    []
  );

  const handleSendMessage = async () => {
    if (!isValidContact) return;
    const rawCaption = inputText;
    const trimmed = rawCaption.trim();
    if ((!trimmed && !selectedAttachment) || sending || uploadingAttachment) return;

    const sendGen = conversationGenRef.current;
    const targetContactId = contactId;
    const targetContactRole = contactRole;

    if (typingTimerRef.current) {
      clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    emitStopTyping(targetContactId, targetContactRole);

    const attachmentToSend = selectedAttachment;
    setSending(true);

    let uploadedFileUrl: string | null = null;
    let uploadedFileType: string | null = null;

    if (attachmentToSend) {
      setUploadingAttachment(true);
      try {
        const uploadRes = await uploadAttachmentFile(attachmentToSend);
        if (!isMountedRef.current || sendGen !== conversationGenRef.current) return;
        uploadedFileUrl = uploadRes.filePath;
        uploadedFileType = uploadRes.fileType;
      } catch (err: any) {
        if (!isMountedRef.current || sendGen !== conversationGenRef.current) return;
        setUploadingAttachment(false);
        setSending(false);
        appDialog.alert("Upload Failed", err?.message || "Failed to upload file");
        setInputText(rawCaption);
        setSelectedAttachment(attachmentToSend);
        return;
      }
      setUploadingAttachment(false);
    }

    if (!isMountedRef.current || sendGen !== conversationGenRef.current) return;

    setInputText("");
    setSelectedAttachment(null);

    const tempId = `temp_${Date.now()}`;
    const studentId = getMyStudentId(user);

    const optimisticMessage: ChatMessage = {
      id: tempId,
      sender: studentId,
      sender_role: "student",
      reciver: targetContactId,
      receiver_role: targetContactRole,
      message: trimmed,
      file: uploadedFileUrl,
      file_type: uploadedFileType,
      time: new Date().toISOString(),
      seen: 0,
      sending: true,
    };

    setMessages((prev) => [optimisticMessage, ...prev]);

    if (isScrolledUpRef.current) {
      flatListRef.current?.scrollToOffset({ offset: 0, animated: true });
      isScrolledUpRef.current = false;
      setShowScrollToBottom(false);
      setNewMessagesBelow(0);
    }

    const finalizeMessageSuccess = (saved: ChatMessage) => {
      if (!isMountedRef.current || sendGen !== conversationGenRef.current) return;
      setMessages((prev) => {
        const alreadyPresent = prev.some((m) => String(m.id) === String(saved.id));
        if (alreadyPresent) {
          return prev.filter((m) => m.id !== tempId);
        }
        return prev.map((m) => (m.id === tempId ? { ...saved, sending: false } : m));
      });
    };

    const handleSendFailure = (errMsg?: string) => {
      if (!isMountedRef.current || sendGen !== conversationGenRef.current) return;
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setInputText((curr) => (curr.trim().length === 0 ? rawCaption : curr));
      if (attachmentToSend) {
        setSelectedAttachment((curr) => curr ?? attachmentToSend);
      }
      Toast.show({
        type: "error",
        text1: "Failed to send message",
        text2: errMsg || "Please check your connection and try again.",
      });
    };

    emitSendMessage(
      {
        receiverId: targetContactId,
        receiverRole: targetContactRole,
        message: trimmed,
        file: uploadedFileUrl,
        fileType: uploadedFileType,
      },
      (res: any) => {
        if (!isMountedRef.current || sendGen !== conversationGenRef.current) return;

        if (res?.success && res.data) {
          finalizeMessageSuccess(res.data);
          setSending(false);
        } else if (res?.timedOut) {
          // Server may have already persisted the message — never re-POST via REST!
          setSending(false);
          Toast.show({
            type: "info",
            text1: "Delivery delayed",
            text2: "Refreshing conversation to confirm delivery...",
          });
          fetchConversation(true);
        } else if (res?.disconnected) {
          // Socket is explicitly offline — safely fall back to REST API
          messageService
            .sendMessage({
              receiverId: targetContactId,
              receiverRole: targetContactRole,
              message: trimmed,
              file: uploadedFileUrl,
              fileType: uploadedFileType,
            })
            .then((restRes) => {
              if (!isMountedRef.current || sendGen !== conversationGenRef.current) return;
              if (restRes.success && restRes.data) {
                finalizeMessageSuccess(restRes.data);
              } else {
                handleSendFailure(restRes.error);
              }
            })
            .catch((err: any) => {
              if (!isMountedRef.current || sendGen !== conversationGenRef.current) return;
              handleSendFailure(err?.message);
            })
            .finally(() => {
              if (isMountedRef.current && sendGen === conversationGenRef.current) {
                setSending(false);
              }
            });
        } else {
          handleSendFailure(res?.error);
          setSending(false);
        }
      }
    );
  };

  const handleListScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const offsetY = event.nativeEvent.contentOffset.y;
    if (offsetY > 220 && !isScrolledUpRef.current) {
      isScrolledUpRef.current = true;
      setShowScrollToBottom(true);
    } else if (offsetY <= 120 && isScrolledUpRef.current) {
      isScrolledUpRef.current = false;
      setShowScrollToBottom(false);
      setNewMessagesBelow(0);
    }
  }, []);

  const handleScrollToBottom = useCallback(() => {
    flatListRef.current?.scrollToOffset({ offset: 0, animated: true });
    isScrolledUpRef.current = false;
    setShowScrollToBottom(false);
    setNewMessagesBelow(0);
  }, []);

  const handleLongPressMessage = useCallback(
    (item: ChatMessage) => {
      if (!item.id || item.sending || Number(item.status) === 0) return;
      if (!isMessageOutgoing(item)) return;

      const deleteGen = conversationGenRef.current;

      appDialog.alert(
        "Delete Message",
        "Are you sure you want to delete this message for everyone?",
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Delete",
            style: "destructive",
            onPress: async () => {
              if (!isMountedRef.current || deleteGen !== conversationGenRef.current) return;
              const msgId = item.id;
              setMessages((prev) =>
                prev.map((m) =>
                  String(m.id) === String(msgId)
                    ? {
                        ...m,
                        message: "This message was deleted",
                        file: null,
                        file_type: null,
                        status: 0,
                      }
                    : m
                )
              );
              try {
                await messageService.deleteMessage(msgId);
              } catch (err: any) {
                if (!isMountedRef.current || deleteGen !== conversationGenRef.current) return;
                console.warn("Failed to delete message:", err?.message);
                appDialog.alert("Error", err?.message || "Failed to delete message");
                fetchConversation(true);
              }
            },
          },
        ]
      );
    },
    [isMessageOutgoing, fetchConversation]
  );

  const isBusySending = sending || uploadingAttachment;
  const roleBadgeBg = isAdminContact
    ? isDark
      ? "rgba(245, 158, 11, 0.18)"
      : "#FEF3C7"
    : isDark
    ? "rgba(91, 120, 246, 0.2)"
    : colors.primaryLight;
  const roleBadgeTextColor = isAdminContact
    ? isDark
      ? "#FBBF24"
      : "#B45309"
    : colors.primary;

  const chatCanvasBg = isDark ? "#111622" : colors.background;
  const composerSurfaceBg = isDark ? "#1B2232" : colors.surface;

  const renderMessageItem = useCallback(
    ({ item, index }: { item: ChatMessage; index: number }) => {
      const olderMessage = index < messages.length - 1 ? messages[index + 1] : null;
      const outgoing = isMessageOutgoing(item);
      const isSameSenderAsAbove =
        olderMessage !== null && isMessageOutgoing(olderMessage) === outgoing;
      const itemFileUrl =
        Number(item.status) !== 0 && item.file ? getFileUrl(item.file) : "";

      return (
        <ChatMessageBubble
          item={item}
          olderMessage={olderMessage}
          isOutgoing={outgoing}
          isSameSenderAsAbove={isSameSenderAsAbove}
          isDownloaded={Boolean(itemFileUrl && downloadedFiles[itemFileUrl])}
          isDownloading={Boolean(itemFileUrl && downloadingUrl === itemFileUrl)}
          onLongPress={handleLongPressMessage}
          onPreviewImage={handlePreviewImage}
          onOpenDocument={handleOpenDocument}
          onDownloadFile={handleDownloadAttachment}
        />
      );
    },
    [
      messages,
      isMessageOutgoing,
      downloadedFiles,
      downloadingUrl,
      handleLongPressMessage,
      handlePreviewImage,
      handleOpenDocument,
      handleDownloadAttachment,
    ]
  );

  return (
    <View style={[styles.container, { backgroundColor: chatCanvasBg }]}>
      {/* Top Header Bar */}
      <View
        style={[
          styles.headerBar,
          {
            paddingTop: insets.top + 8,
            backgroundColor: colors.headerBg,
            borderBottomColor: colors.border,
          },
        ]}
      >
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => {
            Keyboard.dismiss();
            router.back();
          }}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Ionicons name="chevron-back" size={26} color={colors.textPrimary} />
        </TouchableOpacity>

        <View style={styles.headerAvatarContainer}>
          <Avatar
            name={contactName}
            picture={contactPicture}
            size={40}
            style={styles.headerAvatar}
          />
          {isOnline && (
            <View style={[styles.headerOnlineBadge, { borderColor: colors.headerBg }]} />
          )}
        </View>

        <View style={styles.headerInfo}>
          <View style={styles.headerTitleRow}>
            <Text style={[styles.headerTitle, { color: colors.textPrimary }]} numberOfLines={1}>
              {contactName}
            </Text>
            <View style={[styles.headerRoleBadge, { backgroundColor: roleBadgeBg }]}>
              <Text style={[styles.headerRoleBadgeText, { color: roleBadgeTextColor }]}>
                {contactRoleLabel}
              </Text>
            </View>
          </View>
          <Text
            style={[
              styles.headerSubtitle,
              { color: isContactTyping ? colors.primary : colors.textMuted },
            ]}
            numberOfLines={1}
          >
            {isContactTyping
              ? "Typing..."
              : isOnline
              ? "Online"
              : `${contactSubtitleDefault}${contactCode ? ` (${contactCode})` : ""}`}
          </Text>
        </View>
      </View>

      {/* Main Conversation Area */}
      <View style={styles.keyboardContainer}>
        {loading ? (
          <View style={styles.loadingCenter}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={[styles.loadingText, { color: colors.textMuted }]}>
              Loading conversation...
            </Text>
          </View>
        ) : fetchError && messages.length === 0 ? (
          <View style={styles.errorWrap}>
            <ErrorState
              title="Unable to Load Conversation"
              message={fetchError}
              onRetry={isValidContact ? () => fetchConversation(false) : undefined}
            />
          </View>
        ) : messages.length === 0 ? (
          <View style={styles.emptyChatWrap}>
            <View style={styles.emptyChat}>
              <Ionicons name="chatbubble-ellipses-outline" size={44} color={colors.textMuted} />
              <Text style={[styles.emptyChatTitle, { color: colors.textPrimary }]}>
                No messages yet
              </Text>
              <Text style={[styles.emptyChatSubtitle, { color: colors.textMuted }]}>
                Say hello to {contactName}! Ask your doubts or discuss assignments directly.
              </Text>
            </View>
          </View>
        ) : (
          <View style={styles.listWrapper}>
            <FlatList
              ref={flatListRef}
              data={messages}
              inverted
              keyExtractor={(item) => String(item.id)}
              renderItem={renderMessageItem}
              style={styles.messagesList}
              contentContainerStyle={styles.messagesListContent}
              showsVerticalScrollIndicator={true}
              indicatorStyle={isDark ? "white" : "black"}
              scrollIndicatorInsets={{ right: 1 }}
              onScroll={handleListScroll}
              scrollEventThrottle={16}
              keyboardDismissMode="on-drag"
              keyboardShouldPersistTaps="handled"
              onEndReached={handleLoadMore}
              onEndReachedThreshold={0.2}
              ListFooterComponent={
                loadingMore ? (
                  <View style={styles.loadingMoreContainer}>
                    <ActivityIndicator size="small" color={colors.primary} />
                  </View>
                ) : null
              }
            />

            {showScrollToBottom && (
              <TouchableOpacity
                style={[
                  styles.scrollToBottomBtn,
                  {
                    backgroundColor: composerSurfaceBg,
                    borderColor: isDark ? colors.border : "rgba(15, 23, 42, 0.1)",
                    shadowOpacity: isDark ? 0.35 : 0.14,
                  },
                ]}
                onPress={handleScrollToBottom}
                activeOpacity={0.85}
                accessibilityLabel="Scroll to bottom"
              >
                {newMessagesBelow > 0 && (
                  <View style={[styles.scrollBadge, { backgroundColor: colors.primary }]}>
                    <Text style={styles.scrollBadgeText}>
                      {newMessagesBelow > 99 ? "99+" : newMessagesBelow}
                    </Text>
                  </View>
                )}
                <Ionicons name="chevron-down" size={20} color={colors.textPrimary} />
              </TouchableOpacity>
            )}
          </View>
        )}

        {isValidContact && (
          <ChatComposer
            inputText={inputText}
            selectedAttachment={selectedAttachment}
            isBusySending={isBusySending}
            onChangeText={handleInputChange}
            onSend={handleSendMessage}
            onOpenAttachMenu={handleOpenAttachMenu}
            onRemoveAttachment={handleRemoveAttachment}
          />
        )}
        <KeyboardSpacer minHeight={bottomInset} extraPadding={8} />
      </View>

      <ChatAttachmentSheet
        visible={showAttachMenu}
        onClose={() => setShowAttachMenu(false)}
        onPickImage={handlePickImage}
        onTakePhoto={handleTakePhoto}
        onPickDocument={handlePickDocument}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  headerBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingBottom: 10,
    borderBottomWidth: 1,
  },
  backButton: {
    marginRight: 6,
    padding: 4,
  },
  headerAvatarContainer: {
    position: "relative",
    marginRight: 10,
  },
  headerAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  headerOnlineBadge: {
    position: "absolute",
    bottom: 0,
    right: 0,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: "#10B981",
    borderWidth: 2,
  },
  headerInfo: {
    flex: 1,
  },
  headerTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: "700",
    flexShrink: 1,
  },
  headerRoleBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  headerRoleBadgeText: {
    fontSize: 10,
    fontWeight: "700",
  },
  headerSubtitle: {
    fontSize: 12,
    fontWeight: "500",
    marginTop: 1,
  },
  loadingCenter: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  loadingText: {
    marginTop: 10,
    fontSize: 13,
  },
  errorWrap: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 20,
  },
  listWrapper: {
    flex: 1,
    position: "relative",
  },
  messagesList: {
    flex: 1,
  },
  messagesListContent: {
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  scrollToBottomBtn: {
    position: "absolute",
    right: 14,
    bottom: 12,
    width: 38,
    height: 38,
    borderRadius: 19,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
    elevation: 4,
  },
  scrollBadge: {
    position: "absolute",
    top: -7,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    justifyContent: "center",
    alignItems: "center",
  },
  scrollBadgeText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "700",
  },
  emptyChatWrap: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  loadingMoreContainer: {
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyChat: {
    justifyContent: "center",
    alignItems: "center",
    padding: 30,
  },
  emptyChatTitle: {
    fontSize: 17,
    fontWeight: "700",
    marginTop: 12,
  },
  emptyChatSubtitle: {
    fontSize: 13,
    textAlign: "center",
    marginTop: 6,
    lineHeight: 18,
  },
  keyboardContainer: {
    flex: 1,
  },
});
