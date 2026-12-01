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
import { SyllabusItem } from "../services/dashboardService";
import { ScreenHeader } from "../components/common/ScreenHeader";
import { AppBottomSheet } from "../components/common/AppBottomSheet";
import { FilterRowConfig, SearchFilterBar } from "../components/common/SearchFilterBar";
import {
  EmptyState,
  ErrorState,
  InlineErrorBanner,
  LoadingState,
} from "../components/common/StateView";

type StatusFilterType = "all" | "1" | "2" | "3";

const STATUS_FILTERS: { key: StatusFilterType; label: string }[] = [
  { key: "all", label: "All Status" },
  { key: "1", label: "Pending" },
  { key: "2", label: "Progress" },
  { key: "3", label: "Complete" },
];

const getNormalizedStatusKey = (status?: number | string | null): "1" | "2" | "3" => {
  const s = Number(status);
  if (s === 3) return "3";
  if (s === 2) return "2";
  return "1";
};

export default function SyllabusScreen() {
  const { colors, isDark } = useTheme();
  const { apiSyllabus, loadingSyllabus, syllabusError, fetchSyllabus, dashboardData } = useApp();
  const { user, token } = useAuth();

  const [selectedSubject, setSelectedSubject] = useState<string>("all");
  const [selectedStatus, setSelectedStatus] = useState<StatusFilterType>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedItem, setSelectedItem] = useState<SyllabusItem | null>(null);
  const [lastSelectedItem, setLastSelectedItem] = useState<SyllabusItem | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const isMountedRef = useRef(true);
  const loadingSyllabusRef = useRef(loadingSyllabus);
  loadingSyllabusRef.current = loadingSyllabus;

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (selectedItem) {
      setLastSelectedItem(selectedItem);
    }
  }, [selectedItem]);

  const activeSheetItem = selectedItem ?? lastSelectedItem;

  const studentClassName =
    dashboardData?.student?.class_name || user?.class_name || "-";
  const currentAcademicYearId =
    dashboardData?.student?.academic_year ?? user?.academic_year ?? null;
  const currentAcademicYearName =
    String(dashboardData?.student?.academic_year_name || user?.academic_year_name || "")
      .trim()
      .toLowerCase();

  const getItemClassName = useCallback(
    (item: SyllabusItem): string => {
      if (item.class_name && String(item.class_name).trim() !== "") {
        return String(item.class_name).trim();
      }
      if (
        item.academic_year !== undefined &&
        item.academic_year !== null &&
        String(item.academic_year).trim() !== "" &&
        currentAcademicYearId !== null &&
        String(item.academic_year) !== String(currentAcademicYearId)
      ) {
        return "-";
      }
      const itemYearName = String(item.academic_year_name || "").trim().toLowerCase();
      if (itemYearName && currentAcademicYearName && itemYearName !== currentAcademicYearName) {
        return "-";
      }
      return studentClassName;
    },
    [studentClassName, currentAcademicYearId, currentAcademicYearName]
  );

  const getStatusMeta = useCallback(
    (status?: number | string) => {
      const key = getNormalizedStatusKey(status);
      if (key === "3") {
        return {
          label: "Complete",
          icon: "checkmark-circle" as const,
          color: "#10B981",
          bg: isDark ? "#064E3B" : "#ECFDF5",
        };
      }
      if (key === "2") {
        return {
          label: "Progress",
          icon: "sync-circle" as const,
          color: "#0284C7",
          bg: isDark ? "#0C4A6E" : "#E0F2FE",
        };
      }
      return {
        label: "Pending",
        icon: "time-outline" as const,
        color: "#EF4444",
        bg: isDark ? "#7F1D1D" : "#FEE2E2",
      };
    },
    [isDark]
  );

  const handleOpenItem = useCallback((item: SyllabusItem) => {
    setSelectedItem(item);
  }, []);

  const handleDismissSheet = useCallback(() => {
    setSelectedItem(null);
  }, []);

  useEffect(() => {
    if (token && !loadingSyllabusRef.current) {
      fetchSyllabus();
    }
  }, [token, fetchSyllabus]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await fetchSyllabus();
    } finally {
      if (isMountedRef.current) {
        setRefreshing(false);
      }
    }
  }, [fetchSyllabus]);

  const subjectList = useMemo(() => {
    const byNormName = new Map<string, { id: string; name: string; ids: Set<string> }>();
    apiSyllabus.forEach((item) => {
      const displayName = String(item.subject_name || "").trim();
      if (!displayName) return;
      const normName = displayName.toLowerCase();
      const rawKey = String(item.subject_id ?? displayName);
      const existing = byNormName.get(normName);
      if (existing) {
        existing.ids.add(rawKey);
      } else {
        byNormName.set(normName, {
          id: rawKey,
          name: displayName,
          ids: new Set([rawKey]),
        });
      }
    });
    return Array.from(byNormName.values());
  }, [apiSyllabus]);

  // Reset stale subject selection if it disappears after refresh
  useEffect(() => {
    if (selectedSubject !== "all" && !subjectList.some((s) => s.id === selectedSubject)) {
      setSelectedSubject("all");
    }
  }, [selectedSubject, subjectList]);

  const selectedSubjectEntry = useMemo(
    () => subjectList.find((s) => s.id === selectedSubject) || null,
    [subjectList, selectedSubject]
  );

  const filteredSyllabus = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return apiSyllabus.filter((item) => {
      if (q) {
        const subject = (item.subject_name || "").toLowerCase();
        const lesson = (item.lession || item.lesson || "").toLowerCase();
        const year = (item.academic_year_name || item.academic_year_code || "").toLowerCase();
        if (!subject.includes(q) && !lesson.includes(q) && !year.includes(q)) {
          return false;
        }
      }

      if (selectedSubject !== "all") {
        const itemKey = String(item.subject_id ?? item.subject_name ?? "");
        const itemNormName = String(item.subject_name || "").trim().toLowerCase();
        const matchId = selectedSubjectEntry
          ? selectedSubjectEntry.ids.has(itemKey)
          : itemKey === selectedSubject;
        const matchName = selectedSubjectEntry
          ? itemNormName === selectedSubjectEntry.name.toLowerCase()
          : itemNormName === selectedSubject.toLowerCase();
        if (!matchId && !matchName) {
          return false;
        }
      }

      if (selectedStatus !== "all") {
        if (getNormalizedStatusKey(item.status) !== selectedStatus) {
          return false;
        }
      }

      return true;
    });
  }, [apiSyllabus, searchQuery, selectedSubject, selectedSubjectEntry, selectedStatus]);

  const hasActiveFilters =
    selectedSubject !== "all" || selectedStatus !== "all" || searchQuery.trim().length > 0;

  const clearFilters = useCallback(() => {
    setSelectedSubject("all");
    setSelectedStatus("all");
    setSearchQuery("");
  }, []);

  const filterRows = useMemo<FilterRowConfig[]>(() => {
    const rows: FilterRowConfig[] = [];
    if (subjectList.length > 0) {
      rows.push({
        key: "subjects",
        selectedKey: selectedSubject,
        onSelect: setSelectedSubject,
        variant: "solid",
        options: [
          { key: "all", label: "All Subjects" },
          ...subjectList.map((subj) => ({ key: subj.id, label: subj.name })),
        ],
      });
    }
    rows.push({
      key: "status",
      selectedKey: selectedStatus,
      onSelect: (key) => setSelectedStatus(key as StatusFilterType),
      variant: "outline",
      options: STATUS_FILTERS,
      trailingAction: hasActiveFilters
        ? { label: "Clear", onPress: clearFilters, icon: "close" }
        : undefined,
    });
    return rows;
  }, [subjectList, selectedSubject, selectedStatus, hasActiveFilters, clearFilters]);

  const hideFilters = Boolean(syllabusError) && apiSyllabus.length === 0;

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.background }]}
      edges={["left", "right"]}
    >
      <ScreenHeader title="My Syllabus" loading={loadingSyllabus && !refreshing} />

      {!hideFilters && (
        <SearchFilterBar
          searchQuery={searchQuery}
          onChangeSearch={setSearchQuery}
          placeholder="Search subject, lesson, or topic..."
          filterRows={filterRows}
        />
      )}

      {Boolean(syllabusError) && apiSyllabus.length > 0 && (
        <InlineErrorBanner message={syllabusError} onRetry={() => fetchSyllabus()} />
      )}

      {/* Main Content */}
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
        {/* Syllabus Cards */}
        {loadingSyllabus && apiSyllabus.length === 0 ? (
          <LoadingState message="Loading syllabus..." />
        ) : syllabusError && apiSyllabus.length === 0 ? (
          <ErrorState
            title="Failed to Load Syllabus"
            message={syllabusError}
            onRetry={() => fetchSyllabus()}
          />
        ) : filteredSyllabus.length === 0 ? (
          <EmptyState
            icon="book-outline"
            title="No Syllabus Found"
            subtitle="No syllabus records are available for the selected filters."
            actionLabel={hasActiveFilters ? "Clear" : undefined}
            onAction={hasActiveFilters ? clearFilters : undefined}
          />
        ) : (
          filteredSyllabus.map((item, idx) => {
            const statusMeta = getStatusMeta(item.status);
            const lessonText = item.lession || item.lesson || "-";
            const academicYear = item.academic_year_name || item.academic_year_code || "-";
            const classLabel = getItemClassName(item);

            return (
              <TouchableOpacity
                key={item.id ?? idx}
                style={[
                  styles.card,
                  { backgroundColor: colors.cardBg, borderColor: colors.border },
                ]}
                onPress={() => handleOpenItem(item)}
                activeOpacity={0.8}
              >
                {/* Top Row: Subject Badge & Status */}
                <View style={styles.cardTop}>
                  <View style={[styles.subjectBadge, { backgroundColor: colors.primaryLight }]}>
                    <Ionicons name="library-outline" size={13} color={colors.primary} />
                    <Text style={[styles.subjectBadgeText, { color: colors.primary }]}>
                      {item.subject_name || "-"}
                    </Text>
                  </View>

                  <View style={[styles.statusBadge, { backgroundColor: statusMeta.bg }]}>
                    <Ionicons name={statusMeta.icon} size={13} color={statusMeta.color} />
                    <Text style={[styles.statusText, { color: statusMeta.color }]}>
                      {statusMeta.label}
                    </Text>
                  </View>
                </View>

                {/* Lesson / Syllabus Topics Preview */}
                <Text style={[styles.lessonLabel, { color: colors.textMuted }]}>
                  Lesson / Syllabus Topics
                </Text>
                <Text
                  style={[styles.lessonPreview, { color: colors.textPrimary }]}
                  numberOfLines={3}
                >
                  {lessonText}
                </Text>

                {/* Footer: Class + Academic Year + View button */}
                <View style={[styles.cardFooter, { borderTopColor: colors.border }]}>
                  <View style={styles.metaGroup}>
                    <View style={styles.metaItem}>
                      <Ionicons name="school-outline" size={13} color={colors.textMuted} />
                      <Text style={[styles.metaText, { color: colors.textMuted }]}>
                        {classLabel}
                      </Text>
                    </View>
                    <Text style={[styles.metaDot, { color: colors.textMuted }]}>•</Text>
                    <View style={styles.metaItem}>
                      <Ionicons name="calendar-outline" size={13} color={colors.textMuted} />
                      <Text
                        style={[styles.metaText, { color: colors.textMuted }]}
                        numberOfLines={1}
                      >
                        {academicYear}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.viewAction}>
                    <Ionicons name="eye-outline" size={14} color={colors.primary} />
                    <Text style={[styles.viewActionText, { color: colors.primary }]}>View</Text>
                  </View>
                </View>
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>

      {/* View Lesson Bottom Sheet */}
      <AppBottomSheet
        visible={Boolean(selectedItem)}
        onClose={handleDismissSheet}
        header={
          activeSheetItem ? (
            <>
              <View style={styles.sheetHeader}>
                <View style={{ flex: 1, paddingRight: 12 }}>
                  <Text style={[styles.sheetTitle, { color: colors.textPrimary }]} numberOfLines={2}>
                    {activeSheetItem.subject_name || "Syllabus Details"}
                  </Text>
                  <Text style={[styles.sheetSubtitle, { color: colors.textMuted }]}>
                    Class: {getItemClassName(activeSheetItem)}
                    {activeSheetItem.academic_year_name || activeSheetItem.academic_year_code
                      ? ` • ${activeSheetItem.academic_year_name || activeSheetItem.academic_year_code}`
                      : ""}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={handleDismissSheet}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons name="close-circle-outline" size={26} color={colors.textMuted} />
                </TouchableOpacity>
              </View>

              <View style={styles.sheetStatusRow}>
                <Text style={[styles.sheetSectionLabel, { color: colors.textSecondary }]}>
                  Lesson / Topics
                </Text>
                {(() => {
                  const st = getStatusMeta(activeSheetItem.status);
                  return (
                    <View style={[styles.statusBadge, { backgroundColor: st.bg }]}>
                      <Ionicons name={st.icon} size={13} color={st.color} />
                      <Text style={[styles.statusText, { color: st.color }]}>{st.label}</Text>
                    </View>
                  );
                })()}
              </View>
            </>
          ) : null
        }
      >
        {activeSheetItem && (
          <>
            <View
              style={[
                styles.sheetTopicBox,
                { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.sheetTopicText, { color: colors.textPrimary }]}>
                {activeSheetItem.lession ||
                  activeSheetItem.lesson ||
                  "No lesson details provided."}
              </Text>
            </View>

            <TouchableOpacity
              style={[styles.closeSheetBtn, { backgroundColor: colors.primary }]}
              onPress={handleDismissSheet}
              activeOpacity={0.85}
            >
              <Text style={styles.closeSheetBtnText}>Close</Text>
            </TouchableOpacity>
          </>
        )}
      </AppBottomSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 32,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    marginBottom: 12,
    elevation: 2,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
  },
  cardTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  subjectBadge: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    gap: 5,
    maxWidth: "68%",
  },
  subjectBadgeText: {
    fontSize: 12,
    fontWeight: "700",
  },
  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 12,
    gap: 4,
  },
  statusText: {
    fontSize: 11,
    fontWeight: "700",
  },
  lessonLabel: {
    fontSize: 11,
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: 0.4,
    marginBottom: 4,
  },
  lessonPreview: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "500",
    marginBottom: 12,
  },
  cardFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderTopWidth: 1,
    paddingTop: 10,
  },
  metaGroup: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    marginRight: 8,
    gap: 6,
  },
  metaItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  metaDot: {
    fontSize: 12,
  },
  metaText: {
    fontSize: 12,
  },
  viewAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  viewActionText: {
    fontSize: 12,
    fontWeight: "700",
  },
  sheetHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 12,
  },
  sheetTitle: {
    fontSize: 18,
    fontWeight: "700",
  },
  sheetSubtitle: {
    fontSize: 12,
    marginTop: 3,
  },
  sheetStatusRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  sheetSectionLabel: {
    fontSize: 12.5,
    fontWeight: "700",
  },
  sheetTopicBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
    marginBottom: 16,
  },
  sheetTopicText: {
    fontSize: 14,
    lineHeight: 22,
  },
  closeSheetBtn: {
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: "center",
  },
  closeSheetBtnText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
  },
});
