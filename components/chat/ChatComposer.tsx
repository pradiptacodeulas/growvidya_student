import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../context/ThemeContext";
import { formatFileSize } from "../../utils/fileUtils";

export interface SelectedAttachment {
  uri: string;
  name: string;
  type: string;
  size?: number;
}

export interface ChatComposerProps {
  inputText: string;
  selectedAttachment: SelectedAttachment | null;
  isBusySending: boolean;
  onChangeText: (text: string) => void;
  onSend: () => void;
  onOpenAttachMenu: () => void;
  onRemoveAttachment: () => void;
}

export const ChatComposer = React.memo(function ChatComposer({
  inputText,
  selectedAttachment,
  isBusySending,
  onChangeText,
  onSend,
  onOpenAttachMenu,
  onRemoveAttachment,
}: ChatComposerProps) {
  const { colors, isDark } = useTheme();
  const [isMultiline, setIsMultiline] = useState(false);

  useEffect(() => {
    if (!inputText) {
      setIsMultiline(false);
    }
  }, [inputText]);

  const hasContentToSend = inputText.trim().length > 0 || Boolean(selectedAttachment);
  const composerSurfaceBg = isDark ? "#1B2232" : colors.surface;
  const isImagePreview =
    Boolean(selectedAttachment) &&
    selectedAttachment!.type.toLowerCase().startsWith("image/") &&
    !selectedAttachment!.type.toLowerCase().includes("svg");
  const alignTopOnAndroid = isMultiline || inputText.includes("\n");

  return (
    <>
      {/* Selected Attachment Preview Bar */}
      {selectedAttachment && (
        <View
          style={[
            styles.attachmentPreviewBar,
            {
              backgroundColor: colors.surface,
              borderColor: isDark ? colors.border : "rgba(0, 0, 0, 0.08)",
              shadowColor: "#000000",
              shadowOpacity: isDark ? 0.2 : 0.06,
            },
          ]}
        >
          {isImagePreview ? (
            <Image
              source={{ uri: selectedAttachment.uri }}
              style={styles.previewThumbnail}
              resizeMode="cover"
            />
          ) : (
            <View
              style={[
                styles.previewIconWrap,
                { backgroundColor: isDark ? colors.surfaceSubtle : "#EFF6FF" },
              ]}
            >
              <Ionicons name="document-text" size={18} color={colors.primary} />
            </View>
          )}
          <View style={styles.previewInfo}>
            <Text style={[styles.previewName, { color: colors.textPrimary }]} numberOfLines={1}>
              {selectedAttachment.name}
            </Text>
            {selectedAttachment.size ? (
              <Text style={[styles.previewSize, { color: colors.textMuted }]}>
                {formatFileSize(selectedAttachment.size)}
              </Text>
            ) : null}
          </View>
          <TouchableOpacity
            onPress={onRemoveAttachment}
            style={styles.removeAttachBtn}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            disabled={isBusySending}
          >
            <Ionicons name="close-circle" size={20} color={colors.textMuted} />
          </TouchableOpacity>
        </View>
      )}

      {/* Floating Bottom Input Area */}
      <View style={styles.inputContainer}>
        <View
          style={[
            styles.inputWrapper,
            {
              backgroundColor: composerSurfaceBg,
              borderColor: isDark ? colors.border : "rgba(15, 23, 42, 0.08)",
              shadowOpacity: isDark ? 0.16 : 0.05,
            },
          ]}
        >
          <TouchableOpacity
            style={styles.attachIconButton}
            onPress={onOpenAttachMenu}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            disabled={isBusySending}
            activeOpacity={0.7}
          >
            <Ionicons name="add-circle" size={26} color={colors.primary} />
          </TouchableOpacity>

          <TextInput
            style={[styles.textInput, { color: colors.textPrimary }]}
            placeholder={selectedAttachment ? "Add a caption..." : "Type a message..."}
            placeholderTextColor={colors.textMuted}
            value={inputText}
            onChangeText={onChangeText}
            editable={!isBusySending}
            multiline
            maxLength={1000}
            textAlignVertical={alignTopOnAndroid ? "top" : "center"}
            onContentSizeChange={(e) => {
              const height = e.nativeEvent.contentSize.height;
              setIsMultiline(height > 36);
            }}
          />
        </View>

        <TouchableOpacity
          style={[
            styles.sendButton,
            {
              backgroundColor:
                hasContentToSend || isBusySending
                  ? colors.primary
                  : isDark
                  ? colors.surfaceSubtle
                  : "#E2E8F0",
              shadowColor: hasContentToSend || isBusySending ? colors.primary : "#000000",
              shadowOpacity: hasContentToSend || isBusySending ? 0.18 : 0.04,
            },
          ]}
          onPress={onSend}
          disabled={!hasContentToSend || isBusySending}
          activeOpacity={0.8}
        >
          {isBusySending ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Ionicons
              name="send"
              size={18}
              color={hasContentToSend ? "#FFFFFF" : colors.textMuted}
              style={styles.sendIconOffset}
            />
          )}
        </TouchableOpacity>
      </View>
    </>
  );
});

const styles = StyleSheet.create({
  attachmentPreviewBar: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 12,
    marginBottom: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
    borderWidth: 1,
    shadowOffset: { width: 0, height: 1 },
    shadowRadius: 2,
    elevation: 2,
    gap: 10,
  },
  previewThumbnail: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: "rgba(0, 0, 0, 0.06)",
  },
  previewIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 8,
    justifyContent: "center",
    alignItems: "center",
  },
  previewInfo: {
    flex: 1,
  },
  previewName: {
    fontSize: 13,
    fontWeight: "600",
  },
  previewSize: {
    fontSize: 11,
    marginTop: 2,
  },
  removeAttachBtn: {
    padding: 4,
  },
  inputContainer: {
    flexDirection: "row",
    alignItems: "flex-end",
    paddingHorizontal: 12,
    paddingTop: 6,
    backgroundColor: "transparent",
  },
  inputWrapper: {
    flex: 1,
    marginRight: 8,
    borderRadius: 24,
    borderWidth: 1,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 1 },
    shadowRadius: 3,
    elevation: 1,
    flexDirection: "row",
    alignItems: "flex-end",
  },
  attachIconButton: {
    paddingLeft: 10,
    paddingRight: 4,
    height: 44,
    justifyContent: "center",
    alignItems: "center",
  },
  textInput: {
    flex: 1,
    minHeight: 44,
    maxHeight: 110,
    paddingLeft: 4,
    paddingRight: 14,
    paddingTop: Platform.OS === "ios" ? 12 : 10,
    paddingBottom: Platform.OS === "ios" ? 12 : 10,
    fontSize: 15,
    lineHeight: 20,
  },
  sendButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: "center",
    alignItems: "center",
    shadowOffset: { width: 0, height: 1 },
    shadowRadius: 2,
    elevation: 1,
  },
  sendIconOffset: {
    marginLeft: 2,
  },
});

export default ChatComposer;
