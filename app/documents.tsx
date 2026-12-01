import React, { useState, useEffect, useCallback, useRef } from "react";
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
import {
  EmptyState,
  ErrorState,
  InlineErrorBanner,
  LoadingState,
} from "../components/common/StateView";
import { formatDisplayDate } from "../utils/dateUtils";
import {
  downloadAndShareRemoteFile,
  getVerifiedDownloadedMap,
  openDocumentInSystemViewer,
  saveRemoteFileToDevice,
} from "../utils/fileUtils";

type BusyAction = "view" | "download" | "share";

const getFileTypeMeta = (
  fileHint: string,
  isDark: boolean,
  primaryColor: string,
  primaryLight: string
): { icon: keyof typeof Ionicons.glyphMap; color: string; bg: string } => {
  const clean = fileHint.split("?")[0].toLowerCase().trim();
  const extMatch = clean.match(/\.([a-z0-9]+)$/);
  const ext = extMatch ? extMatch[1] : "";

  if (ext === "pdf") {
    return {
      icon: "document-text",
      color: "#EF4444",
      bg: isDark ? "rgba(239, 68, 68, 0.18)" : "#FEE2E2",
    };
  }
  if (["jpg", "jpeg", "png", "gif", "webp", "bmp", "heic", "svg"].includes(ext)) {
    return {
      icon: "image-outline",
      color: "#3B82F6",
      bg: isDark ? "rgba(59, 130, 246, 0.18)" : "#DBEAFE",
    };
  }
  if (["doc", "docx", "txt", "rtf", "xls", "xlsx", "csv", "ppt", "pptx"].includes(ext)) {
    return {
      icon: "document-text-outline",
      color: isDark ? "#22D3EE" : "#0891B2",
      bg: isDark ? "rgba(6, 182, 212, 0.18)" : "#CFFAFE",
    };
  }
  return {
    icon: "document-outline",
    color: primaryColor,
    bg: primaryLight,
  };
};

const getDocumentRawPath = (doc: any): string =>
  String(
    doc?.file_url ||
      doc?.attachments ||
      doc?.document_file ||
      doc?.file_path ||
      doc?.attachment ||
      ""
  ).trim();

const getDocumentStableKey = (doc: any, idx: number): string => {
  if (doc?.id !== undefined && doc?.id !== null && String(doc.id).trim() !== "") {
    return `id-${doc.id}`;
  }
  const rawPath = getDocumentRawPath(doc);
  if (rawPath) return `path-${rawPath}`;
  return `idx-${idx}`;
};

export default function DocumentsScreen() {
  const { colors, isDark } = useTheme();

  const [busyByKey, setBusyByKey] = useState<Record<string, BusyAction>>({});
  const [downloadedKeys, setDownloadedKeys] = useState<Record<string, boolean>>({});

  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const fetchDocuments = useCallback(async (signal: AbortSignal) => {
    const list = await dashboardService.getDocuments(signal);
    return Array.isArray(list) ? list : [];
  }, []);

  const { data: documents, loading, refreshing, error, refresh, retry } = useFetchResource<any[]>(
    fetchDocuments,
    {
      initialData: [],
      fallbackError: "Failed to load documents.",
    }
  );

  const hydrateDownloadedState = useCallback(async () => {
    if (!documents.length) {
      if (isMountedRef.current) setDownloadedKeys({});
      return;
    }
    const entries: { key: string; url: string; filename?: string }[] = [];
    documents.forEach((doc, idx) => {
      const rawPath = getDocumentRawPath(doc);
      if (!rawPath) return;
      entries.push({
        key: getDocumentStableKey(doc, idx),
        url: rawPath,
        filename: String(doc?.file_name || "").trim() || undefined,
      });
    });
    if (!entries.length) return;
    try {
      const verifiedMap = await getVerifiedDownloadedMap(
        entries.map((e) => ({ url: e.url, filename: e.filename }))
      );
      if (!isMountedRef.current) return;
      const next: Record<string, boolean> = {};
      entries.forEach((e) => {
        if (verifiedMap[e.url]) {
          next[e.key] = true;
        }
      });
      setDownloadedKeys(next);
    } catch {
      // ignore disk hydration errors
    }
  }, [documents]);

  useEffect(() => {
    hydrateDownloadedState();
  }, [hydrateDownloadedState]);

  useFocusEffect(
    useCallback(() => {
      hydrateDownloadedState();
    }, [hydrateDownloadedState])
  );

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

  const handleViewDocument = async (doc: any, rawPath: string, docKey: string) => {
    if (busyByKey[docKey]) return;
    const url = getFileUrl(rawPath);
    if (!url) {
      Toast.show({
        type: "error",
        text1: "File Unavailable",
        text2: "No file URL is attached to this document.",
      });
      return;
    }
    setKeyBusy(docKey, "view");
    try {
      await openDocumentInSystemViewer(url, String(doc.file_name || "").trim() || undefined);
    } catch (err: any) {
      if (!isMountedRef.current) return;
      Toast.show({
        type: "error",
        text1: "Unable to Open Document",
        text2: err?.message || "No compatible app was found to open this file.",
      });
    } finally {
      if (isMountedRef.current) {
        setKeyBusy(docKey, null);
      }
    }
  };

  const handleDownloadDocument = async (doc: any, rawPath: string, docKey: string) => {
    if (busyByKey[docKey]) return;
    setKeyBusy(docKey, "download");
    const fileName = String(doc.file_name || "").trim() || undefined;
    try {
      const result = await saveRemoteFileToDevice(rawPath, fileName);
      if (!isMountedRef.current) return;
      if (result.saved) {
        setDownloadedKeys((prev) => ({ ...prev, [docKey]: true }));
        if (result.alreadyExists) {
          Toast.show({
            type: "info",
            text1: "Already Downloaded",
            text2: fileName || "This document is already saved on your device.",
          });
        } else if (result.usedFallback) {
          Toast.show({
            type: "success",
            text1: "Saved to App Storage",
            text2: fileName || "Saved in app Documents folder.",
          });
        } else {
          Toast.show({
            type: "success",
            text1: "Downloaded Successfully",
            text2: fileName || "Document saved to your device.",
          });
        }
      }
    } catch (err: any) {
      if (!isMountedRef.current) return;
      Toast.show({
        type: "error",
        text1: "Download Failed",
        text2: err?.message || "Could not download this document. Please try again.",
      });
    } finally {
      if (isMountedRef.current) {
        setKeyBusy(docKey, null);
      }
    }
  };

  const handleShareDocument = async (doc: any, rawPath: string, docKey: string) => {
    if (busyByKey[docKey]) return;
    setKeyBusy(docKey, "share");
    const fileName = String(doc.file_name || "").trim() || undefined;
    try {
      await downloadAndShareRemoteFile(rawPath, fileName);
    } catch (err: any) {
      if (!isMountedRef.current) return;
      Toast.show({
        type: "error",
        text1: "Share Failed",
        text2: err?.message || "Could not prepare this document for sharing. Please try again.",
      });
    } finally {
      if (isMountedRef.current) {
        setKeyBusy(docKey, null);
      }
    }
  };

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.background }]}
      edges={["left", "right"]}
    >
      <ScreenHeader
        title="Documents"
        loading={loading && !refreshing}
        rightElement={
          documents.length > 0 && !loading ? (
            <View style={[styles.countBadge, { backgroundColor: colors.primaryLight }]}>
              <Text style={[styles.countBadgeText, { color: colors.primary }]}>
                {documents.length} {documents.length === 1 ? "Upload" : "Uploads"}
              </Text>
            </View>
          ) : undefined
        }
      />

      {Boolean(error) && documents.length > 0 && (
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
        {loading && documents.length === 0 ? (
          <LoadingState message="Loading documents..." />
        ) : error && documents.length === 0 ? (
          <ErrorState title="Failed to Load Documents" message={error} onRetry={retry} />
        ) : documents.length === 0 ? (
          <EmptyState
            icon="documents-outline"
            title="No Documents Uploaded"
            subtitle="No certificates or identification documents are linked to your profile."
          />
        ) : (
          documents.map((doc, idx) => {
            if (!doc || typeof doc !== "object") return null;
            const docKey = getDocumentStableKey(doc, idx);
            const rawPath = getDocumentRawPath(doc);
            const docTypeStr =
              typeof doc.document_type === "string" && Number.isNaN(Number(doc.document_type))
                ? doc.document_type.trim()
                : "";
            const trimmedFileName = String(doc.file_name || "").trim();
            const docTitle =
              String(doc.document_type_name || "").trim() ||
              String(doc.title || "").trim() ||
              trimmedFileName ||
              docTypeStr ||
              `Document #${idx + 1}`;
            const fileNameSub =
              trimmedFileName && trimmedFileName !== docTitle ? trimmedFileName : "";
            const uploadDate = formatDisplayDate(doc.created_at);
            const fileHint = trimmedFileName || rawPath;
            const typeMeta = getFileTypeMeta(
              fileHint,
              isDark,
              colors.primary,
              colors.primaryLight
            );
            const busyAction = busyByKey[docKey];
            const isViewing = busyAction === "view";
            const isDownloading = busyAction === "download";
            const isSharing = busyAction === "share";
            const isBusy = Boolean(busyAction);
            const isDownloaded = Boolean(downloadedKeys[docKey]);

            return (
              <View
                key={docKey}
                style={[
                  styles.card,
                  { backgroundColor: colors.cardBg, borderColor: colors.border },
                ]}
              >
                <View style={styles.cardInfo}>
                  <View style={[styles.iconBox, { backgroundColor: typeMeta.bg }]}>
                    <Ionicons name={typeMeta.icon} size={22} color={typeMeta.color} />
                  </View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <View style={styles.titleRow}>
                      <Text
                        style={[styles.docTitle, { color: colors.textPrimary }]}
                        numberOfLines={2}
                      >
                        {docTitle}
                      </Text>
                      {rawPath ? (
                        <TouchableOpacity
                          style={[
                            styles.shareIconBtn,
                            {
                              backgroundColor: colors.surfaceSubtle,
                              borderColor: colors.border,
                              opacity: isBusy ? 0.65 : 1,
                            },
                          ]}
                          onPress={() => handleShareDocument(doc, rawPath, docKey)}
                          disabled={isBusy}
                          activeOpacity={0.75}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          accessibilityLabel="Share document"
                        >
                          {isSharing ? (
                            <ActivityIndicator size="small" color={colors.primary} />
                          ) : (
                            <Ionicons
                              name="share-social-outline"
                              size={17}
                              color={colors.textPrimary}
                            />
                          )}
                        </TouchableOpacity>
                      ) : null}
                    </View>

                    {fileNameSub ? (
                      <Text
                        style={[styles.docFileName, { color: colors.textSecondary }]}
                        numberOfLines={1}
                      >
                        {fileNameSub}
                      </Text>
                    ) : null}

                    {uploadDate ? (
                      <View style={styles.dateRow}>
                        <Ionicons name="calendar-outline" size={12} color={colors.textMuted} />
                        <Text style={[styles.docDate, { color: colors.textMuted }]}>
                          Uploaded {uploadDate}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </View>

                {rawPath ? (
                  <View style={[styles.actionRow, { borderTopColor: colors.border }]}>
                    <TouchableOpacity
                      style={[
                        styles.viewBtn,
                        {
                          backgroundColor: colors.primaryLight,
                          borderColor: colors.primary,
                          opacity: isBusy ? 0.65 : 1,
                        },
                      ]}
                      onPress={() => handleViewDocument(doc, rawPath, docKey)}
                      disabled={isBusy}
                      activeOpacity={0.75}
                    >
                      {isViewing ? (
                        <ActivityIndicator size="small" color={colors.primary} />
                      ) : (
                        <Ionicons name="eye-outline" size={15} color={colors.primary} />
                      )}
                      <Text style={[styles.viewBtnText, { color: colors.primary }]}>
                        {isViewing ? "Opening..." : "View"}
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.downloadBtn,
                        {
                          backgroundColor: isDownloaded ? "#10B981" : colors.primary,
                          opacity: isBusy ? 0.65 : 1,
                        },
                      ]}
                      onPress={() => handleDownloadDocument(doc, rawPath, docKey)}
                      disabled={isBusy}
                      activeOpacity={0.8}
                    >
                      {isDownloading ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <Ionicons
                          name={isDownloaded ? "checkmark-circle-outline" : "download-outline"}
                          size={15}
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
  countBadgeText: { fontSize: 11.5, fontWeight: "700" },
  scrollContent: { padding: 16, paddingBottom: 32 },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    marginBottom: 12,
  },
  cardInfo: { flexDirection: "row", alignItems: "flex-start" },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  docTitle: { flex: 1, fontSize: 14.5, fontWeight: "700" },
  shareIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  docFileName: { fontSize: 12, marginTop: 3 },
  dateRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 4,
  },
  docDate: { fontSize: 11.5, fontWeight: "500" },
  actionRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  viewBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 8.5,
    borderRadius: 10,
    borderWidth: 1,
    gap: 5,
  },
  viewBtnText: { fontSize: 12.5, fontWeight: "700" },
  downloadBtn: {
    flex: 1.3,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 8.5,
    borderRadius: 10,
    gap: 5,
  },
  downloadBtnText: { color: "#FFFFFF", fontSize: 12.5, fontWeight: "700" },
});
