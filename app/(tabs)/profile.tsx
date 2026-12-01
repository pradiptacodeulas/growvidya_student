import React, { useEffect, useState, useCallback, useRef } from "react";
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  Switch,
  RefreshControl,
  ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import Toast from "react-native-toast-message";
import { router } from "expo-router";
import { useTheme } from "../../context/ThemeContext";
import { useApp } from "../../context/AppContext";
import { useAuth } from "../../context/AuthContext";
import { dashboardService } from "../../services/dashboardService";
import { StudentUserData } from "../../services/authService";
import { Avatar } from "../../components/Avatar";
import { appDialog } from "../../components/common/AppDialog";
import { InlineErrorBanner } from "../../components/common/StateView";
import { EditProfileModal } from "../../components/profile/EditProfileModal";
import { formatDisplayDate } from "../../utils/dateUtils";
import { formatGenderLabel } from "../../utils/studentFormat";

const formatTextField = (nameVal?: string | null, rawVal?: number | string | null): string => {
  if (nameVal && String(nameVal).trim()) return String(nameVal).trim();
  if (rawVal !== undefined && rawVal !== null) {
    const str = String(rawVal).trim();
    if (str && isNaN(Number(str))) return str;
  }
  return "—";
};

const buildStudentSyncKey = (student?: Partial<StudentUserData> | null): string =>
  student
    ? `${student.id ?? ""}_${student.class ?? ""}_${student.section ?? ""}_${student.roll_number ?? ""}_${student.first_name ?? ""}_${student.last_name ?? ""}_${student.picture ?? ""}`
    : "";

export default function ProfileScreen() {
  const { colors, isDark, toggleTheme } = useTheme();
  const { dashboardData, fetchDashboard, loadingDashboard } = useApp();
  const { user, token, logout, updateUser } = useAuth();

  const [fullProfile, setFullProfile] = useState<StudentUserData | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [profileError, setProfileError] = useState("");
  const [editModalVisible, setEditModalVisible] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);
  const lastSavedSyncKeyRef = useRef<string | null>(null);

  const loadFullProfile = useCallback(async () => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setProfileLoading(true);
    setProfileError("");
    try {
      const data = await dashboardService.getProfile(controller.signal);
      if (controller.signal.aborted) return;
      if (data) {
        setFullProfile(data);
        updateUser(data).catch(() => {});
      }
    } catch (err: any) {
      if (err?.aborted || err?.name === "AbortError" || controller.signal.aborted) return;
      const msg = err?.message || "Failed to load profile details.";
      setProfileError(msg);
      Toast.show({
        type: "error",
        text1: "Profile Load Failed",
        text2: msg,
      });
    } finally {
      if (!controller.signal.aborted) {
        setProfileLoading(false);
      }
    }
  }, [updateUser]);

  const dashboardStudentSyncKey = buildStudentSyncKey(dashboardData?.student);

  useEffect(() => {
    lastSavedSyncKeyRef.current = null;
  }, [token]);

  useEffect(() => {
    if (token) {
      if (
        lastSavedSyncKeyRef.current &&
        dashboardStudentSyncKey === lastSavedSyncKeyRef.current
      ) {
        lastSavedSyncKeyRef.current = null;
        return;
      }
      loadFullProfile();
    } else {
      abortControllerRef.current?.abort();
      setFullProfile(null);
      setProfileError("");
      setEditModalVisible(false);
    }
    return () => {
      abortControllerRef.current?.abort();
    };
  }, [token, dashboardStudentSyncKey, loadFullProfile]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.allSettled([loadFullProfile(), fetchDashboard()]);
    } finally {
      setRefreshing(false);
    }
  }, [loadFullProfile, fetchDashboard]);

  const apiStudent = fullProfile || dashboardData?.student;

  const studentName =
    apiStudent?.full_name ||
    apiStudent?.fullName ||
    (apiStudent?.first_name ? `${apiStudent.first_name} ${apiStudent.last_name || ""}`.trim() : "") ||
    (user?.first_name ? `${user.first_name} ${user.last_name || ""}`.trim() : "") ||
    "Student";

  const admissionNo = apiStudent?.admission_number || user?.admission_number || "—";
  const studentId = apiStudent?.id || user?.id || "—";
  const schoolName = (
    apiStudent?.school_name ||
    (apiStudent as any)?.schoolName ||
    user?.school_name ||
    (user as any)?.schoolName ||
    ""
  ).trim();
  const rawPicture = apiStudent?.picture || user?.picture || "";

  const className = apiStudent?.class_name || user?.class_name || "—";
  const sectionName = apiStudent?.section_name || user?.section_name || "";
  const rollNumber = apiStudent?.roll_number || user?.roll_number || "—";
  const emailAddress = apiStudent?.email_address || user?.email_address || "—";
  const contactNumber = apiStudent?.primary_contact_number || user?.primary_contact_number || "—";

  const resolvedGender = apiStudent?.gender ?? user?.gender;
  const genderDisplay = formatGenderLabel(
    resolvedGender,
    apiStudent?.gender_name ?? user?.gender_name
  );
  const bloodGroupDisplay = apiStudent?.blood_group_name || user?.blood_group_name || "—";
  const dobDisplay = formatDisplayDate(apiStudent?.date_of_birth || user?.date_of_birth, "—");
  const admissionDateDisplay = formatDisplayDate(
    apiStudent?.admission_date || user?.admission_date,
    "—"
  );
  const religionDisplay = formatTextField(
    apiStudent?.religion_name ?? user?.religion_name,
    apiStudent?.religion ?? user?.religion
  );
  const categoryDisplay = formatTextField(
    apiStudent?.category_name ?? user?.category_name,
    apiStudent?.category ?? user?.category
  );
  const houseDisplay = formatTextField(
    apiStudent?.house_name ?? user?.house_name,
    apiStudent?.house ?? user?.house
  );
  const motherTongueDisplay = formatTextField(
    apiStudent?.mother_tongue_name ?? user?.mother_tongue_name,
    apiStudent?.mother_tongue ?? user?.mother_tongue
  );
  const languagesKnownDisplay =
    (
      apiStudent?.language_known ||
      (apiStudent as any)?.languages_known ||
      user?.language_known ||
      (user as any)?.languages_known ||
      ""
    ).trim() || "—";

  const addressObj = apiStudent?.address_info || user?.address_info;
  const fullAddress = addressObj
    ? [
        addressObj.address1,
        addressObj.address2,
        addressObj.city_name,
        addressObj.state_name,
        addressObj.country_name,
        addressObj.postal_code,
      ]
        .filter(Boolean)
        .join(", ") || "—"
    : "—";

  const handleProfileSaved = async (mergedUpdate: Partial<StudentUserData>) => {
    const nextMerged: StudentUserData = {
      ...(fullProfile || (apiStudent as StudentUserData) || (user as StudentUserData) || ({} as StudentUserData)),
      ...mergedUpdate,
    };
    setFullProfile(nextMerged);
    lastSavedSyncKeyRef.current = buildStudentSyncKey({
      ...(dashboardData?.student || {}),
      ...mergedUpdate,
    });
    await updateUser(mergedUpdate);
    fetchDashboard().catch(() => {});
  };

  const handleLogout = () => {
    appDialog.alert(
      "Sign Out",
      "Are you sure you want to sign out from GrowVidya Student?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Sign Out",
          style: "destructive",
          onPress: async () => {
            await logout();
          },
        },
      ],
      { variant: "danger", icon: "log-out-outline", keepOpenWhilePending: true }
    );
  };

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.background }]}
      edges={["top", "left", "right"]}
    >
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <View style={{ flex: 1, marginRight: 12 }}>
            <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>Student Profile</Text>
          </View>
          {(loadingDashboard || profileLoading) && !refreshing && (
            <ActivityIndicator size="small" color={colors.primary} />
          )}
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          token ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              colors={[colors.primary]}
              tintColor={colors.primary}
            />
          ) : undefined
        }
      >
        {!!profileError && (
          <InlineErrorBanner
            message={profileError}
            onRetry={loadFullProfile}
            style={styles.inlineErrorOverride}
          />
        )}

        <View style={[styles.profileCard, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
          <TouchableOpacity
            style={[styles.profileCardEditBtn, { backgroundColor: colors.primaryLight }]}
            onPress={() => setEditModalVisible(true)}
            activeOpacity={0.75}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityLabel="Edit profile"
          >
            <Ionicons name="create-outline" size={18} color={colors.primary} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.avatarTouchWrapper}
            onPress={() => setEditModalVisible(true)}
            activeOpacity={0.85}
          >
            <Avatar
              name={studentName}
              picture={rawPicture}
              gender={resolvedGender}
              size={84}
              style={styles.avatar}
            />
            <View
              style={[
                styles.cameraBadge,
                { backgroundColor: colors.primary, borderColor: colors.cardBg },
              ]}
            >
              <Ionicons name="camera" size={13} color="#FFFFFF" />
            </View>
          </TouchableOpacity>

          <Text style={[styles.name, { color: colors.textPrimary }]}>{studentName}</Text>
          {schoolName ? (
            <View style={styles.schoolNameRow}>
              <Ionicons name="business-outline" size={14} color={colors.primary} />
              <Text
                style={[styles.schoolNameText, { color: colors.textSecondary }]}
                numberOfLines={2}
              >
                {schoolName}
              </Text>
            </View>
          ) : null}
          <Text style={[styles.idBadge, { color: colors.primary, backgroundColor: colors.primaryLight }]}>
            Student ID: #{studentId}
          </Text>

          <View style={styles.gridContainer}>
            <View style={styles.gridItem}>
              <Text style={[styles.gridLabel, { color: colors.textMuted }]}>Class & Sec</Text>
              <Text style={[styles.gridValue, { color: colors.textPrimary }]}>
                {className}
                {sectionName ? ` - ${sectionName}` : ""}
              </Text>
            </View>
            <View style={[styles.columnDivider, { backgroundColor: colors.border }]} />
            <View style={styles.gridItem}>
              <Text style={[styles.gridLabel, { color: colors.textMuted }]}>Adm. No.</Text>
              <Text style={[styles.gridValue, { color: colors.textPrimary }]}>{admissionNo}</Text>
            </View>
            <View style={[styles.columnDivider, { backgroundColor: colors.border }]} />
            <View style={styles.gridItem}>
              <Text style={[styles.gridLabel, { color: colors.textMuted }]}>Roll No.</Text>
              <Text style={[styles.gridValue, { color: colors.primary }]}>{rollNumber}</Text>
            </View>
          </View>
        </View>

        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Personal & Contact Info</Text>

        <View style={[styles.infoGroup, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
          <View style={styles.infoRow}>
            <Ionicons name="calendar-outline" size={20} color={colors.primary} />
            <View style={styles.infoText}>
              <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Date of Birth (DOB)</Text>
              <Text style={[styles.infoValue, { color: colors.textPrimary }]}>{dobDisplay}</Text>
            </View>
          </View>
          <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />
          <View style={styles.infoRow}>
            <Ionicons name="mail-outline" size={20} color={colors.primary} />
            <View style={styles.infoText}>
              <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Email Address</Text>
              <Text style={[styles.infoValue, { color: colors.textPrimary }]}>{emailAddress}</Text>
            </View>
          </View>
          <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />
          <View style={styles.infoRow}>
            <Ionicons name="call-outline" size={20} color={colors.primary} />
            <View style={styles.infoText}>
              <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Primary Contact</Text>
              <Text style={[styles.infoValue, { color: colors.textPrimary }]}>{contactNumber}</Text>
            </View>
          </View>
          <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />
          <View style={styles.infoRow}>
            <Ionicons name="location-outline" size={20} color={colors.primary} />
            <View style={styles.infoText}>
              <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Address</Text>
              <Text style={[styles.infoValue, { color: colors.textPrimary }]}>{fullAddress}</Text>
            </View>
          </View>
          <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />
          <View style={styles.splitInfoRow}>
            <View style={styles.halfInfoCol}>
              <Ionicons name="person-outline" size={20} color={colors.primary} />
              <View style={styles.infoText}>
                <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Gender</Text>
                <Text style={[styles.infoValue, { color: colors.textPrimary }]}>{genderDisplay}</Text>
              </View>
            </View>
            <View style={[styles.columnDivider, { backgroundColor: colors.border }]} />
            <View style={styles.halfInfoCol}>
              <Ionicons name="water-outline" size={20} color="#EF4444" />
              <View style={styles.infoText}>
                <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Blood Group</Text>
                <Text style={[styles.infoValue, { color: colors.textPrimary }]}>
                  {bloodGroupDisplay}
                </Text>
              </View>
            </View>
          </View>
        </View>

        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Academic & Background Info</Text>

        <View style={[styles.infoGroup, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
          <View style={styles.splitInfoRow}>
            <View style={styles.halfInfoCol}>
              <Ionicons name="school-outline" size={20} color={colors.primary} />
              <View style={styles.infoText}>
                <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Admission Date</Text>
                <Text style={[styles.infoValue, { color: colors.textPrimary }]}>
                  {admissionDateDisplay}
                </Text>
              </View>
            </View>
            <View style={[styles.columnDivider, { backgroundColor: colors.border }]} />
            <View style={styles.halfInfoCol}>
              <Ionicons name="shield-outline" size={20} color={colors.primary} />
              <View style={styles.infoText}>
                <Text style={[styles.infoLabel, { color: colors.textMuted }]}>House</Text>
                <Text style={[styles.infoValue, { color: colors.textPrimary }]}>{houseDisplay}</Text>
              </View>
            </View>
          </View>
          <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />
          <View style={styles.splitInfoRow}>
            <View style={styles.halfInfoCol}>
              <Ionicons name="book-outline" size={20} color={colors.primary} />
              <View style={styles.infoText}>
                <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Religion</Text>
                <Text style={[styles.infoValue, { color: colors.textPrimary }]}>{religionDisplay}</Text>
              </View>
            </View>
            <View style={[styles.columnDivider, { backgroundColor: colors.border }]} />
            <View style={styles.halfInfoCol}>
              <Ionicons name="pricetag-outline" size={20} color={colors.primary} />
              <View style={styles.infoText}>
                <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Category</Text>
                <Text style={[styles.infoValue, { color: colors.textPrimary }]}>{categoryDisplay}</Text>
              </View>
            </View>
          </View>
          <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />
          <View style={styles.infoRow}>
            <Ionicons name="chatbubble-ellipses-outline" size={20} color={colors.primary} />
            <View style={styles.infoText}>
              <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Mother Tongue</Text>
              <Text style={[styles.infoValue, { color: colors.textPrimary }]}>
                {motherTongueDisplay}
              </Text>
            </View>
          </View>
          <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />
          <View style={styles.infoRow}>
            <Ionicons name="language-outline" size={20} color={colors.primary} />
            <View style={styles.infoText}>
              <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Languages Known</Text>
              <Text style={[styles.infoValue, { color: colors.textPrimary }]}>
                {languagesKnownDisplay}
              </Text>
            </View>
          </View>
        </View>

        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Account Settings</Text>

        <View style={[styles.infoGroup, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
          <TouchableOpacity
            style={styles.settingRow}
            onPress={() => setEditModalVisible(true)}
            activeOpacity={0.7}
          >
            <View style={styles.settingLeft}>
              <Ionicons name="person-circle-outline" size={20} color={colors.primary} />
              <Text style={[styles.settingLabel, { color: colors.textPrimary }]}>Edit Profile</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </TouchableOpacity>
          <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />
          <View style={styles.settingRow}>
            <View style={styles.settingLeft}>
              <Ionicons name={isDark ? "moon" : "sunny"} size={20} color={colors.primary} />
              <Text style={[styles.settingLabel, { color: colors.textPrimary }]}>Dark Mode</Text>
            </View>
            <Switch
              value={isDark}
              onValueChange={toggleTheme}
              trackColor={{ false: colors.border, true: colors.primary }}
              thumbColor="#FFFFFF"
            />
          </View>
          <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />
          <TouchableOpacity
            style={styles.settingRow}
            onPress={() => router.push("/change-password")}
            activeOpacity={0.7}
          >
            <View style={styles.settingLeft}>
              <Ionicons name="key-outline" size={20} color={colors.primary} />
              <Text style={[styles.settingLabel, { color: colors.textPrimary }]}>Change Password</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={[styles.logoutButton, { borderColor: "#EF4444" }]}
          onPress={handleLogout}
          activeOpacity={0.8}
        >
          <Ionicons name="log-out-outline" size={20} color="#EF4444" />
          <Text style={styles.logoutText}>Sign Out</Text>
        </TouchableOpacity>
      </ScrollView>

      <EditProfileModal
        visible={editModalVisible}
        sourceStudent={apiStudent || user}
        studentName={studentName}
        rawPicture={rawPicture}
        emailAddress={emailAddress}
        contactNumber={contactNumber}
        onClose={() => setEditModalVisible(false)}
        onSaved={handleProfileSaved}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  headerTitle: { fontSize: 22, fontWeight: "700" },
  scrollContent: { padding: 16, paddingBottom: 40 },
  inlineErrorOverride: { marginHorizontal: 0, marginTop: 0, marginBottom: 14 },
  profileCard: {
    position: "relative",
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    alignItems: "center",
    marginBottom: 20,
    elevation: 2,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
  },
  profileCardEditBtn: {
    position: "absolute",
    top: 14,
    right: 14,
    zIndex: 2,
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarTouchWrapper: { position: "relative", marginBottom: 12 },
  avatar: { width: 84, height: 84, borderRadius: 42 },
  cameraBadge: {
    position: "absolute",
    bottom: 0,
    right: 0,
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  name: { fontSize: 18, fontWeight: "700", marginBottom: 4 },
  schoolNameRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    marginBottom: 8,
    paddingHorizontal: 12,
  },
  schoolNameText: {
    fontSize: 13,
    fontWeight: "600",
    textAlign: "center",
    flexShrink: 1,
  },
  idBadge: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
    fontSize: 12,
    fontWeight: "700",
    marginBottom: 16,
  },
  gridContainer: {
    flexDirection: "row",
    width: "100%",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 10,
  },
  gridItem: { flex: 1, alignItems: "center" },
  gridLabel: { fontSize: 11, fontWeight: "500", marginBottom: 2 },
  gridValue: { fontSize: 13, fontWeight: "700" },
  columnDivider: { width: 1, height: 28 },
  sectionTitle: { fontSize: 16, fontWeight: "700", marginBottom: 10, marginTop: 8 },
  infoGroup: { borderRadius: 16, borderWidth: 1, overflow: "hidden", marginBottom: 20 },
  infoRow: { flexDirection: "row", alignItems: "center", padding: 14, gap: 12 },
  infoText: { flex: 1 },
  infoLabel: { fontSize: 11, fontWeight: "500", marginBottom: 1 },
  infoValue: { fontSize: 14, fontWeight: "600" },
  rowDivider: { height: 1, marginLeft: 46 },
  splitInfoRow: { flexDirection: "row", alignItems: "center" },
  halfInfoCol: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    gap: 10,
  },
  settingRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 14,
  },
  settingLeft: { flexDirection: "row", alignItems: "center", gap: 12 },
  settingLabel: { fontSize: 14, fontWeight: "600" },
  logoutButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderRadius: 14,
    paddingVertical: 14,
    gap: 8,
    marginTop: 4,
    marginBottom: 20,
  },
  logoutText: { color: "#EF4444", fontSize: 15, fontWeight: "700" },
});
