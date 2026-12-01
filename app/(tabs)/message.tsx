import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import {
  StyleSheet,
  Text,
  View,
  FlatList,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter, useFocusEffect } from "expo-router";
import type { Socket } from "socket.io-client";
import { useTheme } from "../../context/ThemeContext";
import { useApp } from "../../context/AppContext";
import { useAuth } from "../../context/AuthContext";
import { messageService, Contact } from "../../services/messageService";
import { connectSocket, subscribeSocketChange } from "../../services/socket.service";
import { ContactRow, isAdminRole } from "../../components/chat/ContactRow";
import {
  EmptyState,
  ErrorState,
  InlineErrorBanner,
  LoadingState,
} from "../../components/common/StateView";

const normalizeRole = (role?: string | null): string =>
  String(role || "teacher").toLowerCase();

const getContactKey = (role?: string | null, id?: number | string | null): string =>
  `${normalizeRole(role)}_${Number(id || 0)}`;

export default function MessageScreen() {
  const { colors, isDark } = useTheme();
  const router = useRouter();
  const { token } = useAuth();
  const { activeChatKey, fetchUnreadCount } = useApp();

  const [contacts, setContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterMode, setFilterMode] = useState<"ALL" | "UNREAD">("ALL");

  const isMountedRef = useRef(true);
  const contactsAbortRef = useRef<AbortController | null>(null);
  const contactsRef = useRef<Contact[]>([]);
  const activeChatKeyRef = useRef<string | null>(activeChatKey);
  const hasLoadedOnceRef = useRef(false);
  const onlineUsersRef = useRef<Set<string>>(new Set());
  const hasOnlineSnapshotRef = useRef(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (contactsAbortRef.current) {
        contactsAbortRef.current.abort();
        contactsAbortRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    activeChatKeyRef.current = activeChatKey;
  }, [activeChatKey]);

  useEffect(() => {
    contactsRef.current = contacts;
  }, [contacts]);

  useEffect(() => {
    if (!token) {
      if (contactsAbortRef.current) {
        contactsAbortRef.current.abort();
        contactsAbortRef.current = null;
      }
      hasLoadedOnceRef.current = false;
      hasOnlineSnapshotRef.current = false;
      onlineUsersRef.current.clear();
      contactsRef.current = [];
      setContacts([]);
      setError(null);
      setLoading(false);
      setRefreshing(false);
    }
  }, [token]);

  const loadContacts = useCallback(async (silent = false) => {
    if (!isMountedRef.current) return;

    if (contactsAbortRef.current) {
      contactsAbortRef.current.abort();
    }
    const controller = new AbortController();
    contactsAbortRef.current = controller;

    if (!silent) setLoading(true);
    setError(null);
    try {
      const res = await messageService.getContacts(controller.signal);
      if (!isMountedRef.current || res.aborted || controller.signal.aborted) return;

      if (res.success && Array.isArray(res.data)) {
        const merged = res.data.map((c) => {
          const key = getContactKey(c.role, c.id);
          if (hasOnlineSnapshotRef.current) {
            return { ...c, is_online: onlineUsersRef.current.has(key) };
          }
          if (c.is_online) {
            onlineUsersRef.current.add(key);
          }
          return c;
        });
        contactsRef.current = merged;
        setContacts(merged);
        hasLoadedOnceRef.current = true;
      } else {
        setError(res.message || "Failed to load conversations.");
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
      console.warn("Failed to load contacts:", err);
      setError(err?.message || "Unable to load conversations. Please try again.");
    } finally {
      if (isMountedRef.current && !controller.signal.aborted) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  // Single focus-driven fetch with AbortController, gated on active auth token
  useFocusEffect(
    useCallback(() => {
      if (!token) return;
      loadContacts(hasLoadedOnceRef.current);
      fetchUnreadCount();
      return () => {
        if (contactsAbortRef.current) {
          contactsAbortRef.current.abort();
          contactsAbortRef.current = null;
        }
      };
    }, [token, loadContacts, fetchUnreadCount])
  );

  // Real-time socket event handlers with automatic re-attach on socket replacement / reconnect
  useEffect(() => {
    if (!token) return;
    let isEffectActive = true;
    let activeSocket: Socket | null = null;
    let detachListeners: (() => void) | null = null;

    const handleReceive = (newMsg: any) => {
      if (!newMsg || !isMountedRef.current) return;
      const senderId = Number(newMsg.sender);
      const senderRole = normalizeRole(newMsg.sender_role);
      const senderKey = getContactKey(senderRole, senderId);
      const isInActiveChat =
        Boolean(activeChatKeyRef.current) &&
        String(activeChatKeyRef.current).toLowerCase() === senderKey;

      const existsInState = contactsRef.current.some(
        (c) => getContactKey(c.role, c.id) === senderKey
      );

      if (!existsInState) {
        loadContacts(true);
      } else {
        setContacts((prev) => {
          const idx = prev.findIndex((c) => getContactKey(c.role, c.id) === senderKey);
          if (idx < 0) return prev;
          const copy = [...prev];
          const found = copy[idx];
          const nextUnread = isInActiveChat
            ? 0
            : (found.unread_count || found.unread || 0) + 1;
          const updated: Contact = {
            ...found,
            last_message: newMsg.message || (newMsg.file ? "Sent an attachment" : ""),
            last_message_time: newMsg.time || new Date().toISOString(),
            last_message_is_outgoing: false,
            last_message_seen: isInActiveChat ? 1 : 0,
            unread_count: nextUnread,
            unread: nextUnread,
          };
          copy.splice(idx, 1);
          return [updated, ...copy];
        });
      }

      if (!isInActiveChat) {
        fetchUnreadCount();
      }
    };

    const handleMessageSent = (newMsg: any) => {
      if (!newMsg || !isMountedRef.current) return;
      const receiverId = Number(newMsg.reciver);
      const receiverRole = normalizeRole(newMsg.receiver_role);
      const receiverKey = getContactKey(receiverRole, receiverId);

      const existsInState = contactsRef.current.some(
        (c) => getContactKey(c.role, c.id) === receiverKey
      );

      if (!existsInState) {
        loadContacts(true);
        return;
      }

      setContacts((prev) => {
        const idx = prev.findIndex((c) => getContactKey(c.role, c.id) === receiverKey);
        if (idx < 0) return prev;
        const copy = [...prev];
        const found = copy[idx];
        const updated: Contact = {
          ...found,
          last_message: newMsg.message || (newMsg.file ? "Sent an attachment" : ""),
          last_message_time: newMsg.time || new Date().toISOString(),
          last_message_is_outgoing: true,
          last_message_seen: Number(newMsg.seen || 0),
        };
        copy.splice(idx, 1);
        return [updated, ...copy];
      });
    };

    const handleMessageDeleted = () => {
      if (!isMountedRef.current) return;
      loadContacts(true);
    };

    const handleOnlineList = (onlineKeys: string[]) => {
      if (!Array.isArray(onlineKeys) || !isMountedRef.current) return;
      onlineUsersRef.current = new Set(onlineKeys.map((k) => String(k).toLowerCase()));
      hasOnlineSnapshotRef.current = true;
      setContacts((prev) =>
        prev.map((c) => {
          const key = getContactKey(c.role, c.id);
          return { ...c, is_online: onlineUsersRef.current.has(key) };
        })
      );
    };

    const handleUserOnline = (data: any) => {
      if (!data?.userId || !isMountedRef.current) return;
      const key = getContactKey(data.role, data.userId);
      onlineUsersRef.current.add(key);
      setContacts((prev) =>
        prev.map((c) => (getContactKey(c.role, c.id) === key ? { ...c, is_online: true } : c))
      );
    };

    const handleUserOffline = (data: any) => {
      if (!data?.userId || !isMountedRef.current) return;
      const key = getContactKey(data.role, data.userId);
      onlineUsersRef.current.delete(key);
      setContacts((prev) =>
        prev.map((c) => (getContactKey(c.role, c.id) === key ? { ...c, is_online: false } : c))
      );
    };

    // Remote contact read the student's outgoing messages -> only mark last_message_seen: 1
    const handleMessagesRead = (data: any) => {
      if (!data?.readerId || !isMountedRef.current) return;
      const readerKey = getContactKey(data.readerRole, data.readerId);
      setContacts((prev) =>
        prev.map((c) =>
          getContactKey(c.role, c.id) === readerKey ? { ...c, last_message_seen: 1 } : c
        )
      );
    };

    // Student read incoming messages (possibly on another session) -> zero unread for that sender
    const handleUnreadCountUpdated = (data: any) => {
      if (!isMountedRef.current) return;
      if (data?.senderId) {
        const senderKey = getContactKey(data.senderRole, data.senderId);
        setContacts((prev) =>
          prev.map((c) =>
            getContactKey(c.role, c.id) === senderKey
              ? { ...c, unread_count: 0, unread: 0 }
              : c
          )
        );
      }
      fetchUnreadCount();
    };

    const handleReconnect = () => {
      if (!isMountedRef.current || !hasLoadedOnceRef.current) return;
      loadContacts(true);
      fetchUnreadCount();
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
      sock.on("message_deleted", handleMessageDeleted);
      sock.on("online_users_list", handleOnlineList);
      sock.on("user_online", handleUserOnline);
      sock.on("user_offline", handleUserOffline);
      sock.on("messages_read", handleMessagesRead);
      sock.on("unread_count_updated", handleUnreadCountUpdated);

      detachListeners = () => {
        sock.off("connect", handleReconnect);
        sock.off("receive_message", handleReceive);
        sock.off("message_sent", handleMessageSent);
        sock.off("message_deleted", handleMessageDeleted);
        sock.off("online_users_list", handleOnlineList);
        sock.off("user_online", handleUserOnline);
        sock.off("user_offline", handleUserOffline);
        sock.off("messages_read", handleMessagesRead);
        sock.off("unread_count_updated", handleUnreadCountUpdated);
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
  }, [token, loadContacts, fetchUnreadCount]);

  const unreadConversationsCount = useMemo(
    () => contacts.filter((c) => (c.unread_count || c.unread || 0) > 0).length,
    [contacts]
  );

  const filteredContacts = useMemo(() => {
    const trimmedQuery = searchQuery.trim();
    const q = trimmedQuery.toLowerCase();
    return contacts.filter((c) => {
      const roleLabel = isAdminRole(c.role) ? "admin" : "teacher";
      const matchesSearch =
        q === "" ||
        String(c.name || "").toLowerCase().includes(q) ||
        roleLabel.includes(q) ||
        String(c.designation || "").toLowerCase().includes(q) ||
        String(c.class_name || "").toLowerCase().includes(q) ||
        String(c.code || "").toLowerCase().includes(q) ||
        String(c.phone || "").includes(trimmedQuery);

      if (!matchesSearch) return false;

      if (filterMode === "UNREAD") {
        return (c.unread_count || c.unread || 0) > 0;
      }
      return true;
    });
  }, [contacts, searchQuery, filterMode]);

  const handleOpenChat = useCallback(
    (contact: Contact) => {
      router.push({
        pathname: "/chat/[id]",
        params: {
          id: String(contact.id),
          role: normalizeRole(contact.role),
          name: contact.name || "",
          picture: contact.picture || "",
          code: contact.code || "",
          className: contact.class_name || "",
          sectionName: contact.section_name || "",
        },
      });
    },
    [router]
  );

  const renderContactItem = useCallback(
    ({ item, index }: { item: Contact; index: number }) => (
      <ContactRow
        item={item}
        isLastItem={index === filteredContacts.length - 1}
        onPress={handleOpenChat}
      />
    ),
    [filteredContacts.length, handleOpenChat]
  );

  const keyExtractor = useCallback(
    (item: Contact) => getContactKey(item.role, item.id),
    []
  );

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.surface }]}
      edges={["top", "left", "right"]}
    >
      {/* Fixed Header with Search & Filter */}
      <View style={[styles.header, { backgroundColor: colors.surface }]}>
        <View style={styles.headerRow}>
          <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>Messages</Text>
          {loading && contacts.length > 0 && (
            <ActivityIndicator size="small" color={colors.primary} />
          )}
        </View>

        {/* Search Bar */}
        <View
          style={[
            styles.searchBox,
            {
              backgroundColor: colors.surfaceSubtle,
              borderColor: isDark ? colors.border : "transparent",
            },
          ]}
        >
          <Ionicons
            name="search-outline"
            size={18}
            color={colors.textMuted}
            style={styles.searchIcon}
          />
          <TextInput
            placeholder="Search teachers or admins..."
            placeholderTextColor={colors.textMuted}
            value={searchQuery}
            onChangeText={setSearchQuery}
            style={[styles.searchInput, { color: colors.textPrimary }]}
            returnKeyType="search"
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity
              onPress={() => setSearchQuery("")}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons name="close-circle" size={18} color={colors.textMuted} />
            </TouchableOpacity>
          )}
        </View>

        {/* Filter Chips */}
        <View style={styles.filterRow}>
          <TouchableOpacity
            style={[
              styles.filterChip,
              {
                backgroundColor: filterMode === "ALL" ? colors.primary : colors.surfaceSubtle,
                borderColor: filterMode === "ALL" ? colors.primary : colors.border,
              },
            ]}
            onPress={() => setFilterMode("ALL")}
            activeOpacity={0.75}
          >
            <Text
              style={[
                styles.filterChipText,
                { color: filterMode === "ALL" ? "#FFFFFF" : colors.textSecondary },
              ]}
            >
              All ({contacts.length})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.filterChip,
              {
                backgroundColor: filterMode === "UNREAD" ? colors.primary : colors.surfaceSubtle,
                borderColor: filterMode === "UNREAD" ? colors.primary : colors.border,
              },
            ]}
            onPress={() => setFilterMode("UNREAD")}
            activeOpacity={0.75}
          >
            <Text
              style={[
                styles.filterChipText,
                { color: filterMode === "UNREAD" ? "#FFFFFF" : colors.textSecondary },
              ]}
            >
              {unreadConversationsCount > 0
                ? `Unread (${unreadConversationsCount})`
                : "Unread"}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {error && contacts.length > 0 && (
        <InlineErrorBanner
          message={error}
          onRetry={() => loadContacts(true)}
        />
      )}

      {/* Unified Conversation List */}
      <FlatList
        data={filteredContacts}
        keyExtractor={keyExtractor}
        renderItem={renderContactItem}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.listContent,
          filteredContacts.length === 0 && styles.listContentEmpty,
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadContacts(true);
              fetchUnreadCount();
            }}
            colors={[colors.primary]}
            tintColor={colors.primary}
          />
        }
        ListEmptyComponent={
          loading && contacts.length === 0 ? (
            <LoadingState message="Loading conversations..." />
          ) : error ? (
            <View style={styles.stateWrap}>
              <ErrorState
                title="Could Not Load Messages"
                message={error}
                onRetry={() => loadContacts(false)}
              />
            </View>
          ) : (
            <View style={styles.stateWrap}>
              <EmptyState
                icon="chatbubbles-outline"
                title="No Conversations Found"
                subtitle={
                  searchQuery
                    ? `No teachers or admins matching "${searchQuery}".`
                    : filterMode === "UNREAD"
                    ? "You have no unread messages."
                    : "Your teachers and school admins will appear here once available."
                }
                actionLabel={
                  searchQuery || filterMode === "UNREAD" ? "Show All" : undefined
                }
                onAction={
                  searchQuery || filterMode === "UNREAD"
                    ? () => {
                        setSearchQuery("");
                        setFilterMode("ALL");
                      }
                    : undefined
                }
              />
            </View>
          )
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: "700",
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    marginBottom: 10,
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
  },
  filterRow: {
    flexDirection: "row",
    gap: 8,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: "600",
  },
  listContent: {
    paddingBottom: 24,
  },
  listContentEmpty: {
    flexGrow: 1,
  },
  stateWrap: {
    paddingHorizontal: 16,
  },
});
