import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import Toast from "react-native-toast-message";
import { useTheme } from "../context/ThemeContext";
import { useFetchResource } from "../hooks/useFetchResource";
import { dashboardService } from "../services/dashboardService";
import { getFileUrl } from "../services/apiClient";
import { ScreenHeader } from "../components/common/ScreenHeader";
import { FilterRowConfig, SearchFilterBar } from "../components/common/SearchFilterBar";
import {
  EmptyState,
  ErrorState,
  InlineErrorBanner,
  LoadingState,
} from "../components/common/StateView";
import { formatDisplayDate } from "../utils/dateUtils";
import {
  formatFileSize,
  getVerifiedDownloadedMap,
  openDocumentInSystemViewer,
  saveRemoteFileToDevice,
} from "../utils/fileUtils";

type BusyAction = "view" | "download";

const getMaterialRawPath = (item: any): string =>
  String(item?.file_url || item?.attachment || item?.file_path || item?.document || "").trim();

const getMaterialStableKey = (item: any, idx: number): string => {
  if (item?.id !== undefined && item?.id !== null && String(item.id).trim() !== "") {
    return `id-${item.id}`;
  }
  const path = getMaterialRawPath(item);
  if (path) return `path-${path}`;
  return `idx-${idx}`;
};

export default function StudyMaterialsScreen() {
  const { colors, isDark } = useTheme();

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSubject, setSelectedSubject] = useState("ALL");
  const [busyByKey, setBusyByKey] = useState<Record<string, BusyAction>>({});
  const [downloadedKeys, setDownloadedKeys] = useState<Record<string, boolean>>({});

  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const fetchMaterials = useCallback(async (signal: AbortSignal) => {
    const list = await dashboardService.getStudyMaterials(signal);
    return Array.isArray(list) ? list : [];
  }, []);

  const { data: materials, loading, refreshing, error, refresh, retry } = useFetchResource<any[]>(
    fetchMaterials,
    {
      initialData: [],
      fallbackError: "Failed to load study materials.",
    }
  );

  const hydrateDownloadedState = useCallback(async () => {
    if (!materials.length) {
      if (isMountedRef.current) setDownloadedKeys({});
      return;
    }
    const checkItems: { key: string; url: string; filename?: string }[] = [];
    materials.forEach((item, idx) => {
      const rawPath = getMaterialRawPath(item);
      if (!rawPath) return;
      checkItems.push({
        key: getMaterialStableKey(item, idx),
        url: rawPath,
        filename: item.attachment_original_name || item.title,
      });
    });
    if (!checkItems.length) return;
    try {
      const verified = await getVerifiedDownloadedMap(
        checkItems.map((c) => ({ url: c.url, filename: c.filename }))
      );
      if (!isMountedRef.current) return;
      const next: Record<string, boolean> = {};
      checkItems.forEach((c) => {
        if (verified[c.url]) {
          next[c.key] = true;
        }
      });
      setDownloadedKeys(next);
    } catch {
      // ignore hydration errors
    }
  }, [materials]);

  useEffect(() => {
    hydrateDownloadedState();
  }, [hydrateDownloadedState]);

  useFocusEffect(
    useCallback(() => {
      hydrateDownloadedState();
    }, [hydrateDownloadedState])
  );

  const subjectChips = useMemo(() => {
    const counts = new Map<string, number>();
    materials.forEach((m) => {
      const name = String(m?.subject_name || "").trim();
      if (name) {
        counts.set(name, (counts.get(name) || 0) + 1);
      }
    });
    return Array.from(counts.entries()).map(([name, count]) => ({ name, count }));
  }, [materials]);

  // Reset stale subject filter if it disappears after refresh
  useEffect(() => {
    if (selectedSubject !== "ALL" && !subjectChips.some((s) => s.name === selectedSubject)) {
      setSelectedSubject("ALL");
    }
  }, [selectedSubject, subjectChips]);

  const filteredMaterials = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return materials.filter((item) => {
      if (!item || typeof item !== "object") return false;
      if (
        selectedSubject !== "ALL" &&
        String(item.subject_name || "").trim() !== selectedSubject
      ) {
        return false;
      }
      if (q) {
        const title = String(item.title || "").toLowerCase();
        const desc = String(item.description || "").toLowerCase();
        const chapter = String(item.chapter || "").toLowerCase();
        const subject = String(item.subject_name || "").toLowerCase();
        if (
          !title.includes(q) &&
          !desc.includes(q) &&
          !chapter.includes(q) &&
          !subject.includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [materials, selectedSubject, searchQuery]);

  const setKeyBusy = useCallback((key: string, action: BusyAction | null) => {
    setBusyByKey((prev) => {
      if (action === null) {
        if (!(key in prev)) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      }
      return { ...prev, [key]: action };
    });
  }, []);

  const handleViewFile = async (item: any, rawPath: string, itemKey: string) => {
    if (busyByKey[itemKey]) return;
    const url = getFileUrl(rawPath);
    if (!url) {
      Toast.show({
        type: "error",
        text1: "File Unavailable",
        text2: "No attachment URL was found for this material.",
      });
      return;
    }

    setKeyBusy(itemKey, "view");
    try {
      await openDocumentInSystemViewer(url, item.attachment_original_name || item.title);
    } catch (err: any) {
      if (!isMountedRef.current) return;
      Toast.show({
        type: "error",
        text1: "Unable to Open File",
        text2: err?.message || "No compatible app was found to view this file.",
      });
    } finally {
      if (isMountedRef.current) {
        setKeyBusy(itemKey, null);
      }
    }
  };

  const handleDownloadFile = async (item: any, rawPath: string, itemKey: string) => {
    if (busyByKey[itemKey]) return;
    setKeyBusy(itemKey, "download");

    try {
      const preferredName = item.attachment_original_name || item.title;
      const result = await saveRemoteFileToDevice(rawPath, preferredName);
      if (!isMountedRef.current) return;
      if (result.saved) {
        setDownloadedKeys((prev) => ({ ...prev, [itemKey]: true }));
        if (result.alreadyExists) {
          Toast.show({
            type: "info",
            text1: "Already Downloaded",
            text2: preferredName || "This material is already saved on your device.",
          });
        } else if (result.usedFallback) {
          Toast.show({
            type: "success",
            text1: "Saved to App Storage",
            text2: preferredName || "Saved in app Documents folder.",
          });
        } else {
          Toast.show({
            type: "success",
            text1: "Downloaded Successfully",
            text2: preferredName || "Study material saved to your device.",
          });
        }
      }
    } catch (err: any) {
      if (!isMountedRef.current) return;
      Toast.show({
        type: "error",
        text1: "Download Failed",
        text2: err?.message || "Could not download the file. Please try again.",
      });
    } finally {
      if (isMountedRef.current) {
        setKeyBusy(itemKey, null);
      }
    }
  };

  const hasActiveFilters = selectedSubject !== "ALL" || searchQuery.trim().length > 0;

  const filterRows = useMemo<FilterRowConfig[]>(() => {
    if (subjectChips.length === 0) return [];
    return [
      {
        key: "subjects",
        selectedKey: selectedSubject,
        onSelect: setSelectedSubject,
        variant: "solid",
        options: [
          { key: "ALL", label: `All Subjects (${materials.length})` },
          ...subjectChips.map((subj) => ({
            key: subj.name,
            label: `${subj.name} (${subj.count})`,
          })),
        ],
      },
    ];
  }, [subjectChips, selectedSubject, materials.length]);

  const showSearchAndFilters = !loading && materials.length > 0;

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.background }]}
      edges={["left", "right"]}
    >
      <ScreenHeader
        title="Study Materials"
        loading={loading && !refreshing}
        rightElement={
          materials.length > 0 && !loading ? (
            <View style={[styles.countBadge, { backgroundColor: colors.primaryLight }]}>
              <Text style={[styles.countBadgeText, { color: colors.primary }]}>
                {materials.length}
              </Text>
            </View>
          ) : undefined
        }
      />

      {showSearchAndFilters && (
        <SearchFilterBar
          searchQuery={searchQuery}
          onChangeSearch={setSearchQuery}
          placeholder="Search title, chapter, or description..."
          filterRows={filterRows}
        />
      )}

      {Boolean(error) && materials.length > 0 && (
        <InlineErrorBanner message={error} onRetry={retry} />
      )}

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            colors={[colors.primary]}
            tintColor={colors.primary}
          />
        }
      >
        {loading && materials.length === 0 ? (
          <LoadingState message="Loading study materials..." />
        ) : error && materials.length === 0 ? (
          <ErrorState title="Failed to Load Materials" message={error} onRetry={retry} />
        ) : filteredMaterials.length === 0 ? (
          <EmptyState
            icon="folder-open-outline"
            title="No Study Materials Found"
            subtitle={
              hasActiveFilters
                ? "No study materials match your current search or subject filter."
                : "No study materials have been uploaded for your class yet."
            }
            actionLabel={hasActiveFilters ? "Clear Filters" : undefined}
            onAction={
              hasActiveFilters
                ? () => {
                    setSelectedSubject("ALL");
                    setSearchQuery("");
                  }
                : undefined
            }
          />
        ) : (
          filteredMaterials.map((item, idx) => {
            const itemKey = getMaterialStableKey(item, idx);
            const filePath = getMaterialRawPath(item);
            const dateDisplay = formatDisplayDate(item.publish_date || item.created_at);
            const sizeDisplay = formatFileSize(item.file_size ?? item.attachment_size);
            const allowStr = String(item.allow_download ?? "1").trim().toLowerCase();
            const canDownload = allowStr !== "0" && allowStr !== "false" && allowStr !== "no";
            const busyAction = busyByKey[itemKey];
            const isViewing = busyAction === "view";
            const isDownloading = busyAction === "download";
            const isBusy = Boolean(busyAction);
            const isDownloaded = Boolean(downloadedKeys[itemKey]);

            return (
              <View
                key={itemKey}
                style={[
                  styles.card,
                  { backgroundColor: colors.cardBg, borderColor: colors.border },
                ]}
              >
                <View style={styles.cardTop}>
                  <View style={styles.topBadges}>
                    {item.subject_name ? (
                      <View style={[styles.badge, { backgroundColor: colors.primaryLight }]}>
                        <Text style={[styles.badgeText, { color: colors.primary }]}>
                          {item.subject_name}
                        </Text>
                      </View>
                    ) : null}
                    {item.material_type_name ? (
                      <View
                        style={[
                          styles.typeBadge,
                          { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                        ]}
                      >
                        <Text style={[styles.typeBadgeText, { color: colors.textSecondary }]}>
                          {item.material_type_name}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  {dateDisplay ? (
                    <Text style={[styles.dateText, { color: colors.textMuted }]}>{dateDisplay}</Text>
                  ) : null}
                </View>

                <Text style={[styles.title, { color: colors.textPrimary }]}>
                  {item.title || "Untitled Material"}
                </Text>

                {item.chapter ? (
                  <View style={styles.chapterRow}>
                    <Ionicons name="bookmark-outline" size={13} color={colors.primary} />
                    <Text style={[styles.chapterText, { color: colors.textSecondary }]}>
                      Chapter: {item.chapter}
                    </Text>
                  </View>
                ) : null}

                {item.description ? (
                  <Text style={[styles.desc, { color: colors.textSecondary }]}>
                    {item.description}
                  </Text>
                ) : null}

                {(sizeDisplay || !canDownload) && (
                  <View style={styles.metaStrip}>
                    {sizeDisplay ? (
                      <View style={styles.metaItem}>
                        <Ionicons name="document-outline" size={13} color={colors.textMuted} />
                        <Text style={[styles.metaItemText, { color: colors.textMuted }]}>
                          {sizeDisplay}
                        </Text>
                      </View>
                    ) : null}
                    {!canDownload && (
                      <View
                        style={[
                          styles.viewOnlyBadge,
                          { backgroundColor: isDark ? "rgba(245, 158, 11, 0.16)" : "#FEF3C7" },
                        ]}
                      >
                        <Ionicons name="lock-closed-outline" size={11} color="#D97706" />
                        <Text style={styles.viewOnlyText}>View Only</Text>
                      </View>
                    )}
                  </View>
                )}

                {filePath ? (
                  <View style={[styles.actionRow, { borderTopColor: colors.border }]}>
                    <TouchableOpacity
                      style={[
                        styles.viewBtn,
                        {
                          backgroundColor: colors.primaryLight,
                          borderColor: colors.primary,
                          opacity: isBusy ? 0.7 : 1,
                        },
                      ]}
                      onPress={() => handleViewFile(item, filePath, itemKey)}
                      disabled={isBusy}
                      activeOpacity={0.75}
                    >
                      {isViewing ? (
                        <ActivityIndicator size="small" color={colors.primary} />
                      ) : (
                        <Ionicons name="eye-outline" size={16} color={colors.primary} />
                      )}
                      <Text style={[styles.viewBtnText, { color: colors.primary }]}>
                        {isViewing ? "Opening..." : "View"}
                      </Text>
                    </TouchableOpacity>

                    {canDownload && (
                      <TouchableOpacity
                        style={[
                          styles.downloadBtn,
                          {
                            backgroundColor: isDownloaded ? "#10B981" : colors.primary,
                            opacity: isBusy ? 0.7 : 1,
                          },
                        ]}
                        onPress={() => handleDownloadFile(item, filePath, itemKey)}
                        disabled={isBusy}
                        activeOpacity={0.8}
                      >
                        {isDownloading ? (
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : (
                          <Ionicons
                            name={isDownloaded ? "checkmark-circle-outline" : "download-outline"}
                            size={16}
                            color="#FFFFFF"
                          />
                        )}
                        <Text style={styles.downloadBtnText}>
                          {isDownloading
                            ? "Downloading..."
                            : isDownloaded
                            ? "Downloaded"
                            : "Download"}
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                ) : null}
              </View>
            );
          })
        )}
      </ScrollView>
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
  countBadgeText: { fontSize: 12, fontWeight: "800" },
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
    alignItems: "flex-start",
    gap: 8,
    marginBottom: 8,
  },
  topBadges: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    flex: 1,
  },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  badgeText: { fontSize: 11.5, fontWeight: "700" },
  typeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 8,
    borderWidth: 1,
  },
  typeBadgeText: { fontSize: 11, fontWeight: "600" },
  dateText: { fontSize: 11.5, marginTop: 2 },
  title: { fontSize: 15.5, fontWeight: "700", marginBottom: 4 },
  chapterRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginBottom: 6,
  },
  chapterText: { fontSize: 12.5, fontWeight: "600" },
  desc: { fontSize: 13, lineHeight: 19, marginBottom: 8 },
  metaStrip: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 10,
    marginBottom: 10,
  },
  metaItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  metaItemText: { fontSize: 11.5, fontWeight: "600" },
  viewOnlyBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  viewOnlyText: { color: "#D97706", fontSize: 11, fontWeight: "700" },
  actionRow: {
    flexDirection: "row",
    gap: 10,
    paddingTop: 10,
    marginTop: 4,
    borderTopWidth: 1,
  },
  viewBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    gap: 6,
  },
  viewBtnText: { fontSize: 13, fontWeight: "700" },
  downloadBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 9,
    borderRadius: 10,
    gap: 6,
  },
  downloadBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
});
