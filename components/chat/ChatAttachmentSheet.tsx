import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../context/ThemeContext";
import { AppBottomSheet } from "../common/AppBottomSheet";

interface ChatAttachmentSheetProps {
  visible: boolean;
  onClose: () => void;
  onPickImage: () => void;
  onTakePhoto: () => void;
  onPickDocument: () => void;
}

export function ChatAttachmentSheet({
  visible,
  onClose,
  onPickImage,
  onTakePhoto,
  onPickDocument,
}: ChatAttachmentSheetProps) {
  const { colors, isDark } = useTheme();

  return (
    <AppBottomSheet
      visible={visible}
      onClose={onClose}
      scrollable={false}
      header={
        <Text style={[styles.attachSheetTitle, { color: colors.textPrimary }]}>
          Share Attachment
        </Text>
      }
    >
      <View style={styles.attachOptionsRow}>
        <TouchableOpacity
          style={styles.attachOption}
          onPress={onPickImage}
          activeOpacity={0.8}
        >
          <View
            style={[
              styles.attachOptionIcon,
              { backgroundColor: isDark ? "rgba(59, 130, 246, 0.16)" : "#EFF6FF" },
            ]}
          >
            <Ionicons name="image" size={24} color={isDark ? "#60A5FA" : "#3B82F6"} />
          </View>
          <Text style={[styles.attachOptionText, { color: colors.textPrimary }]}>Gallery</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.attachOption}
          onPress={onTakePhoto}
          activeOpacity={0.8}
        >
          <View
            style={[
              styles.attachOptionIcon,
              { backgroundColor: isDark ? "rgba(16, 185, 129, 0.16)" : "#F0FDF4" },
            ]}
          >
            <Ionicons name="camera" size={24} color={isDark ? "#34D399" : "#10B981"} />
          </View>
          <Text style={[styles.attachOptionText, { color: colors.textPrimary }]}>Camera</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.attachOption}
          onPress={onPickDocument}
          activeOpacity={0.8}
        >
          <View
            style={[
              styles.attachOptionIcon,
              { backgroundColor: isDark ? "rgba(236, 72, 153, 0.16)" : "#FDF2F8" },
            ]}
          >
            <Ionicons
              name="document-text"
              size={24}
              color={isDark ? "#F472B6" : "#EC4899"}
            />
          </View>
          <Text style={[styles.attachOptionText, { color: colors.textPrimary }]}>
            Document
          </Text>
        </TouchableOpacity>
      </View>
    </AppBottomSheet>
  );
}

const styles = StyleSheet.create({
  attachSheetTitle: {
    fontSize: 16,
    fontWeight: "700",
    textAlign: "center",
    marginBottom: 6,
  },
  attachOptionsRow: {
    flexDirection: "row",
    justifyContent: "space-around",
    paddingTop: 8,
    paddingBottom: 12,
  },
  attachOption: {
    alignItems: "center",
    gap: 8,
    minWidth: 80,
  },
  attachOptionIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    justifyContent: "center",
    alignItems: "center",
  },
  attachOptionText: {
    fontSize: 12,
    fontWeight: "600",
  },
});

export default ChatAttachmentSheet;
