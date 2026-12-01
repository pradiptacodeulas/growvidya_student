import React, { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Image, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../context/ThemeContext";
import { ChatMessage } from "../../services/messageService";
import { getFileUrl } from "../../services/apiClient";
import {
  formatBubbleTime,
  formatDateSeparatorLabel,
  getDateKey,
} from "../../utils/dateUtils";
import { getEmojiInfo, splitEmojiSegments } from "../../utils/emojiUtils";
import {
  extractDisplayFilename,
  extractSafeFilename,
  stripUrlQuery,
} from "../../utils/fileUtils";

interface ChatMessageBubbleProps {
  item: ChatMessage;
  olderMessage: ChatMessage | null;
  isOutgoing: boolean;
  isSameSenderAsAbove: boolean;
  isDownloaded: boolean;
  isDownloading: boolean;
  onLongPress: (item: ChatMessage) => void;
  onPreviewImage: (url: string) => void;
  onOpenDocument: (url: string, filename: string, fileType?: string) => void;
  onDownloadFile: (url: string, filename: string, fileType?: string) => void;
}

const MAX_BUBBLELESS_EMOJI_COUNT = 5;

function getBubblelessEmojiSize(count: number): number {
  if (count === 1) return 44;
  if (count === 2) return 38;
  if (count <= 4) return 30;
  return 24;
}

export const ChatMessageBubble = React.memo(function ChatMessageBubble({
  item,
  olderMessage,
  isOutgoing,
  isSameSenderAsAbove,
  isDownloaded,
  isDownloading,
  onLongPress,
  onPreviewImage,
  onOpenDocument,
  onDownloadFile,
}: ChatMessageBubbleProps) {
  const { colors, isDark } = useTheme();
  const [imageLoadFailed, setImageLoadFailed] = useState(false);

  const isDeleted = Number(item.status) === 0;
  const resolvedFileUrl = !isDeleted && item.file ? getFileUrl(item.file) : "";
  const fileFullUrl = resolvedFileUrl || null;
  const cleanFilePath = item.file ? stripUrlQuery(item.file) : "";
  const normalizedFileType = (item.file_type || "").toLowerCase();
  const isSvg =
    normalizedFileType.includes("svg") || /\.svg$/i.test(cleanFilePath);
  const isImage =
    !isDeleted &&
    Boolean(fileFullUrl) &&
    !isSvg &&
    (normalizedFileType.startsWith("image/") ||
      /\.(png|jpe?g|webp|gif)$/i.test(cleanFilePath));
  const isDoc = !isDeleted && Boolean(fileFullUrl) && !isImage;
  const messageText = item.message || "";
  const hasCaption = Boolean(item.message && item.message.trim().length > 0);
  const isImageOnly = isImage && !hasCaption && !isDoc;
  const hasAttachment = isImage || isDoc;

  useEffect(() => {
    setImageLoadFailed(false);
  }, [fileFullUrl]);

  const emojiInfo = useMemo(() => {
    if (isDeleted || hasAttachment || !hasCaption) {
      return { isEmojiOnly: false, count: 0 };
    }
    return getEmojiInfo(messageText);
  }, [isDeleted, hasAttachment, hasCaption, messageText]);

  const isBubblelessEmoji =
    emojiInfo.isEmojiOnly && emojiInfo.count <= MAX_BUBBLELESS_EMOJI_COUNT;

  const inlineSegments = useMemo(() => {
    if (isDeleted || isBubblelessEmoji || !hasCaption) {
      return null;
    }
    const segments = splitEmojiSegments(messageText);
    return segments.some((seg) => seg.isEmoji) ? segments : null;
  }, [isDeleted, isBubblelessEmoji, hasCaption, messageText]);

  const currentTimestamp = item.time || item.created_at;
  const currentDateKey = getDateKey(currentTimestamp);
  const olderDateKey = olderMessage
    ? getDateKey(olderMessage.time || olderMessage.created_at)
    : "";
  const showDateSeparator = Boolean(currentDateKey) && currentDateKey !== olderDateKey;
  const dateSeparatorLabel = showDateSeparator
    ? formatDateSeparatorLabel(currentTimestamp)
    : "";

  const timeLabel = formatBubbleTime(item.time || item.created_at);

  const renderMeta = (
    variant: "default" | "imageOverlay" | "emojiOnly" | "singleEmoji" = "default"
  ) => {
    const isOverlay = variant === "imageOverlay";
    const isEmojiCanvas = variant === "emojiOnly" || variant === "singleEmoji";
    const isSingleEmoji = variant === "singleEmoji";
    const isSeen = Number(item.seen) === 1;

    const timeColor = isOverlay
      ? "#FFFFFF"
      : isEmojiCanvas
      ? colors.textSecondary
      : isDeleted
      ? colors.textMuted
      : isOutgoing
      ? "rgba(255, 255, 255, 0.78)"
      : colors.textMuted;

    const mutedTickColor = isOverlay
      ? "rgba(255, 255, 255, 0.9)"
      : isEmojiCanvas
      ? colors.textSecondary
      : "rgba(255, 255, 255, 0.78)";

    const seenTickColor = isEmojiCanvas ? colors.primary : "#67E8F9";

    return (
      <View
        style={[
          styles.metaRow,
          !isSingleEmoji && !isOverlay && styles.metaRowAutoLeft,
          isOverlay && styles.imageMetaPill,
          isEmojiCanvas && [
            styles.emojiMetaPill,
            {
              backgroundColor: isDark
                ? "rgba(255, 255, 255, 0.08)"
                : "rgba(15, 23, 42, 0.06)",
            },
          ],
          variant === "emojiOnly" && styles.emojiMetaRow,
          isSingleEmoji && styles.singleEmojiMetaRow,
        ]}
      >
        <Text style={[styles.bubbleTime, { color: timeColor }]} numberOfLines={1}>
          {timeLabel}
        </Text>
        {!isDeleted && isOutgoing && (
          <View style={styles.checkIconWrapper}>
            {item.sending ? (
              <Ionicons name="time-outline" size={12} color={mutedTickColor} />
            ) : isSeen ? (
              <Ionicons name="checkmark-done" size={14} color={seenTickColor} />
            ) : (
              <Ionicons name="checkmark" size={14} color={mutedTickColor} />
            )}
          </View>
        )}
      </View>
    );
  };

  const isGroupedSpacing =
    showDateSeparator || !olderMessage || isSameSenderAsAbove;

  const emojiFontSize = isBubblelessEmoji ? getBubblelessEmojiSize(emojiInfo.count) : 14;
  const emojiLineHeight = Math.round(emojiFontSize * 1.25);

  return (
    <View style={styles.messageItemContainer}>
      {showDateSeparator && Boolean(dateSeparatorLabel) && (
        <View style={styles.dateSeparatorWrap}>
          <View
            style={[
              styles.dateSeparatorPill,
              {
                backgroundColor: isDark ? colors.surfaceSubtle : "#E2E8F0",
                borderColor: colors.border,
              },
            ]}
          >
            <Text style={[styles.dateSeparatorText, { color: colors.textSecondary }]}>
              {dateSeparatorLabel}
            </Text>
          </View>
        </View>
      )}

      <View
        style={[
          styles.messageRow,
          isGroupedSpacing ? styles.groupedMessageRow : styles.separatedMessageRow,
          isOutgoing ? styles.outgoingRow : styles.incomingRow,
        ]}
      >
        {isBubblelessEmoji ? (
          <TouchableOpacity
            activeOpacity={0.8}
            onLongPress={() => onLongPress(item)}
            delayLongPress={300}
            style={styles.emojiOnlyContainer}
          >
            <View
              style={
                emojiInfo.count === 1
                  ? [
                      styles.singleEmojiColumn,
                      isOutgoing ? styles.singleEmojiOutgoing : styles.singleEmojiIncoming,
                    ]
                  : styles.emojiInlineRow
              }
            >
              <Text
                style={{
                  fontSize: emojiFontSize,
                  lineHeight: emojiLineHeight,
                }}
              >
                {messageText.trim()}
              </Text>
              {renderMeta(emojiInfo.count === 1 ? "singleEmoji" : "emojiOnly")}
            </View>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            activeOpacity={0.9}
            disabled={isDeleted}
            onLongPress={isDeleted ? undefined : () => onLongPress(item)}
            delayLongPress={300}
            style={[
              styles.bubble,
              isImageOnly && styles.imageOnlyBubble,
              isDeleted
                ? [
                    isOutgoing ? styles.outgoingBubble : styles.incomingBubble,
                    {
                      backgroundColor: isDark ? colors.surfaceSubtle : "#F1F5F9",
                      borderColor: colors.border,
                      borderWidth: 1,
                      borderStyle: "dashed" as const,
                    },
                  ]
                : isOutgoing
                ? [styles.outgoingBubble, { backgroundColor: colors.primary }]
                : [
                    styles.incomingBubble,
                    !isDark && styles.incomingBubbleShadow,
                    {
                      backgroundColor: isDark ? "#1D2434" : colors.surface,
                      borderColor: colors.border,
                    },
                  ],
            ]}
          >
            {isDeleted ? (
              <View style={styles.inlineTextRow}>
                <View style={styles.deletedRow}>
                  <Ionicons name="ban-outline" size={13} color={colors.textMuted} />
                  <Text
                    style={[
                      styles.messageText,
                      styles.deletedText,
                      {
                        color: colors.textMuted,
                        fontStyle: "italic",
                      },
                    ]}
                  >
                    {item.message || "This message was deleted"}
                  </Text>
                </View>
                {renderMeta()}
              </View>
            ) : (
              <>
                {isImage && fileFullUrl && (
                  <TouchableOpacity
                    activeOpacity={0.9}
                    onPress={() => onPreviewImage(fileFullUrl)}
                    onLongPress={() => onLongPress(item)}
                    delayLongPress={300}
                    style={[
                      styles.attachmentImageWrapper,
                      isImageOnly && styles.attachmentImageOnly,
                    ]}
                  >
                    {imageLoadFailed ? (
                      <View
                        style={[
                          styles.imageErrorPlaceholder,
                          {
                            backgroundColor: isDark
                              ? "rgba(255, 255, 255, 0.08)"
                              : "rgba(15, 23, 42, 0.06)",
                          },
                        ]}
                      >
                        <Ionicons
                          name="image-outline"
                          size={28}
                          color={isOutgoing ? "rgba(255, 255, 255, 0.8)" : colors.textMuted}
                        />
                        <Text
                          style={[
                            styles.imageErrorText,
                            {
                              color: isOutgoing ? "rgba(255, 255, 255, 0.85)" : colors.textMuted,
                            },
                          ]}
                        >
                          Failed to load image
                        </Text>
                      </View>
                    ) : (
                      <Image
                        source={{ uri: fileFullUrl }}
                        style={styles.attachmentImage}
                        resizeMode="cover"
                        onError={() => setImageLoadFailed(true)}
                      />
                    )}
                    {isImageOnly && renderMeta("imageOverlay")}
                  </TouchableOpacity>
                )}

                {isDoc && fileFullUrl && (
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={() =>
                      onOpenDocument(
                        fileFullUrl,
                        extractSafeFilename(item.file, "document"),
                        item.file_type || undefined
                      )
                    }
                    onLongPress={() => onLongPress(item)}
                    delayLongPress={300}
                    style={[
                      styles.docAttachment,
                      !hasCaption && styles.docAttachmentNoMargin,
                      {
                        backgroundColor: isOutgoing
                          ? "rgba(255, 255, 255, 0.16)"
                          : colors.surfaceSubtle,
                        borderColor: isOutgoing
                          ? "rgba(255, 255, 255, 0.25)"
                          : colors.border,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.docIconWrapper,
                        {
                          backgroundColor: isOutgoing
                            ? "rgba(255, 255, 255, 0.25)"
                            : isDark
                            ? colors.primary + "22"
                            : "#EFF6FF",
                        },
                      ]}
                    >
                      <Ionicons
                        name="document-text"
                        size={20}
                        color={isOutgoing ? "#FFFFFF" : colors.primary}
                      />
                    </View>
                    <View style={styles.docInfo}>
                      <Text
                        style={[
                          styles.docName,
                          { color: isOutgoing ? "#FFFFFF" : colors.textPrimary },
                        ]}
                        numberOfLines={1}
                      >
                        {extractDisplayFilename(item.file, "Document")}
                      </Text>
                      <Text
                        style={[
                          styles.docAction,
                          {
                            color: isOutgoing
                              ? "rgba(255, 255, 255, 0.85)"
                              : colors.primary,
                          },
                        ]}
                      >
                        Tap to open in viewer
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={styles.docDownloadBtn}
                      onPress={() =>
                        onDownloadFile(
                          fileFullUrl,
                          extractSafeFilename(item.file, "document"),
                          item.file_type || undefined
                        )
                      }
                      onLongPress={() => onLongPress(item)}
                      delayLongPress={300}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      disabled={isDownloading}
                    >
                      {isDownloading ? (
                        <ActivityIndicator
                          size="small"
                          color={isOutgoing ? "#FFFFFF" : colors.primary}
                        />
                      ) : isDownloaded ? (
                        <Ionicons
                          name="checkmark-circle"
                          size={22}
                          color={isOutgoing ? "#6EE7B7" : "#10B981"}
                        />
                      ) : (
                        <Ionicons
                          name="arrow-down-circle-outline"
                          size={22}
                          color={isOutgoing ? "rgba(255, 255, 255, 0.95)" : colors.primary}
                        />
                      )}
                    </TouchableOpacity>
                  </TouchableOpacity>
                )}

                {hasCaption ? (
                  <View
                    style={[
                      styles.inlineTextRow,
                      hasAttachment && styles.captionSpacing,
                    ]}
                  >
                    {inlineSegments ? (
                      <Text
                        style={[
                          styles.messageText,
                          styles.messageTextWithEmoji,
                          { color: isOutgoing ? "#FFFFFF" : colors.textPrimary },
                        ]}
                      >
                        {inlineSegments.map((seg, idx) =>
                          seg.isEmoji ? (
                            <Text key={idx} style={styles.inlineEmojiText}>
                              {seg.text}
                            </Text>
                          ) : (
                            seg.text
                          )
                        )}
                      </Text>
                    ) : (
                      <Text
                        style={[
                          styles.messageText,
                          { color: isOutgoing ? "#FFFFFF" : colors.textPrimary },
                        ]}
                      >
                        {messageText}
                      </Text>
                    )}
                    {renderMeta()}
                  </View>
                ) : !isImageOnly ? (
                  <View style={styles.docOnlyMetaWrap}>{renderMeta()}</View>
                ) : null}
              </>
            )}
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  messageItemContainer: {
    width: "100%",
  },
  dateSeparatorWrap: {
    alignItems: "center",
    marginTop: 12,
    marginBottom: 6,
  },
  dateSeparatorPill: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
  },
  dateSeparatorText: {
    fontSize: 11,
    fontWeight: "600",
  },
  messageRow: {
    flexDirection: "row",
    maxWidth: "82%",
  },
  groupedMessageRow: {
    marginTop: 2,
  },
  separatedMessageRow: {
    marginTop: 10,
  },
  outgoingRow: {
    alignSelf: "flex-end",
    justifyContent: "flex-end",
  },
  incomingRow: {
    alignSelf: "flex-start",
    justifyContent: "flex-start",
  },
  emojiOnlyContainer: {
    backgroundColor: "transparent",
    paddingHorizontal: 4,
    paddingVertical: 2,
    maxWidth: "100%",
  },
  emojiInlineRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-end",
    justifyContent: "flex-end",
    columnGap: 6,
    rowGap: 2,
  },
  singleEmojiColumn: {
    flexDirection: "column",
  },
  singleEmojiOutgoing: {
    alignItems: "flex-end",
  },
  singleEmojiIncoming: {
    alignItems: "flex-start",
  },
  emojiMetaPill: {
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 10,
  },
  emojiMetaRow: {
    marginBottom: 4,
  },
  singleEmojiMetaRow: {
    marginTop: 4,
  },
  bubble: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 18,
    maxWidth: "100%",
  },
  imageOnlyBubble: {
    padding: 4,
  },
  outgoingBubble: {
    borderBottomRightRadius: 4,
  },
  incomingBubble: {
    borderBottomLeftRadius: 4,
    borderWidth: 1,
  },
  incomingBubbleShadow: {
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 2,
    elevation: 1,
  },
  inlineTextRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-end",
    justifyContent: "flex-end",
    columnGap: 8,
    rowGap: 2,
  },
  deletedRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    maxWidth: "100%",
  },
  deletedText: {
    flexShrink: 1,
  },
  attachmentImageWrapper: {
    position: "relative",
    width: 220,
    maxWidth: "100%",
    height: 160,
    borderRadius: 14,
    overflow: "hidden",
    marginBottom: 4,
    backgroundColor: "rgba(0, 0, 0, 0.05)",
  },
  attachmentImageOnly: {
    marginBottom: 0,
  },
  attachmentImage: {
    width: "100%",
    height: "100%",
  },
  imageErrorPlaceholder: {
    width: "100%",
    height: "100%",
    justifyContent: "center",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
  },
  imageErrorText: {
    fontSize: 12,
    fontWeight: "500",
    textAlign: "center",
  },
  docAttachment: {
    flexDirection: "row",
    alignItems: "center",
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    minWidth: 185,
    maxWidth: "100%",
    gap: 10,
    marginBottom: 4,
  },
  docAttachmentNoMargin: {
    marginBottom: 0,
  },
  docIconWrapper: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: "center",
    alignItems: "center",
  },
  docInfo: {
    flex: 1,
    minWidth: 0,
    overflow: "hidden",
  },
  docName: {
    fontSize: 13,
    fontWeight: "600",
  },
  docAction: {
    fontSize: 11,
    marginTop: 2,
  },
  docDownloadBtn: {
    padding: 4,
    marginLeft: 6,
    justifyContent: "center",
    alignItems: "center",
  },
  messageText: {
    fontSize: 14,
    lineHeight: 20,
    maxWidth: "100%",
  },
  messageTextWithEmoji: {
    lineHeight: 22,
  },
  inlineEmojiText: {
    fontSize: 17,
    lineHeight: 22,
  },
  captionSpacing: {
    marginTop: 6,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingBottom: 1,
    flexShrink: 0,
  },
  metaRowAutoLeft: {
    marginLeft: "auto",
  },
  imageMetaPill: {
    position: "absolute",
    right: 8,
    bottom: 8,
    backgroundColor: "rgba(0, 0, 0, 0.55)",
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 10,
  },
  docOnlyMetaWrap: {
    flexDirection: "row",
    justifyContent: "flex-end",
    marginTop: 4,
  },
  bubbleTime: {
    fontSize: 10,
    lineHeight: 13,
  },
  checkIconWrapper: {
    marginLeft: 1,
    flexShrink: 0,
  },
});

export default ChatMessageBubble;
