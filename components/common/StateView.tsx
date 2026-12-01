import React from "react";
import {
  ActivityIndicator,
  StyleProp,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ViewStyle,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../context/ThemeContext";

export function LoadingState({ message = "Loading..." }: { message?: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.loadingBox}>
      <ActivityIndicator size="large" color={colors.primary} />
      <Text style={[styles.loadingText, { color: colors.textMuted }]}>{message}</Text>
    </View>
  );
}

export function ErrorState({
  title = "Something Went Wrong",
  message,
  onRetry,
  retryLabel = "Retry",
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
}) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.emptyContainer,
        { backgroundColor: colors.cardBg, borderColor: colors.border },
      ]}
    >
      <View
        style={[
          styles.errorIconCircle,
          { backgroundColor: colors.dangerBg },
        ]}
      >
        <Ionicons name="alert-circle-outline" size={38} color={colors.danger} />
      </View>
      <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>{title}</Text>
      <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>{message}</Text>
      {onRetry && (
        <TouchableOpacity
          style={[styles.retryBtn, { backgroundColor: colors.primary }]}
          onPress={onRetry}
          activeOpacity={0.8}
        >
          <Ionicons name="refresh" size={16} color="#FFFFFF" />
          <Text style={styles.retryBtnText}>{retryLabel}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

export function EmptyState({
  icon,
  title,
  subtitle,
  actionLabel,
  onAction,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.emptyContainer,
        { backgroundColor: colors.cardBg, borderColor: colors.border },
      ]}
    >
      <Ionicons name={icon} size={48} color={colors.textMuted} />
      <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>{title}</Text>
      <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>{subtitle}</Text>
      {actionLabel && onAction && (
        <TouchableOpacity
          style={[styles.retryBtn, { backgroundColor: colors.primary }]}
          onPress={onAction}
          activeOpacity={0.8}
        >
          <Text style={styles.retryBtnText}>{actionLabel}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

export function InlineErrorBanner({
  message,
  onRetry,
  style,
}: {
  message: string;
  onRetry?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.inlineBanner,
        {
          backgroundColor: colors.dangerBg,
          borderColor: colors.danger,
        },
        style,
      ]}
    >
      <Ionicons name="alert-circle-outline" size={18} color={colors.danger} />
      <Text
        style={[styles.inlineText, { color: colors.danger }]}
        numberOfLines={2}
      >
        {message}
      </Text>
      {onRetry && (
        <TouchableOpacity onPress={onRetry} hitSlop={8}>
          <Text style={[styles.inlineRetry, { color: colors.primary }]}>Retry</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  loadingBox: {
    paddingVertical: 56,
    alignItems: "center",
    gap: 10,
  },
  loadingText: {
    fontSize: 13.5,
  },
  emptyContainer: {
    padding: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: "center",
    marginTop: 20,
  },
  errorIconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "700",
    marginTop: 12,
    textAlign: "center",
  },
  emptySubtitle: {
    fontSize: 13,
    textAlign: "center",
    marginTop: 4,
    lineHeight: 19,
  },
  retryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 16,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 10,
  },
  retryBtnText: {
    color: "#FFFFFF",
    fontSize: 13.5,
    fontWeight: "700",
  },
  inlineBanner: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 16,
    marginTop: 6,
    marginBottom: 4,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    gap: 8,
  },
  inlineText: {
    flex: 1,
    fontSize: 12,
    fontWeight: "500",
  },
  inlineRetry: {
    fontSize: 12.5,
    fontWeight: "700",
  },
});
