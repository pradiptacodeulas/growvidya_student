import React, { useEffect, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../context/ThemeContext";
import { SchoolNotice } from "../../services/dashboardService";
import { formatDisplayDate } from "../../utils/dateUtils";
import { stripHtml } from "../../utils/htmlUtils";
import { AppBottomSheet } from "../common/AppBottomSheet";

export interface NoticeDetailModalProps {
  notice: SchoolNotice | null;
  onClose: () => void;
}

export function NoticeDetailModal({ notice, onClose }: NoticeDetailModalProps) {
  const { colors } = useTheme();
  const [lastNotice, setLastNotice] = useState<SchoolNotice | null>(notice);

  useEffect(() => {
    if (notice) {
      setLastNotice(notice);
    }
  }, [notice]);

  const activeNotice = notice ?? lastNotice;

  const displayTitle = activeNotice
    ? String(activeNotice.title || "").trim() || "School Notice"
    : "";

  const cleanMessage = activeNotice ? stripHtml(activeNotice.message).trim() : "";

  const formattedDate = activeNotice
    ? formatDisplayDate(
        activeNotice.publish_on || activeNotice.notice_date || activeNotice.created_at
      )
    : "";

  return (
    <AppBottomSheet
      visible={Boolean(notice)}
      onClose={onClose}
      header={
        activeNotice ? (
          <View style={styles.header}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={[styles.title, { color: colors.textPrimary }]} numberOfLines={2}>
                {displayTitle}
              </Text>
              {formattedDate ? (
                <Text style={[styles.subtitle, { color: colors.textMuted }]}>
                  {formattedDate}
                </Text>
              ) : null}
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={8}>
              <Ionicons name="close-circle-outline" size={26} color={colors.textMuted} />
            </TouchableOpacity>
          </View>
        ) : null
      }
    >
      {activeNotice ? (
        <>
          {cleanMessage ? (
            <View
              style={[
                styles.bodyBox,
                { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.bodyText, { color: colors.textPrimary }]}>{cleanMessage}</Text>
            </View>
          ) : null}

          <TouchableOpacity
            style={[styles.closeBtn, { backgroundColor: colors.primary }]}
            onPress={onClose}
            activeOpacity={0.85}
          >
            <Text style={styles.closeBtnText}>Close</Text>
          </TouchableOpacity>
        </>
      ) : null}
    </AppBottomSheet>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  title: {
    fontSize: 17,
    fontWeight: "700",
  },
  subtitle: {
    fontSize: 12,
    marginTop: 3,
  },
  bodyBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
    marginBottom: 16,
  },
  bodyText: {
    fontSize: 14,
    lineHeight: 22,
  },
  closeBtn: {
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: "center",
  },
  closeBtnText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
  },
});

export default NoticeDetailModal;
