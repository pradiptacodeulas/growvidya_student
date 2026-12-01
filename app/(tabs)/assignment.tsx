import React, { useState, useMemo, useCallback } from "react";
import {
  StyleSheet,
  Text,
  View,
  FlatList,
  ScrollView,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useFocusEffect } from "@react-navigation/native";
import { useTheme } from "../../context/ThemeContext";
import { useApp } from "../../context/AppContext";
import { useAuth } from "../../context/AuthContext";
import {
  AssignmentItem,
  AssignmentStatus,
  parseLocalDate,
} from "../../services/assignmentService";
import { AssignmentCard } from "../../components/assignment/AssignmentCard";
import {
  EmptyState,
  ErrorState,
  InlineErrorBanner,
  LoadingState,
} from "../../components/common/StateView";
import {
  AssignmentLifecycle,
  deriveAssignmentLifecycle,
} from "../../utils/assignmentHelpers";

type StatusFilter = "All" | AssignmentStatus;

interface AssignmentListEntry {
  item: AssignmentItem;
  lifecycle: AssignmentLifecycle;
  dueTimestamp: number;
}

const STATUS_FILTERS: StatusFilter[] = [
  "All",
  "Pending",
  "In Progress",
  "Attempted",
  "Scheduled",
  "Expired",
];

const getDueTimestamp = (item: AssignmentItem): number => {
  if (item.end_datetime) {
    const parsedEnd = parseLocalDate(item.end_datetime);
    if (parsedEnd && Number.isFinite(parsedEnd.getTime())) {
      return parsedEnd.getTime();
    }
  }

  const baseDate = parseLocalDate(item.due_date);
  if (!baseDate || !Number.isFinite(baseDate.getTime())) {
    return 0;
  }

  const result = new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate(),
    23,
    59,
    59,
    999
  );

  if (item.end_time) {
    const parts = String(item.end_time).trim().split(":");
    const hh = Number(parts[0]);
    const mm = Number(parts[1] ?? 0);
    const ss = Number(parts[2] ?? 59);
    if (Number.isFinite(hh) && Number.isFinite(mm)) {
      result.setHours(hh, mm, Number.isFinite(ss) ? ss : 59, 999);
    }
  }

  return result.getTime();
};

const compareIdsDesc = (
  aId: number | string,
  bId: number | string
): number => {
  const aStr = String(aId ?? "").trim();
  const bStr = String(bId ?? "").trim();
  const aNum = aStr !== "" ? Number(aStr) : Number.NaN;
  const bNum = bStr !== "" ? Number(bStr) : Number.NaN;

  if (Number.isFinite(aNum) && Number.isFinite(bNum)) {
    if (bNum !== aNum) return bNum - aNum;
  }
  return bStr.localeCompare(aStr);
};

export default function AssignmentScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const {
    apiAssignments,
    loadingAssignments,
    assignmentsError,
    fetchAssignments,
  } = useApp();
  const { token } = useAuth();

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSubject, setSelectedSubject] = useState<string>("All");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("All");
  const [refreshing, setRefreshing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (token) {
        fetchAssignments();
      }
    }, [token, fetchAssignments])
  );

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await fetchAssignments();
    } finally {
      setRefreshing(false);
    }
  }, [fetchAssignments]);

  const enrichedAssignments = useMemo<AssignmentListEntry[]>(
    () =>
      apiAssignments.map((item) => ({
        item,
        lifecycle: deriveAssignmentLifecycle(item),
        dueTimestamp: getDueTimestamp(item),
      })),
    [apiAssignments]
  );

  const subjects = useMemo(() => {
    const set = new Set<string>();
    enrichedAssignments.forEach(({ item }) => {
      const name = (item.subject_name || "").trim();
      if (name) set.add(name);
    });
    return ["All", ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [enrichedAssignments]);

  const effectiveSubject = subjects.includes(selectedSubject)
    ? selectedSubject
    : "All";

  const statusCounts = useMemo(() => {
    const counts: Record<StatusFilter, number> = {
      All: enrichedAssignments.length,
      Pending: 0,
      "In Progress": 0,
      Attempted: 0,
      Scheduled: 0,
      Expired: 0,
    };
    enrichedAssignments.forEach(({ lifecycle }) => {
      counts[lifecycle.displayStatus] += 1;
    });
    return counts;
  }, [enrichedAssignments]);

  const filteredAssignments = useMemo(() => {
    const term = searchQuery.trim().toLowerCase();

    return enrichedAssignments
      .filter(({ item, lifecycle }) => {
        if (
          statusFilter !== "All" &&
          lifecycle.displayStatus !== statusFilter
        ) {
          return false;
        }

        if (
          effectiveSubject !== "All" &&
          (item.subject_name || "").trim() !== effectiveSubject
        ) {
          return false;
        }

        if (term) {
          const title = (item.title || "").toLowerCase();
          const subject = (item.subject_name || "").toLowerCase();
          const typeName = (
            item.type_name ||
            item.assignment_type ||
            ""
          ).toLowerCase();
          if (
            !title.includes(term) &&
            !subject.includes(term) &&
            !typeName.includes(term)
          ) {
            return false;
          }
        }

        return true;
      })
      .sort((a, b) => {
        if (b.dueTimestamp !== a.dueTimestamp) {
          return b.dueTimestamp - a.dueTimestamp;
        }
        return compareIdsDesc(a.item.id, b.item.id);
      });
  }, [enrichedAssignments, searchQuery, effectiveSubject, statusFilter]);

  const navigateToAttempt = useCallback(
    (item: AssignmentItem) => {
      router.push({
        pathname: "/assignment-attempt",
        params: {
          id: String(item.id),
          title: item.title,
        },
      });
    },
    [router]
  );

  const navigateToResult = useCallback(
    (item: AssignmentItem) => {
      router.push({
        pathname: "/assignment-result",
        params: {
          id: String(item.id),
          title: item.title,
        },
      });
    },
    [router]
  );

  const renderAssignmentCard = useCallback(
    ({ item: entry }: { item: AssignmentListEntry }) => (
      <AssignmentCard
        item={entry.item}
        lifecycle={entry.lifecycle}
        onAttempt={navigateToAttempt}
        onViewResult={navigateToResult}
      />
    ),
    [navigateToAttempt, navigateToResult]
  );

  const hasFilters =
    Boolean(searchQuery.trim()) ||
    effectiveSubject !== "All" ||
    statusFilter !== "All";

  const resetFilters = useCallback(() => {
    setSearchQuery("");
    setSelectedSubject("All");
    setStatusFilter("All");
  }, []);

  const listEmptyElement = useMemo(() => {
    if (loadingAssignments && apiAssignments.length === 0) {
      return <LoadingState message="Loading assignments..." />;
    }

    if (assignmentsError && apiAssignments.length === 0) {
      return (
        <ErrorState
          title="Failed to Load Assignments"
          message={assignmentsError}
          onRetry={() => fetchAssignments()}
        />
      );
    }

    return (
      <EmptyState
        icon="document-text-outline"
        title="No Assignments Found"
        subtitle={
          hasFilters
            ? "No assignments match your current search or filters."
            : "No published assignments are available for your class yet."
        }
        actionLabel={hasFilters ? "Reset Filters" : undefined}
        onAction={hasFilters ? resetFilters : undefined}
      />
    );
  }, [
    loadingAssignments,
    apiAssignments.length,
    assignmentsError,
    hasFilters,
    fetchAssignments,
    resetFilters,
  ]);

  const showHeaderSpinner =
    loadingAssignments && apiAssignments.length > 0 && !refreshing;

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.background }]}
      edges={["top", "left", "right"]}
    >
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <View style={styles.headerTitleWrap}>
            <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>
              Assignments & Homework
            </Text>
          </View>
          {showHeaderSpinner && (
            <ActivityIndicator size="small" color={colors.primary} />
          )}
        </View>
      </View>

      {/* Search Bar */}
      <View style={styles.searchWrapper}>
        <View
          style={[
            styles.searchBox,
            {
              backgroundColor: colors.inputBg,
              borderColor: colors.inputBorder,
            },
          ]}
        >
          <Ionicons name="search-outline" size={18} color={colors.textMuted} />
          <TextInput
            style={[styles.searchInput, { color: colors.textPrimary }]}
            placeholder="Search by title or subject..."
            placeholderTextColor={colors.textMuted}
            value={searchQuery}
            onChangeText={setSearchQuery}
            returnKeyType="search"
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity
              onPress={() => setSearchQuery("")}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="close-circle" size={18} color={colors.textMuted} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Status Filter Chips */}
      <View style={styles.chipsSection}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          {STATUS_FILTERS.map((filter) => {
            const isActive = statusFilter === filter;
            const count = statusCounts[filter];
            return (
              <TouchableOpacity
                key={filter}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: isActive
                      ? colors.primary
                      : colors.surfaceSubtle,
                    borderColor: isActive ? colors.primary : colors.border,
                  },
                ]}
                onPress={() => setStatusFilter(filter)}
                activeOpacity={0.75}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    { color: isActive ? "#FFFFFF" : colors.textSecondary },
                  ]}
                >
                  {filter} ({count})
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Dynamic Subject Filter Chips */}
      {subjects.length > 1 && (
        <View style={styles.subjectChipsSection}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipsRow}
          >
            {subjects.map((subject) => {
              const isActive = effectiveSubject === subject;
              return (
                <TouchableOpacity
                  key={subject}
                  style={[
                    styles.subjectChip,
                    {
                      backgroundColor: isActive
                        ? colors.primaryLight
                        : colors.surface,
                      borderColor: isActive ? colors.primary : colors.border,
                    },
                  ]}
                  onPress={() => setSelectedSubject(subject)}
                  activeOpacity={0.75}
                >
                  <Text
                    style={[
                      styles.subjectChipText,
                      {
                        color: isActive ? colors.primary : colors.textSecondary,
                        fontWeight: isActive ? "700" : "500",
                      },
                    ]}
                  >
                    {subject === "All" ? "All Subjects" : subject}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      )}

      {/* Inline error banner when stale data exists */}
      {Boolean(assignmentsError) && apiAssignments.length > 0 && (
        <InlineErrorBanner
          message={assignmentsError!}
          onRetry={() => fetchAssignments()}
        />
      )}

      {/* Assignment FlatList */}
      <FlatList
        data={filteredAssignments}
        keyExtractor={(entry) => String(entry.item.id)}
        renderItem={renderAssignmentCard}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={listEmptyElement}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            colors={[colors.primary]}
            tintColor={colors.primary}
          />
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 6,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  headerTitleWrap: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 21,
    fontWeight: "700",
  },
  searchWrapper: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 6,
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 42,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
  },
  chipsSection: {
    paddingVertical: 6,
  },
  subjectChipsSection: {
    paddingBottom: 6,
  },
  chipsRow: {
    paddingHorizontal: 16,
    gap: 8,
  },
  filterChip: {
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: "600",
  },
  subjectChip: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 10,
    borderWidth: 1,
  },
  subjectChipText: {
    fontSize: 12,
  },
  listContent: {
    padding: 16,
    paddingTop: 8,
    paddingBottom: 32,
    flexGrow: 1,
  },
});
