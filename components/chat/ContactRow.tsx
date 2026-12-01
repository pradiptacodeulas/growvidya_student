import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../context/ThemeContext";
import { Contact } from "../../services/messageService";
import { Avatar } from "../Avatar";
import { formatRelativeChatTime } from "../../utils/dateUtils";

export const isAdminRole = (role?: string | null): boolean => {
  const normalized = String(role || "").toLowerCase();
  return normalized === "admin" || normalized === "superadmin" || normalized === "principal";
};

export interface ContactRowProps {
  item: Contact;
  isLastItem: boolean;
  onPress: (contact: Contact) => void;
}

export const ContactRow = React.memo(function ContactRow({
  item,
  isLastItem,
  onPress,
}: ContactRowProps) {
  const { colors, isDark } = useTheme();

  const displayName = item.name || "Unknown";
  const unread = item.unread_count || item.unread || 0;
  const hasUnread = unread > 0;
  const isAdmin = isAdminRole(item.role);
  const roleLabel = isAdmin ? "Admin" : "Teacher";
  const designation = isAdmin
    ? item.designation || "School Administration"
    : item.class_name
    ? `Class ${item.class_name}${item.section_name ? ` - ${item.section_name}` : ""}`
    : item.designation || "Subject Teacher";

  const rolePillBg = isAdmin
    ? isDark
      ? "rgba(245, 158, 11, 0.16)"
      : "#FEF3C7"
    : isDark
    ? "rgba(91, 120, 246, 0.18)"
    : colors.primaryLight;
  const rolePillColor = isAdmin
    ? isDark
      ? "#FBBF24"
      : "#B45309"
    : colors.primary;

  const hasLastMessage = Boolean(item.last_message && item.last_message.trim());
  const showOutgoingTick = Boolean(item.last_message_is_outgoing && hasLastMessage);
  const isSeen = Number(item.last_message_seen) === 1;
  const unreadRowBg = isDark ? "rgba(91, 120, 246, 0.08)" : "rgba(61, 94, 225, 0.045)";

  return (
    <TouchableOpacity
      style={[
        styles.contactRow,
        { backgroundColor: hasUnread ? unreadRowBg : colors.surface },
      ]}
      onPress={() => onPress(item)}
      activeOpacity={0.65}
    >
      <View style={styles.avatarContainer}>
        <Avatar
          name={displayName}
          picture={item.picture}
          size={50}
          style={styles.avatar}
        />
        {item.is_online && (
          <View style={[styles.onlineBadge, { borderColor: colors.surface }]} />
        )}
      </View>

      <View style={styles.contactDetails}>
        <View style={styles.topRow}>
          <Text
            style={[
              styles.contactName,
              { color: colors.textPrimary, fontWeight: hasUnread ? "700" : "600" },
            ]}
            numberOfLines={1}
          >
            {displayName}
          </Text>
          {Boolean(item.last_message_time) && (
            <Text
              style={[
                styles.timeText,
                {
                  color: hasUnread ? colors.primary : colors.textMuted,
                  fontWeight: hasUnread ? "700" : "500",
                },
              ]}
            >
              {formatRelativeChatTime(item.last_message_time)}
            </Text>
          )}
        </View>

        <View style={styles.middleRow}>
          <View style={[styles.roleBadge, { backgroundColor: rolePillBg }]}>
            <Text style={[styles.roleBadgeText, { color: rolePillColor }]}>{roleLabel}</Text>
          </View>
          <Text
            style={[styles.designationText, { color: colors.textMuted }]}
            numberOfLines={1}
          >
            {designation}
          </Text>
        </View>

        <View style={styles.bottomRow}>
          <View style={styles.lastMessageRow}>
            {showOutgoingTick && (
              <Ionicons
                name={isSeen ? "checkmark-done" : "checkmark"}
                size={15}
                color={isSeen ? colors.primary : colors.textMuted}
                style={styles.readReceiptIcon}
              />
            )}
            <Text
              style={[
                styles.lastMessageText,
                {
                  color: hasUnread
                    ? colors.textPrimary
                    : hasLastMessage
                    ? colors.textSecondary
                    : colors.textMuted,
                  fontWeight: hasUnread ? "600" : "400",
                  fontStyle: hasLastMessage ? "normal" : "italic",
                },
              ]}
              numberOfLines={1}
            >
              {hasLastMessage ? item.last_message : "No messages yet — tap to start"}
            </Text>
          </View>

          {hasUnread && (
            <View style={[styles.unreadBadge, { backgroundColor: colors.primary }]}>
              <Text style={styles.unreadBadgeText}>{unread > 99 ? "99+" : unread}</Text>
            </View>
          )}
        </View>
      </View>

      {!isLastItem && (
        <View
          style={[
            styles.rowDivider,
            {
              backgroundColor: isDark
                ? "rgba(255, 255, 255, 0.09)"
                : "rgba(15, 23, 42, 0.08)",
            },
          ]}
        />
      )}
    </TouchableOpacity>
  );
});

const styles = StyleSheet.create({
  contactRow: {
    position: "relative",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  rowDivider: {
    position: "absolute",
    left: 80,
    right: 0,
    bottom: 0,
    height: 1,
  },
  avatarContainer: {
    position: "relative",
    marginRight: 14,
  },
  avatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
  },
  onlineBadge: {
    position: "absolute",
    bottom: 1,
    right: 1,
    width: 13,
    height: 13,
    borderRadius: 6.5,
    backgroundColor: "#10B981",
    borderWidth: 2,
  },
  contactDetails: {
    flex: 1,
  },
  topRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 3,
  },
  contactName: {
    fontSize: 15.5,
    flex: 1,
    marginRight: 8,
  },
  timeText: {
    fontSize: 11.5,
  },
  middleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 4,
  },
  roleBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 5,
  },
  roleBadgeText: {
    fontSize: 10,
    fontWeight: "700",
  },
  designationText: {
    fontSize: 11.5,
    fontWeight: "500",
    flex: 1,
  },
  bottomRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  lastMessageRow: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    marginRight: 10,
  },
  readReceiptIcon: {
    marginRight: 4,
  },
  lastMessageText: {
    fontSize: 13.5,
    flex: 1,
  },
  unreadBadge: {
    minWidth: 21,
    height: 21,
    borderRadius: 10.5,
    paddingHorizontal: 6,
    justifyContent: "center",
    alignItems: "center",
  },
  unreadBadgeText: {
    color: "#FFFFFF",
    fontSize: 10.5,
    fontWeight: "700",
  },
});

export default ContactRow;
