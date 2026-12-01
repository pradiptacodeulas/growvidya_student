import { useEffect, useRef, useCallback } from "react";
import { AppState, AppStateStatus } from "react-native";
import { Socket } from "socket.io-client";
import { useAuth } from "../context/AuthContext";
import { useApp } from "../context/AppContext";
import { messageService, Contact } from "../services/messageService";
import {
  connectSocket,
  getSocket,
  subscribeSocketChange,
} from "../services/socket.service";
import * as Notifications from "expo-notifications";
import {
  handleNotificationResponse,
  handleNotificationData,
} from "../services/notification.service";
import { getFirebaseMessagingBridge } from "../services/firebaseMessaging";

const normalizeBodyForDedup = (body?: string | null): string =>
  String(body || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .slice(0, 80);

/**
 * GlobalMessageListener
 * Mounts at the root app level to maintain active real-time socket connection,
 * listen for incoming messages & school updates globally, update unread count badges,
 * and display system push notifications when messages arrive.
 */
export default function GlobalMessageListener() {
  const { user, token, isLoading } = useAuth();
  const {
    activeChatKey,
    fetchUnreadCount,
    setUnreadMessagesCount,
    fetchDashboard,
    fetchNotices,
  } = useApp();

  const isAuthenticated = Boolean(user && token);
  const isAuthenticatedRef = useRef<boolean>(isAuthenticated);
  isAuthenticatedRef.current = isAuthenticated;

  const activeChatKeyRef = useRef<string | null>(null);
  activeChatKeyRef.current = activeChatKey;

  const contactsRef = useRef<Contact[]>([]);
  const attachedSocketRef = useRef<Socket | null>(null);
  const receiveMessageRef = useRef<((msg: any) => void) | null>(null);
  const messagesReadRef = useRef<(() => void) | null>(null);
  const unreadUpdatedRef = useRef<(() => void) | null>(null);
  const activityAddedRef = useRef<(() => void) | null>(null);
  const newNoticeRef = useRef<(() => void) | null>(null);
  const coldStartHandledRef = useRef<boolean>(false);

  // Set of recently notified dedup keys (msg_<id>, fcm_<id>, chat_<role>_<id>_<body>)
  const recentNotifiedKeysRef = useRef<Set<string>>(new Set());
  const dedupTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());

  const clearDedupState = useCallback(() => {
    dedupTimersRef.current.forEach((timer) => clearTimeout(timer));
    dedupTimersRef.current.clear();
    recentNotifiedKeysRef.current.clear();
  }, []);

  useEffect(() => {
    if (!isAuthenticated) {
      clearDedupState();
    }
  }, [isAuthenticated, clearDedupState]);

  useEffect(() => {
    return () => {
      clearDedupState();
    };
  }, [clearDedupState]);

  const markKeysNotified = useCallback((rawKeys: (string | null | undefined)[]): boolean => {
    const keys = rawKeys.filter((k): k is string => Boolean(k));
    if (keys.length === 0) return true;

    for (const k of keys) {
      if (recentNotifiedKeysRef.current.has(k)) {
        return false;
      }
    }

    for (const k of keys) {
      recentNotifiedKeysRef.current.add(k);
    }

    const timer = setTimeout(() => {
      dedupTimersRef.current.delete(timer);
      for (const k of keys) {
        recentNotifiedKeysRef.current.delete(k);
      }
    }, 15000);
    dedupTimersRef.current.add(timer);

    return true;
  }, []);

  const detachSocketListeners = useCallback(() => {
    const sock = attachedSocketRef.current;
    if (sock) {
      if (receiveMessageRef.current) {
        sock.off("receive_message", receiveMessageRef.current);
      }
      if (messagesReadRef.current) {
        sock.off("messages_read", messagesReadRef.current);
      }
      if (unreadUpdatedRef.current) {
        sock.off("unread_count_updated", unreadUpdatedRef.current);
      }
      if (activityAddedRef.current) {
        sock.off("student_activity_added", activityAddedRef.current);
      }
      if (newNoticeRef.current) {
        sock.off("new_notice", newNoticeRef.current);
        sock.off("notice_published", newNoticeRef.current);
      }
    }
    receiveMessageRef.current = null;
    messagesReadRef.current = null;
    unreadUpdatedRef.current = null;
    activityAddedRef.current = null;
    newNoticeRef.current = null;
    attachedSocketRef.current = null;
  }, []);

  const attachSocketListeners = useCallback(
    (sock: Socket) => {
      detachSocketListeners();

      const handleReceiveMessage = (msg: any) => {
        if (!msg || !isAuthenticatedRef.current) return;

        const senderIdNum = Number(msg.sender);
        const hasValidSenderId = Number.isFinite(senderIdNum);
        const senderIdKey = hasValidSenderId ? String(senderIdNum) : String(msg.sender ?? "");
        const senderRoleNormalized = String(msg.sender_role || "teacher").toLowerCase();
        const msgSenderKey = `${senderRoleNormalized}_${senderIdKey}`;

        const currentOpenChat = activeChatKeyRef.current;

        // If the student is currently inside this chat conversation, do not alert or increment
        if (currentOpenChat && currentOpenChat.toLowerCase() === msgSenderKey) {
          return;
        }

        const messagePreview =
          msg.message || (msg.file ? "📎 Sent an attachment" : "Sent you a message");

        // Unified deduplication across Socket and FCM BEFORE incrementing unread badge
        const dedupKeys: string[] = [
          `chat_${senderRoleNormalized}_${senderIdKey}_${normalizeBodyForDedup(messagePreview)}`,
        ];
        if (msg.id) {
          dedupKeys.push(`msg_${msg.id}`);
        }
        if (!markKeysNotified(dedupKeys)) {
          return;
        }

        // Increment unread badge counter only for non-duplicate messages
        setUnreadMessagesCount((prev) => prev + 1);

        const cachedContact = hasValidSenderId
          ? contactsRef.current.find(
              (c) =>
                Number(c.id) === senderIdNum &&
                String(c.role || "teacher").toLowerCase() === senderRoleNormalized
            )
          : undefined;

        const rawRoleStr = String(msg.sender_role || "").trim();
        const roleFallback = rawRoleStr
          ? rawRoleStr.charAt(0).toUpperCase() + rawRoleStr.slice(1)
          : "Teacher";

        const senderName = cachedContact?.name || msg.sender_name || roleFallback;

        Notifications.scheduleNotificationAsync({
          content: {
            title: senderName,
            body: messagePreview,
            data: {
              type: "chat",
              senderId: msg.sender,
              senderRole: senderRoleNormalized,
              senderName,
              messageId: msg.id ? String(msg.id) : undefined,
              message: messagePreview,
            },
            sound: "default",
          },
          trigger: null,
        }).catch(() => {});
      };

      const handleMessagesRead = () => {
        if (!isAuthenticatedRef.current) return;
        fetchUnreadCount();
      };

      const handleUnreadUpdated = () => {
        if (!isAuthenticatedRef.current) return;
        fetchUnreadCount();
      };

      const handleActivityAdded = () => {
        if (!isAuthenticatedRef.current) return;
        fetchDashboard();
      };

      const handleNewNotice = () => {
        if (!isAuthenticatedRef.current) return;
        fetchNotices();
        fetchDashboard();
      };

      receiveMessageRef.current = handleReceiveMessage;
      messagesReadRef.current = handleMessagesRead;
      unreadUpdatedRef.current = handleUnreadUpdated;
      activityAddedRef.current = handleActivityAdded;
      newNoticeRef.current = handleNewNotice;
      attachedSocketRef.current = sock;

      sock.on("receive_message", handleReceiveMessage);
      sock.on("messages_read", handleMessagesRead);
      sock.on("unread_count_updated", handleUnreadUpdated);
      sock.on("student_activity_added", handleActivityAdded);
      sock.on("new_notice", handleNewNotice);
      sock.on("notice_published", handleNewNotice);
    },
    [
      detachSocketListeners,
      fetchDashboard,
      fetchNotices,
      fetchUnreadCount,
      markKeysNotified,
      setUnreadMessagesCount,
    ]
  );

  // Setup push notification tap response listener (deep link on notification click)
  useEffect(() => {
    const responseSub = Notifications.addNotificationResponseReceivedListener((response) => {
      if (!isAuthenticatedRef.current) return;
      handleNotificationResponse(response);
    });
    return () => {
      responseSub.remove();
    };
  }, []);

  // Setup Firebase Cloud Messaging foreground & background-tap listeners
  useEffect(() => {
    let unsubscribeForeground = () => {};
    let unsubscribeNotificationOpened = () => {};

    const bridge = getFirebaseMessagingBridge();
    if (bridge) {
      const { module: fbMessaging, instance: messagingInstance } = bridge;

      // 1. App in foreground: schedule native system push notification
      if (typeof fbMessaging.onMessage === "function") {
        unsubscribeForeground = fbMessaging.onMessage(
          messagingInstance,
          async (remoteMessage: any) => {
            if (!isAuthenticatedRef.current) return;

            const data = remoteMessage?.data || {};
            const rawSenderId = data.senderId || data.sender_id || data.contactId;
            const isChat = data.type === "chat" || Boolean(rawSenderId);
            const senderIdNum = Number(rawSenderId);
            const senderIdKey = Number.isFinite(senderIdNum)
              ? String(senderIdNum)
              : String(rawSenderId ?? "");
            const senderRoleNorm = String(
              data.senderRole || data.sender_role || "teacher"
            ).toLowerCase();

            if (isChat && rawSenderId) {
              const chatKey = `${senderRoleNorm}_${senderIdKey}`;

              // Suppress foreground chat alerts if user is already viewing this chat,
              // even when the socket is temporarily disconnected
              if (
                activeChatKeyRef.current &&
                activeChatKeyRef.current.toLowerCase() === chatKey
              ) {
                return;
              }
            }

            const socketConnected = Boolean(getSocket()?.connected);

            // If socket is connected and this is a chat message, let the socket handler schedule it
            if (isChat && socketConnected) {
              return;
            }

            // Build unified dedup keys matching Socket handler conventions
            const title =
              remoteMessage?.notification?.title ||
              data.title ||
              data.senderName ||
              data.sender_name ||
              "Growvidya Alert";
            const body =
              remoteMessage?.notification?.body || data.body || data.message || "";
            const dedupKeys: string[] = [];

            if (remoteMessage?.messageId) {
              dedupKeys.push(`fcm_${remoteMessage.messageId}`);
            }
            if (data.messageId || data.message_id) {
              dedupKeys.push(`msg_${data.messageId || data.message_id}`);
            }
            if (isChat && rawSenderId) {
              dedupKeys.push(
                `chat_${senderRoleNorm}_${senderIdKey}_${normalizeBodyForDedup(body)}`
              );
            }

            if (dedupKeys.length > 0 && !markKeysNotified(dedupKeys)) {
              return;
            }

            if (isChat && !socketConnected) {
              fetchUnreadCount();
            }

            const hasDisplayableContent = Boolean(
              remoteMessage?.notification || data.title || data.body || data.message
            );
            if (hasDisplayableContent) {
              await Notifications.scheduleNotificationAsync({
                content: {
                  title,
                  body,
                  data,
                  sound: "default",
                },
                trigger: null,
              }).catch(() => {});
            }
          }
        );
      }

      // 2. Notification opened when app was in BACKGROUND
      if (typeof fbMessaging.onNotificationOpenedApp === "function") {
        unsubscribeNotificationOpened = fbMessaging.onNotificationOpenedApp(
          messagingInstance,
          (remoteMessage: any) => {
            if (!isAuthenticatedRef.current) return;
            if (remoteMessage?.data) {
              handleNotificationData(remoteMessage.data);
            }
          }
        );
      }
    }

    return () => {
      unsubscribeForeground();
      unsubscribeNotificationOpened();
    };
  }, [fetchUnreadCount, markKeysNotified]);

  // Handle cold-start notification taps ONLY after auth hydration succeeds (isAuthenticated && !isLoading)
  useEffect(() => {
    if (!isAuthenticated || isLoading || coldStartHandledRef.current) return;

    let cancelled = false;
    let handled = false;
    let coldStartTimer: ReturnType<typeof setTimeout> | null = null;

    const dispatchColdStart = (data: any) => {
      if (cancelled || handled || !data) return;
      handled = true;
      coldStartHandledRef.current = true;
      coldStartTimer = setTimeout(() => {
        coldStartTimer = null;
        if (!cancelled && isAuthenticatedRef.current) {
          handleNotificationData(data);
        }
      }, 150);
    };

    const checkColdStartNotifications = async () => {
      // 1. Check native Firebase Messaging initial notification
      const bridge = getFirebaseMessagingBridge();
      if (bridge && typeof bridge.module.getInitialNotification === "function") {
        const initialRemote = await bridge.module
          .getInitialNotification(bridge.instance)
          .catch(() => null);
        if (cancelled) return;
        if (initialRemote?.data) {
          dispatchColdStart(initialRemote.data);
          return;
        }
      }

      // 2. Check Expo Notifications last response (e.g. local/scheduled notifications)
      try {
        const lastResponse = await Notifications.getLastNotificationResponseAsync().catch(
          () => null
        );
        if (cancelled) return;
        const data = lastResponse?.notification?.request?.content?.data;
        if (data) {
          dispatchColdStart(data);
          return;
        }
      } catch {
        // ignore
      }

      if (!cancelled) {
        coldStartHandledRef.current = true;
      }
    };

    checkColdStartNotifications();

    return () => {
      cancelled = true;
      if (coldStartTimer) {
        clearTimeout(coldStartTimer);
        coldStartTimer = null;
      }
    };
  }, [isAuthenticated, isLoading]);

  // Load & cache contacts for sender name lookup
  useEffect(() => {
    if (!token) {
      contactsRef.current = [];
      return;
    }

    const controller = new AbortController();
    let isMounted = true;

    messageService
      .getContacts(controller.signal)
      .then((res) => {
        if (res.success && Array.isArray(res.data) && isMounted) {
          contactsRef.current = res.data;
        }
      })
      .catch(() => {});

    return () => {
      isMounted = false;
      controller.abort();
    };
  }, [token]);

  // Setup real-time socket and global incoming message handler
  useEffect(() => {
    if (!token) {
      detachSocketListeners();
      return;
    }

    let isMounted = true;

    const unsubscribeSocketChange = subscribeSocketChange((nextSocket) => {
      if (!isMounted) return;
      if (nextSocket) {
        if (attachedSocketRef.current !== nextSocket) {
          attachSocketListeners(nextSocket);
        }
      } else {
        detachSocketListeners();
      }
    });

    const setupListener = async () => {
      try {
        const socket = await connectSocket(token);
        if (!socket || !isMounted) return;

        fetchUnreadCount();
        if (attachedSocketRef.current !== socket) {
          attachSocketListeners(socket);
        }
      } catch (err) {
        console.warn("[GlobalMessageListener Error]:", err);
      }
    };

    setupListener();

    // App state listener to ensure active socket connection & re-attached listeners when foregrounded
    const handleAppStateChange = (nextAppState: AppStateStatus) => {
      if (nextAppState === "active" && token) {
        const activeSocket = getSocket();
        if (!activeSocket || !activeSocket.connected || attachedSocketRef.current !== activeSocket) {
          connectSocket(token)
            .then((reconnectedSocket) => {
              if (
                reconnectedSocket &&
                isMounted &&
                attachedSocketRef.current !== reconnectedSocket
              ) {
                attachSocketListeners(reconnectedSocket);
              }
            })
            .catch(() => {});
        }
        fetchUnreadCount();
      }
    };

    const appStateSubscription = AppState.addEventListener("change", handleAppStateChange);

    return () => {
      isMounted = false;
      unsubscribeSocketChange();
      appStateSubscription.remove();
      detachSocketListeners();
    };
  }, [token, fetchUnreadCount, attachSocketListeners, detachSocketListeners]);

  return null;
}
