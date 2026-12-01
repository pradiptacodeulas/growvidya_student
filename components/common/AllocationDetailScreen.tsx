import React, { useCallback } from "react";
import {
  Linking,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import Toast from "react-native-toast-message";
import { useTheme } from "../../context/ThemeContext";
import { ScreenHeader } from "./ScreenHeader";
import { EmptyState, ErrorState, InlineErrorBanner, LoadingState } from "./StateView";

export interface AllocationInfoRow {
  label: string;
  value: string;
  phone?: string | null;
}

/**
 * Safely check that an API payload is a non-null plain object (not an array).
 */
export const isPlainRecord = (val: unknown): val is Record<string, any> =>
  Boolean(val && typeof val === "object" && !Array.isArray(val));

/**
 * Extract the first callable phone segment from a raw contact string.
 * Handles multi-number strings ("9876543210 / 9123456789") and requires >= 6 digits.
 */
export const extractCallablePhone = (raw?: string | null): string | null => {
  if (!raw) return null;
  const segments = String(raw)
    .split(/[/,;|&\n]|\bor\b/i)
    .map((part) => part.trim())
    .filter(Boolean);

  for (const seg of segments) {
    const hasLeadingPlus = seg.startsWith("+");
    const digitsOnly = seg.replace(/\D/g, "");
    if (digitsOnly.length >= 6) {
      return hasLeadingPlus ? `+${digitsOnly}` : digitsOnly;
    }
  }
  return null;
};

/**
 * Safely parse and format a numeric fee/fare string as INR currency.
 * Rejects empty/whitespace-only strings so "   " never formats as ₹0.
 */
export const formatCurrencyAmount = (raw: unknown): string | null => {
  if (raw === undefined || raw === null) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  const cleaned = trimmed.replace(/,/g, "");
  const num = Number(cleaned);
  if (!Number.isFinite(num)) return null;
  return `₹${num.toLocaleString("en-IN")}`;
};

export interface AllocationDetailScreenProps {
  title: string;
  loading: boolean;
  refreshing: boolean;
  error: string;
  hasData: boolean;
  isAllocated: boolean;
  rows: AllocationInfoRow[];
  onRefresh: () => void;
  onRetry: () => void;
  loadingMessage: string;
  errorTitle: string;
  allocatedStatus: {
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
  };
  unallocatedStatus: {
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
    tone?: "primary" | "amber";
  };
  emptyState: {
    icon: keyof typeof Ionicons.glyphMap;
    title: string;
    subtitle: string;
  };
}

export function AllocationDetailScreen({
  title,
  loading,
  refreshing,
  error,
  hasData,
  isAllocated,
  rows,
  onRefresh,
  onRetry,
  loadingMessage,
  errorTitle,
  allocatedStatus,
  unallocatedStatus,
  emptyState,
}: AllocationDetailScreenProps) {
  const { colors, isDark } = useTheme();

  const handleCall = useCallback(async (rawPhone: string) => {
    const callable = extractCallablePhone(rawPhone);
    if (!callable) return;
    try {
      await Linking.openURL(`tel:${callable}`);
    } catch {
      Toast.show({
        type: "error",
        text1: "Unable to Place Call",
        text2: "Phone dialer is not available on this device.",
      });
    }
  }, []);

  const unallocatedTone = unallocatedStatus.tone ?? "primary";
  const statusBg = isAllocated
    ? isDark
      ? "rgba(16, 185, 129, 0.18)"
      : "#ECFDF5"
    : unallocatedTone === "amber"
    ? isDark
      ? "rgba(245, 158, 11, 0.16)"
      : "#FEF3C7"
    : colors.primaryLight;

  const statusColor = isAllocated
    ? "#10B981"
    : unallocatedTone === "amber"
    ? "#D97706"
    : colors.primary;

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.background }]}
      edges={["left", "right"]}
    >
      <ScreenHeader title={title} loading={loading && !refreshing} />

      {Boolean(error) && hasData && <InlineErrorBanner message={error} onRetry={onRetry} />}

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[colors.primary]}
            tintColor={colors.primary}
          />
        }
      >
        {loading && !hasData ? (
          <LoadingState message={loadingMessage} />
        ) : error && !hasData ? (
          <ErrorState title={errorTitle} message={error} onRetry={onRetry} />
        ) : (
          <>
            {/* Status Pill */}
            <View style={styles.statusRow}>
              <View style={[styles.statusPill, { backgroundColor: statusBg }]}>
                <Ionicons
                  name={isAllocated ? allocatedStatus.icon : unallocatedStatus.icon}
                  size={15}
                  color={statusColor}
                />
                <Text style={[styles.statusPillText, { color: statusColor }]}>
                  {isAllocated ? allocatedStatus.label : unallocatedStatus.label}
                </Text>
              </View>
            </View>

            {!isAllocated ? (
              <EmptyState
                icon={emptyState.icon}
                title={emptyState.title}
                subtitle={emptyState.subtitle}
              />
            ) : (
              <View
                style={[
                  styles.card,
                  { backgroundColor: colors.cardBg, borderColor: colors.border },
                ]}
              >
                {rows.map((row, idx) => {
                  const callablePhone = row.phone ? extractCallablePhone(row.phone) : null;
                  return (
                    <View
                      key={row.label}
                      style={[
                        styles.infoRow,
                        idx < rows.length - 1 && {
                          borderBottomWidth: 1,
                          borderBottomColor: colors.border,
                        },
                      ]}
                    >
                      <Text style={[styles.infoLabel, { color: colors.textMuted }]}>
                        {row.label}
                      </Text>
                      {callablePhone ? (
                        <TouchableOpacity
                          style={[styles.callPill, { backgroundColor: colors.primaryLight }]}
                          onPress={() => handleCall(callablePhone)}
                          activeOpacity={0.75}
                        >
                          <Ionicons name="call-outline" size={14} color={colors.primary} />
                          <Text
                            style={[styles.callPillText, { color: colors.primary }]}
                            numberOfLines={1}
                          >
                            {row.value}
                          </Text>
                        </TouchableOpacity>
                      ) : (
                        <Text style={[styles.infoValue, { color: colors.textPrimary }]}>
                          {row.value}
                        </Text>
                      )}
                    </View>
                  );
                })}
              </View>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 32 },
  statusRow: {
    flexDirection: "row",
    marginBottom: 14,
  },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  statusPillText: { fontSize: 12.5, fontWeight: "700" },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: "hidden",
  },
  infoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 16,
    gap: 12,
  },
  infoLabel: { fontSize: 13.5, fontWeight: "600" },
  infoValue: {
    fontSize: 14,
    fontWeight: "700",
    maxWidth: "60%",
    flexShrink: 1,
    textAlign: "right",
  },
  callPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    maxWidth: "60%",
  },
  callPillText: { fontSize: 13.5, fontWeight: "700" },
});

export default AllocationDetailScreen;
