import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../context/ThemeContext";
import { useApp } from "../context/AppContext";
import { useAuth } from "../context/AuthContext";
import { SchoolNotice } from "../services/dashboardService";
import { ScreenHeader } from "../components/common/ScreenHeader";
import { SearchFilterBar } from "../components/common/SearchFilterBar";
import {
  EmptyState,
  ErrorState,
  InlineErrorBanner,
  LoadingState,
} from "../components/common/StateView";
import { NoticeDetailModal } from "../components/notices/NoticeDetailModal";
import { formatDisplayDate } from "../utils/dateUtils";
import { stripHtml } from "../utils/htmlUtils";

interface NormalizedNotice {
  notice: SchoolNotice;
  displayTitle: string;
  titleLower: string;
  plainText: string;
  plainTextLower: string;
  dateStr: string;
}

export default function NoticesScreen() {
  const { colors } = useTheme();
  const { apiNotices, loadingNotices, noticesError, fetchNotices } = useApp();
  const { token } = useAuth();

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedNotice, setSelectedNotice] = useState<SchoolNotice | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const isMountedRef = useRef(true);
  const loadingNoticesRef = useRef(loadingNotices);
  loadingNoticesRef.current = loadingNotices;

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (token && !loadingNoticesRef.current) {
      fetchNotices();
    }
  }, [token, fetchNotices]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await fetchNotices();
    } finally {
      if (isMountedRef.current) {
        setRefreshing(false);
      }
    }
  }, [fetchNotices]);

  // Pre-normalize HTML stripping & date formatting ONCE when apiNotices changes
  const normalizedNotices = useMemo<NormalizedNotice[]>(() => {
    return apiNotices.map((notice) => {
      const displayTitle = String(notice.title || "").trim() || "School Notice";
      const plainText = stripHtml(notice.message);
      const dateStr = formatDisplayDate(
        notice.publish_on || notice.notice_date || notice.created_at
      );
      return {
        notice,
        displayTitle,
        titleLower: displayTitle.toLowerCase(),
        plainText,
        plainTextLower: plainText.toLowerCase(),
        dateStr,
      };
    });
  }, [apiNotices]);

  const filteredNotices = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return normalizedNotices;
    return normalizedNotices.filter(
      (item) => item.titleLower.includes(q) || item.plainTextLower.includes(q)
    );
  }, [normalizedNotices, searchQuery]);

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.background }]}
      edges={["left", "right"]}
    >
      <ScreenHeader
        title="Notice Board"
        loading={loadingNotices && !refreshing}
        rightElement={
          apiNotices.length > 0 && !loadingNotices ? (
            <View style={[styles.countBadge, { backgroundColor: colors.primaryLight }]}>
              <Text style={[styles.countBadgeText, { color: colors.primary }]}>
                {apiNotices.length} {apiNotices.length === 1 ? "Notice" : "Notices"}
              </Text>
            </View>
          ) : undefined
        }
      />

      <SearchFilterBar
        searchQuery={searchQuery}
        onChangeSearch={setSearchQuery}
        placeholder="Search notices..."
      />

      {Boolean(noticesError) && apiNotices.length > 0 && (
        <InlineErrorBanner message={noticesError} onRetry={() => fetchNotices()} />
      )}

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            colors={[colors.primary]}
            tintColor={colors.primary}
          />
        }
      >
        {loadingNotices && apiNotices.length === 0 ? (
          <LoadingState message="Loading notices..." />
        ) : noticesError && apiNotices.length === 0 ? (
          <ErrorState
            title="Failed to Load Notices"
            message={noticesError}
            onRetry={() => fetchNotices()}
          />
        ) : filteredNotices.length === 0 ? (
          <EmptyState
            icon="megaphone-outline"
            title="No Notices Found"
            subtitle={
              searchQuery.trim()
                ? "No announcements match your search query."
                : "No announcements are available right now."
            }
          />
        ) : (
          filteredNotices.map(({ notice, displayTitle, plainText, dateStr }, idx) => (
            <TouchableOpacity
              key={notice.id ?? idx}
              style={[
                styles.card,
                { backgroundColor: colors.cardBg, borderColor: colors.border },
              ]}
              onPress={() => setSelectedNotice(notice)}
              activeOpacity={0.8}
            >
              <View style={styles.cardTop}>
                <View style={[styles.badge, { backgroundColor: colors.primaryLight }]}>
                  <Ionicons name="megaphone-outline" size={13} color={colors.primary} />
                  <Text style={[styles.badgeText, { color: colors.primary }]}>NOTICE</Text>
                </View>
                {dateStr ? (
                  <Text style={[styles.dateText, { color: colors.textMuted }]}>{dateStr}</Text>
                ) : null}
              </View>

              <Text style={[styles.title, { color: colors.textPrimary }]} numberOfLines={2}>
                {displayTitle}
              </Text>

              {plainText ? (
                <Text
                  style={[styles.preview, { color: colors.textSecondary }]}
                  numberOfLines={3}
                >
                  {plainText}
                </Text>
              ) : null}
            </TouchableOpacity>
          ))
        )}
      </ScrollView>

      <NoticeDetailModal notice={selectedNotice} onClose={() => setSelectedNotice(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  countBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  countBadgeText: { fontSize: 11.5, fontWeight: "700" },
  scrollContent: { padding: 16, paddingBottom: 32 },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    marginBottom: 12,
  },
  cardTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    gap: 4,
  },
  badgeText: { fontSize: 11, fontWeight: "700" },
  dateText: { fontSize: 12, fontWeight: "500" },
  title: { fontSize: 15, fontWeight: "700", marginBottom: 6 },
  preview: { fontSize: 13.5, lineHeight: 20 },
});
