import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { router, useFocusEffect } from "expo-router";
import { useApp } from "../../context/AppContext";
import { useAuth } from "../../context/AuthContext";
import { useTheme } from "../../context/ThemeContext";
import { dashboardService, SchoolNotice } from "../../services/dashboardService";
import { StudentUserData } from "../../services/authService";
import { Avatar } from "../../components/Avatar";
import { ErrorState, LoadingState } from "../../components/common/StateView";
import { QuickNavGrid } from "../../components/dashboard/QuickNavGrid";
import { NoticeDetailModal } from "../../components/notices/NoticeDetailModal";
import { EditProfileModal } from "../../components/profile/EditProfileModal";
import { formatDisplayDate, formatTimeRange } from "../../utils/dateUtils";
import { stripHtml } from "../../utils/htmlUtils";

export default function DashboardScreen() {
  const { colors, isDark } = useTheme();
  const { dashboardData, loadingDashboard, dashboardError, fetchDashboard, fetchUnreadCount } = useApp();
  const { user, token, updateUser } = useAuth();

  const [selectedNotice, setSelectedNotice] = useState<SchoolNotice | null>(null);
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [fullProfile, setFullProfile] = useState<StudentUserData | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const hasFocusedOnceRef = useRef(false);
  const isMountedRef = useRef(true);
  const profileAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      profileAbortRef.current?.abort();
    };
  }, []);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    setFullProfile(null);
    try {
      await Promise.allSettled([fetchDashboard(), fetchUnreadCount()]);
    } finally {
      if (isMountedRef.current) {
        setRefreshing(false);
      }
    }
  }, [fetchDashboard, fetchUnreadCount]);

  // Reset initial-focus flag when auth token changes so AppContext's boot fetch isn't duplicated
  useEffect(() => {
    profileAbortRef.current?.abort();
    hasFocusedOnceRef.current = false;
    setFullProfile(null);
    setEditModalVisible(false);
  }, [token]);

  // Only refresh dashboard on returning focus (initial boot is already fetched by AppContext)
  useFocusEffect(
    useCallback(() => {
      if (!token) return;
      if (!hasFocusedOnceRef.current) {
        hasFocusedOnceRef.current = true;
        return;
      }
      fetchDashboard();
    }, [token, fetchDashboard])
  );

  const apiStudent = dashboardData?.student;
  const editSourceStudent = useMemo<StudentUserData | null>(() => {
    if (!fullProfile && !apiStudent && !user) return null;
    return {
      ...(user || {}),
      ...(apiStudent || {}),
      ...(fullProfile || {}),
    } as StudentUserData;
  }, [user, apiStudent, fullProfile]);

  const studentName =
    editSourceStudent?.full_name ||
    editSourceStudent?.fullName ||
    (editSourceStudent?.first_name
      ? `${editSourceStudent.first_name} ${editSourceStudent.last_name || ""}`.trim()
      : "") ||
    "Student";

  const admissionNo = (editSourceStudent?.admission_number || "").trim();
  const schoolName = (
    editSourceStudent?.school_name ||
    (editSourceStudent as any)?.schoolName ||
    ""
  ).trim();
  const studentEmail = editSourceStudent?.email_address || "";
  const studentContactNumber = editSourceStudent?.primary_contact_number || "—";
  const rawPicture = editSourceStudent?.picture || "";
  const heroClassName = editSourceStudent?.class_name || "";
  const heroSectionName = editSourceStudent?.section_name || "";

  const handleOpenEditProfile = useCallback(() => {
    setEditModalVisible(true);
    const hasCompleteLockedFields = Boolean(
      editSourceStudent?.date_of_birth &&
        editSourceStudent?.primary_contact_number &&
        (editSourceStudent?.gender !== undefined || editSourceStudent?.gender_name)
    );
    if (token && !hasCompleteLockedFields) {
      profileAbortRef.current?.abort();
      const controller = new AbortController();
      profileAbortRef.current = controller;

      dashboardService
        .getProfile(controller.signal)
        .then((profile) => {
          if (!isMountedRef.current || controller.signal.aborted) return;
          if (profile) setFullProfile(profile);
        })
        .catch(() => {});
    }
  }, [token, editSourceStudent]);

  const handleProfileSaved = useCallback(
    async (mergedUpdate: Partial<StudentUserData>) => {
      setFullProfile((prev) => ({
        ...(prev || editSourceStudent || ({} as StudentUserData)),
        ...mergedUpdate,
      }));
      await updateUser(mergedUpdate);
      fetchDashboard().catch(() => {});
    },
    [editSourceStudent, updateUser, fetchDashboard]
  );

  const metrics = dashboardData?.metrics;
  const totalAssignmentsCount =
    metrics?.totalAssignments ?? (dashboardData as any)?.total_assignments ?? 0;
  const attemptedCount =
    metrics?.attemptedAssignments ?? (dashboardData as any)?.total_attempted ?? 0;
  const pendingCount =
    metrics?.pendingAssignments ?? Math.max(0, totalAssignmentsCount - attemptedCount);
  const rawCompletionRate =
    totalAssignmentsCount > 0
      ? Math.round((attemptedCount / totalAssignmentsCount) * 100)
      : 0;
  const completionRate = Number.isFinite(rawCompletionRate)
    ? Math.max(0, Math.min(100, rawCompletionRate))
    : 0;
  const hasAttendanceDays = (metrics?.totalDays ?? 0) > 0;
  const attendanceDisplay = hasAttendanceDays ? `${metrics?.attendancePercentage ?? 0}%` : "—";
  const materialsCount = metrics?.materialsCount ?? 0;
  const activitiesCount = metrics?.activitiesCount ?? 0;

  const todayClasses = dashboardData?.todayClasses || [];
  const notices = dashboardData?.notices || [];

  if (loadingDashboard && !dashboardData) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={["left", "right"]}>
        <View style={styles.stateCenterContainer}>
          <LoadingState message="Loading Dashboard..." />
        </View>
      </SafeAreaView>
    );
  }

  if (!dashboardData && dashboardError) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={["left", "right"]}>
        <View style={styles.stateCenterContainer}>
          <ErrorState
            title="Failed to Load Dashboard"
            message={dashboardError}
            onRetry={() => fetchDashboard()}
            retryLabel="Try Again"
          />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={["left", "right"]}>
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
        {/* Welcome Hero Banner */}
        <LinearGradient
          colors={["#0f172a", "#1e293b", "#334155"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.heroBanner}
        >
          <TouchableOpacity
            style={styles.heroEditBtn}
            onPress={handleOpenEditProfile}
            activeOpacity={0.75}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityLabel="Edit profile"
          >
            <Ionicons name="create-outline" size={17} color="#FFFFFF" />
          </TouchableOpacity>

          <View style={styles.heroTopRow}>
            {/* Avatar */}
            <View style={styles.avatarWrapper}>
              <Avatar
                name={studentName}
                picture={rawPicture}
                gender={editSourceStudent?.gender}
                size={68}
                style={styles.heroAvatar}
              />
            </View>

            <View style={styles.heroMainInfo}>
              <View style={styles.heroTopHeaderClearance}>
                {/* Admission Badge */}
                {admissionNo ? (
                  <View style={styles.admBadge}>
                    <Ionicons name="id-card-outline" size={12} color="#FFFFFF" />
                    <Text style={styles.admBadgeText}>Adm: {admissionNo}</Text>
                  </View>
                ) : null}

                <Text style={styles.welcomeTitle} numberOfLines={1} ellipsizeMode="tail">
                  {studentName}
                </Text>
              </View>

              {schoolName ? (
                <View style={styles.heroSchoolRow}>
                  <Ionicons name="business-outline" size={13} color="#A5B4FC" />
                  <Text style={styles.heroSchoolText} numberOfLines={1} ellipsizeMode="tail">
                    {schoolName}
                  </Text>
                </View>
              ) : null}

              <View style={styles.heroMetaRow}>
                {heroClassName ? (
                  <View style={styles.heroMetaItem}>
                    <Ionicons name="school-outline" size={13} color="#F59E0B" />
                    <Text style={styles.heroMetaText}>
                      Class {heroClassName}
                      {heroSectionName ? ` - ${heroSectionName}` : ""}
                    </Text>
                  </View>
                ) : null}
                {studentEmail ? (
                  <View style={styles.heroMetaItem}>
                    <Ionicons name="mail-outline" size={13} color="#38BDF8" />
                    <Text style={styles.heroMetaText} numberOfLines={1}>
                      {studentEmail}
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>
          </View>

          {/* Quick Action in Hero */}
          <TouchableOpacity
            style={styles.viewAssignmentsBtn}
            onPress={() => router.push("/(tabs)/assignment")}
            activeOpacity={0.8}
          >
            <Ionicons name="create-outline" size={16} color="#0F172A" />
            <Text style={styles.viewAssignmentsBtnText}>View Assignments</Text>
          </TouchableOpacity>
        </LinearGradient>

        {/* Quick Navigation Cards */}
        <QuickNavGrid materialsCount={materialsCount} activitiesCount={activitiesCount} />

        {/* Bento Grid Header */}
        <View style={styles.sectionHeaderRow}>
          <View>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary, marginBottom: 2 }]}>
              Academic Overview
            </Text>
          </View>
          {loadingDashboard && <ActivityIndicator size="small" color={colors.primary} />}
        </View>

        {/* Bento Grid Layout */}
        <View style={styles.bentoGrid}>
          {/* Main Hero Bento Box: Total Assignments & Progress */}
          <TouchableOpacity
            style={[styles.bentoHeroCard, { backgroundColor: colors.cardBg, borderColor: colors.border }]}
            onPress={() => router.push("/(tabs)/assignment")}
            activeOpacity={0.9}
          >
            <View style={styles.bentoHeroTop}>
              <View style={{ flex: 1 }}>
                <View style={[styles.bentoPill, { backgroundColor: colors.primaryLight }]}>
                  <Ionicons name="layers-outline" size={12} color={colors.primary} />
                  <Text style={[styles.bentoPillText, { color: colors.primary }]}>ASSIGNMENTS</Text>
                </View>
                <Text style={[styles.bentoHeroNumber, { color: colors.textPrimary }]}>
                  {totalAssignmentsCount}
                </Text>
                <Text style={[styles.bentoHeroSubtext, { color: colors.textSecondary }]}>
                  Total assignments assigned for your class
                </Text>
              </View>

              <View style={[styles.bentoHeroIconCircle, { backgroundColor: colors.primaryLight }]}>
                <Ionicons name="book-outline" size={28} color={colors.primary} />
              </View>
            </View>

            {/* Progress Bar */}
            <View style={styles.bentoProgressContainer}>
              <View style={styles.bentoProgressHeader}>
                <Text style={[styles.bentoProgressLabel, { color: colors.textMuted }]}>Completion Rate</Text>
                <Text style={[styles.bentoProgressPercent, { color: colors.primary }]}>
                  {completionRate}% Completed
                </Text>
              </View>
              <View style={[styles.bentoProgressTrack, { backgroundColor: colors.surfaceSubtle }]}>
                <View
                  style={[
                    styles.bentoProgressBar,
                    {
                      width: `${Math.min(100, completionRate)}%`,
                      backgroundColor: colors.primary,
                    },
                  ]}
                />
              </View>
            </View>
          </TouchableOpacity>

          {/* Three Metric Cards Row */}
          <View style={styles.bentoRow}>
            {/* Attempted Card */}
            <TouchableOpacity
              style={[
                styles.bentoCardThird,
                {
                  backgroundColor: isDark ? "#064E3B20" : "#ECFDF5",
                  borderColor: isDark ? "#064E3B" : "#A7F3D0",
                },
              ]}
              onPress={() => router.push("/(tabs)/assignment")}
              activeOpacity={0.8}
            >
              <View style={[styles.bentoSmallIconBox, { backgroundColor: "#10B98120" }]}>
                <Ionicons name="checkmark-circle-outline" size={20} color="#10B981" />
              </View>
              <Text style={[styles.bentoHalfNumber, { color: "#10B981" }]}>{attemptedCount}</Text>
              <Text style={[styles.bentoHalfLabel, { color: isDark ? "#A7F3D0" : "#047857" }]}>
                Attempted
              </Text>
            </TouchableOpacity>

            {/* Pending Card */}
            <TouchableOpacity
              style={[
                styles.bentoCardThird,
                {
                  backgroundColor: isDark ? "#78350F20" : "#FEF3C7",
                  borderColor: isDark ? "#78350F" : "#FDE68A",
                },
              ]}
              onPress={() => router.push("/(tabs)/assignment")}
              activeOpacity={0.8}
            >
              <View style={[styles.bentoSmallIconBox, { backgroundColor: "#F59E0B20" }]}>
                <Ionicons name="time-outline" size={20} color="#F59E0B" />
              </View>
              <Text style={[styles.bentoHalfNumber, { color: "#F59E0B" }]}>{pendingCount}</Text>
              <Text style={[styles.bentoHalfLabel, { color: isDark ? "#FDE68A" : "#B45309" }]}>Pending</Text>
            </TouchableOpacity>

            {/* Attendance Card */}
            <TouchableOpacity
              style={[
                styles.bentoCardThird,
                {
                  backgroundColor: isDark ? "#1E1B4B20" : "#EEF2FF",
                  borderColor: isDark ? "#312E81" : "#C7D2FE",
                },
              ]}
              onPress={() => router.push("/attendance")}
              activeOpacity={0.8}
            >
              <View style={[styles.bentoSmallIconBox, { backgroundColor: "#6366F120" }]}>
                <Ionicons name="calendar-outline" size={20} color="#6366F1" />
              </View>
              <Text style={[styles.bentoHalfNumber, { color: "#6366F1" }]}>{attendanceDisplay}</Text>
              <Text style={[styles.bentoHalfLabel, { color: isDark ? "#C7D2FE" : "#4338CA" }]}>
                Attendance
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Today's Schedule Section */}
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary, marginBottom: 0 }]}>{"Today's Schedule"}</Text>
          <TouchableOpacity onPress={() => router.push("/timetable")}>
            <Text style={{ fontSize: 13, fontWeight: "700", color: colors.primary }}>View All</Text>
          </TouchableOpacity>
        </View>

        {todayClasses.length === 0 ? (
          <View style={[styles.emptyScheduleCard, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
            <Ionicons name="calendar-clear-outline" size={32} color={colors.textMuted} />
            <Text style={[styles.emptyScheduleText, { color: colors.textSecondary }]}>
              No classes scheduled for today
            </Text>
          </View>
        ) : (
          todayClasses.map((cls, idx) => {
            const roomLabel = cls.room || cls.room_no || cls.room_number;
            const timeLabel = formatTimeRange(cls.start_time, cls.end_time);
            return (
              <View
                key={cls.id ?? idx}
                style={[styles.classCard, { backgroundColor: colors.cardBg, borderColor: colors.border }]}
              >
                <View style={[styles.periodBox, { backgroundColor: colors.primaryLight }]}>
                  <Text style={[styles.periodText, { color: colors.primary }]}>{cls.period || `P${idx + 1}`}</Text>
                </View>
                <View style={styles.classDetails}>
                  <Text style={[styles.className, { color: colors.textPrimary }]}>
                    {cls.subject_name || "—"}
                  </Text>
                  {(cls.teacher_name || roomLabel) ? (
                    <Text style={[styles.classTeacher, { color: colors.textMuted }]}>
                      {[cls.teacher_name, roomLabel ? `Room ${roomLabel}` : ""].filter(Boolean).join(" • ")}
                    </Text>
                  ) : null}
                </View>
                {timeLabel ? (
                  <Text style={[styles.classTime, { color: colors.textSecondary }]}>
                    {timeLabel}
                  </Text>
                ) : null}
              </View>
            );
          })
        )}

        {/* School Notices Section */}
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary, marginBottom: 0 }]}>School Notices</Text>
          <TouchableOpacity onPress={() => router.push("/notices")}>
            <Text style={{ fontSize: 13, fontWeight: "700", color: colors.primary }}>View All</Text>
          </TouchableOpacity>
        </View>

        {notices.length === 0 ? (
          <View style={[styles.emptyScheduleCard, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
            <Ionicons name="notifications-outline" size={32} color={colors.textMuted} />
            <Text style={[styles.emptyScheduleText, { color: colors.textSecondary }]}>
              No active announcements from school
            </Text>
          </View>
        ) : (
          notices.map((notice, idx) => {
            const formattedDate = formatDisplayDate(
              notice.publish_on || notice.notice_date || notice.created_at
            );
            const cleanMessage = stripHtml(notice.message);
            return (
              <TouchableOpacity
                key={notice.id ?? idx}
                style={[styles.noticeCard, { backgroundColor: colors.cardBg, borderColor: colors.border }]}
                onPress={() => setSelectedNotice(notice)}
                activeOpacity={0.8}
              >
                <View style={styles.noticeHeader}>
                  <View style={[styles.noticePill, { backgroundColor: colors.primaryLight }]}>
                    <Ionicons name="megaphone-outline" size={12} color={colors.primary} />
                    <Text style={[styles.noticePillText, { color: colors.primary }]}>NOTICE</Text>
                  </View>
                  {!!formattedDate && (
                    <Text style={[styles.noticeDate, { color: colors.textMuted }]}>
                      {formattedDate}
                    </Text>
                  )}
                </View>

                <Text style={[styles.noticeTitle, { color: colors.textPrimary }]} numberOfLines={1}>
                  {notice.title}
                </Text>
                <Text style={[styles.noticeMessage, { color: colors.textSecondary }]} numberOfLines={2}>
                  {cleanMessage}
                </Text>
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>

      <NoticeDetailModal notice={selectedNotice} onClose={() => setSelectedNotice(null)} />

      <EditProfileModal
        visible={editModalVisible}
        sourceStudent={editSourceStudent}
        studentName={studentName}
        rawPicture={rawPicture}
        emailAddress={studentEmail || "—"}
        contactNumber={studentContactNumber}
        onClose={() => setEditModalVisible(false)}
        onSaved={handleProfileSaved}
      />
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
  stateCenterContainer: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 20,
  },
  heroBanner: {
    position: "relative",
    borderRadius: 20,
    padding: 20,
    marginBottom: 20,
    elevation: 4,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
  },
  heroEditBtn: {
    position: "absolute",
    top: 14,
    right: 14,
    zIndex: 2,
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255, 255, 255, 0.14)",
    borderColor: "rgba(255, 255, 255, 0.22)",
    borderWidth: 1,
  },
  heroTopHeaderClearance: {
    paddingRight: 42,
  },
  heroTopRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 16,
  },
  avatarWrapper: {
    position: "relative",
    marginRight: 14,
  },
  heroAvatar: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 2,
    borderColor: "rgba(255, 255, 255, 0.3)",
    backgroundColor: "#334155",
  },
  heroMainInfo: {
    flex: 1,
  },
  admBadge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    backgroundColor: "rgba(61, 94, 225, 0.3)",
    borderColor: "rgba(61, 94, 225, 0.4)",
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    gap: 4,
    marginBottom: 6,
  },
  admBadgeText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "700",
  },
  welcomeTitle: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "600",
    marginBottom: 4,
  },
  heroSchoolRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginBottom: 6,
  },
  heroSchoolText: {
    flex: 1,
    color: "rgba(255, 255, 255, 0.88)",
    fontSize: 12.5,
    fontWeight: "600",
  },
  heroMetaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  heroMetaItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  heroMetaText: {
    color: "rgba(255, 255, 255, 0.7)",
    fontSize: 12,
  },
  viewAssignmentsBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F59E0B",
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 25,
    alignSelf: "flex-start",
    gap: 6,
    elevation: 2,
  },
  viewAssignmentsBtnText: {
    color: "#0F172A",
    fontSize: 13,
    fontWeight: "700",
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "700",
    marginBottom: 12,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  bentoGrid: {
    gap: 12,
    marginBottom: 20,
  },
  bentoHeroCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
    elevation: 2,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
  },
  bentoHeroTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 16,
  },
  bentoPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    alignSelf: "flex-start",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    marginBottom: 8,
  },
  bentoPillText: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.5,
  },
  bentoHeroNumber: {
    fontSize: 32,
    fontWeight: "800",
    lineHeight: 36,
  },
  bentoHeroSubtext: {
    fontSize: 12,
    marginTop: 4,
  },
  bentoHeroIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: "center",
    justifyContent: "center",
  },
  bentoProgressContainer: {
    marginTop: 6,
  },
  bentoProgressHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 6,
  },
  bentoProgressLabel: {
    fontSize: 11,
    fontWeight: "600",
  },
  bentoProgressPercent: {
    fontSize: 11,
    fontWeight: "700",
  },
  bentoProgressTrack: {
    height: 8,
    borderRadius: 4,
    overflow: "hidden",
  },
  bentoProgressBar: {
    height: "100%",
    borderRadius: 4,
  },
  bentoRow: {
    flexDirection: "row",
    gap: 10,
  },
  bentoCardThird: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    alignItems: "center",
  },
  bentoSmallIconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  bentoHalfNumber: {
    fontSize: 20,
    fontWeight: "800",
    marginBottom: 2,
  },
  bentoHalfLabel: {
    fontSize: 11,
    fontWeight: "700",
  },
  emptyScheduleCard: {
    padding: 24,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: "center",
    marginBottom: 16,
  },
  emptyScheduleText: {
    fontSize: 13,
    marginTop: 8,
  },
  classCard: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 10,
  },
  periodBox: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    marginRight: 12,
  },
  periodText: {
    fontSize: 12,
    fontWeight: "800",
  },
  classDetails: {
    flex: 1,
  },
  className: {
    fontSize: 14,
    fontWeight: "700",
  },
  classTeacher: {
    fontSize: 12,
    marginTop: 2,
  },
  classTime: {
    fontSize: 12,
    fontWeight: "600",
  },
  noticeCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    marginBottom: 10,
  },
  noticeHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  noticePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  noticePillText: {
    fontSize: 10,
    fontWeight: "700",
  },
  noticeDate: {
    fontSize: 11,
  },
  noticeTitle: {
    fontSize: 15,
    fontWeight: "700",
    marginBottom: 4,
  },
  noticeMessage: {
    fontSize: 13,
    lineHeight: 18,
  },
});
