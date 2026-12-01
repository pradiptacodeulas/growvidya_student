import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system/legacy";
import Toast from "react-native-toast-message";
import { BottomSheetTextInput } from "@gorhom/bottom-sheet";
import { useTheme } from "../../context/ThemeContext";
import { dashboardService, UpdateProfilePayload } from "../../services/dashboardService";
import { StudentUserData } from "../../services/authService";
import { Avatar } from "../Avatar";
import { AppBottomSheet } from "../common/AppBottomSheet";
import { formatDisplayDate } from "../../utils/dateUtils";
import { formatGenderLabel } from "../../utils/studentFormat";

const MAX_PHOTO_BYTES = 2 * 1024 * 1024; // 2 MB
const ALLOWED_PHOTO_MIMES = new Set(["image/jpeg", "image/jpg", "image/png"]);

const resolvePhotoMime = (mimeType?: string | null, uri?: string | null): string | null => {
  const normalized = (mimeType || "").trim().toLowerCase();
  if (normalized) {
    if (!ALLOWED_PHOTO_MIMES.has(normalized)) return null;
    return normalized === "image/jpg" ? "image/jpeg" : normalized;
  }
  const cleanUri = (uri || "").split("?")[0].split("#")[0].toLowerCase();
  if (cleanUri.endsWith(".jpg") || cleanUri.endsWith(".jpeg")) return "image/jpeg";
  if (cleanUri.endsWith(".png")) return "image/png";
  return null;
};

export interface EditProfileModalProps {
  visible: boolean;
  sourceStudent: StudentUserData | null;
  studentName: string;
  rawPicture: string;
  emailAddress: string;
  contactNumber: string;
  onClose: () => void;
  onSaved: (mergedUpdate: Partial<StudentUserData>) => Promise<void> | void;
}

export function EditProfileModal({
  visible,
  sourceStudent,
  studentName,
  rawPicture,
  emailAddress,
  contactNumber,
  onClose,
  onSaved,
}: EditProfileModalProps) {
  const { colors, isDark } = useTheme();

  const [editFirstName, setEditFirstName] = useState("");
  const [editLastName, setEditLastName] = useState("");
  const [editPictureDataUri, setEditPictureDataUri] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  const lastNameInputRef = useRef<React.ComponentRef<typeof BottomSheetTextInput>>(null);
  const wasVisibleRef = useRef(false);

  const genderDisplay = formatGenderLabel(sourceStudent?.gender, sourceStudent?.gender_name);
  const dobDisplay = formatDisplayDate(sourceStudent?.date_of_birth, "—");

  useEffect(() => {
    const justOpened = visible && !wasVisibleRef.current;
    wasVisibleRef.current = visible;
    if (!justOpened) return;
    setEditFirstName((sourceStudent?.first_name || "").trim());
    setEditLastName((sourceStudent?.last_name || "").trim());
    setEditPictureDataUri(null);
  }, [visible, sourceStudent]);

  const handlePickPhoto = async () => {
    if (savingProfile) return;
    try {
      if (Platform.OS === "ios") {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) {
          Toast.show({
            type: "error",
            text1: "Permission Required",
            text2: "Please allow photo library access to update your profile picture.",
          });
          return;
        }
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.7,
        base64: false,
      });

      if (result.canceled || !result.assets || result.assets.length === 0) {
        return;
      }

      const asset = result.assets[0];
      if (!asset.uri) {
        Toast.show({
          type: "error",
          text1: "Photo Error",
          text2: "Unable to read the selected image. Please try another photo.",
        });
        return;
      }

      const mime = resolvePhotoMime(asset.mimeType, asset.uri);
      if (!mime) {
        Toast.show({
          type: "error",
          text1: "Unsupported Format",
          text2: "Please choose a JPG or PNG profile photo.",
        });
        return;
      }

      let fileSize = typeof asset.fileSize === "number" ? asset.fileSize : 0;
      if (!fileSize) {
        try {
          const info = await FileSystem.getInfoAsync(asset.uri);
          if (info.exists && "size" in info && typeof info.size === "number") {
            fileSize = info.size;
          }
        } catch {
          // fall back to decoded length check below
        }
      }

      if (fileSize > MAX_PHOTO_BYTES) {
        Toast.show({
          type: "error",
          text1: "Image Too Large",
          text2: "Please choose a profile photo smaller than 2 MB.",
        });
        return;
      }

      const base64 = await FileSystem.readAsStringAsync(asset.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });

      if (!base64) {
        Toast.show({
          type: "error",
          text1: "Photo Error",
          text2: "Unable to read the selected image. Please try another photo.",
        });
        return;
      }

      const decodedBytes = Math.ceil((base64.length * 3) / 4);
      if (decodedBytes > MAX_PHOTO_BYTES) {
        Toast.show({
          type: "error",
          text1: "Image Too Large",
          text2: "Please choose a profile photo smaller than 2 MB.",
        });
        return;
      }

      setEditPictureDataUri(`data:${mime};base64,${base64}`);
    } catch (err: any) {
      Toast.show({
        type: "error",
        text1: "Photo Picker Failed",
        text2: err?.message || "Could not pick image.",
      });
    }
  };

  const handleSaveProfile = async () => {
    if (savingProfile) return;
    const cleanFirst = editFirstName.trim();
    const cleanLast = editLastName.trim();

    if (!cleanFirst) {
      Toast.show({
        type: "error",
        text1: "Validation Error",
        text2: "First name is required.",
      });
      return;
    }
    if (!cleanLast) {
      Toast.show({
        type: "error",
        text1: "Validation Error",
        text2: "Last name is required.",
      });
      return;
    }

    const payload: UpdateProfilePayload = {
      first_name: cleanFirst,
      last_name: cleanLast,
    };
    if (editPictureDataUri) payload.picture = editPictureDataUri;

    setSavingProfile(true);
    try {
      const updated = await dashboardService.updateProfile(payload);
      const mergedUpdate: Partial<StudentUserData> = {
        ...updated,
        first_name: updated.first_name || cleanFirst,
        last_name: updated.last_name || cleanLast,
        full_name: updated.full_name || `${cleanFirst} ${cleanLast}`.trim(),
      };
      await onSaved(mergedUpdate);
      Toast.show({
        type: "success",
        text1: "Profile Updated",
        text2: "Your profile details have been saved successfully.",
      });
      onClose();
    } catch (err: any) {
      Toast.show({
        type: "error",
        text1: "Update Failed",
        text2: err?.message || "Failed to update profile. Please try again.",
      });
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <AppBottomSheet
      visible={visible}
      onClose={onClose}
      enableDismiss={!savingProfile}
      maxHeightRatio={0.88}
      keyboardBehavior="interactive"
      header={
        <View style={styles.modalHeader}>
          <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>Edit Profile</Text>
          <TouchableOpacity
            onPress={() => {
              if (!savingProfile) onClose();
            }}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons name="close-circle-outline" size={26} color={colors.textMuted} />
          </TouchableOpacity>
        </View>
      }
      footer={
        <View style={styles.modalFooter}>
          <TouchableOpacity
            style={[
              styles.modalCancelBtn,
              { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
            ]}
            onPress={onClose}
            disabled={savingProfile}
            activeOpacity={0.75}
          >
            <Text style={[styles.modalCancelText, { color: colors.textPrimary }]}>Cancel</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.modalSaveBtn,
              { backgroundColor: colors.primary, opacity: savingProfile ? 0.7 : 1 },
            ]}
            onPress={handleSaveProfile}
            disabled={savingProfile}
            activeOpacity={0.8}
          >
            {savingProfile ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="checkmark-circle-outline" size={18} color="#FFFFFF" />
                <Text style={styles.modalSaveText}>Save Changes</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      }
    >
      <View style={styles.photoPickerSection}>
        <TouchableOpacity
          onPress={handlePickPhoto}
          disabled={savingProfile}
          activeOpacity={0.8}
          style={[styles.modalAvatarWrapper, savingProfile && styles.disabledControl]}
        >
          {editPictureDataUri ? (
            <Image source={{ uri: editPictureDataUri }} style={styles.modalAvatarImage} />
          ) : (
            <Avatar
              name={`${editFirstName} ${editLastName}`.trim() || studentName}
              picture={rawPicture}
              gender={sourceStudent?.gender}
              size={88}
            />
          )}
          <View
            style={[
              styles.modalCameraBadge,
              { backgroundColor: colors.primary, borderColor: colors.surface },
            ]}
          >
            <Ionicons name="camera" size={14} color="#FFFFFF" />
          </View>
        </TouchableOpacity>
        <View style={styles.photoActionRow}>
          <TouchableOpacity
            onPress={handlePickPhoto}
            disabled={savingProfile}
            style={[
              styles.photoActionBtn,
              { backgroundColor: colors.primaryLight },
              savingProfile && styles.disabledControl,
            ]}
            activeOpacity={0.75}
          >
            <Ionicons name="image-outline" size={15} color={colors.primary} />
            <Text style={[styles.photoActionText, { color: colors.primary }]}>
              {editPictureDataUri ? "Change Photo" : "Upload Photo"}
            </Text>
          </TouchableOpacity>
          {editPictureDataUri && (
            <TouchableOpacity
              onPress={() => setEditPictureDataUri(null)}
              disabled={savingProfile}
              style={[
                styles.photoActionBtn,
                { backgroundColor: isDark ? "rgba(239, 68, 68, 0.16)" : "#FEE2E2" },
                savingProfile && styles.disabledControl,
              ]}
              activeOpacity={0.75}
            >
              <Ionicons name="trash-outline" size={15} color="#EF4444" />
              <Text style={[styles.photoActionText, { color: "#EF4444" }]}>Reset</Text>
            </TouchableOpacity>
          )}
        </View>
        <Text style={[styles.photoHint, { color: colors.textMuted }]}>
          JPG or PNG, maximum 2 MB
        </Text>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={[styles.fieldLabel, { color: colors.textPrimary }]}>
          First Name <Text style={{ color: "#EF4444" }}>*</Text>
        </Text>
        <BottomSheetTextInput
          style={[
            styles.textInput,
            {
              backgroundColor: colors.inputBg,
              borderColor: colors.inputBorder,
              color: colors.textPrimary,
            },
          ]}
          value={editFirstName}
          onChangeText={setEditFirstName}
          editable={!savingProfile}
          placeholder="Enter first name"
          placeholderTextColor={colors.textMuted}
          autoCapitalize="words"
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => lastNameInputRef.current?.focus()}
        />
      </View>

      <View style={styles.fieldGroup}>
        <Text style={[styles.fieldLabel, { color: colors.textPrimary }]}>
          Last Name <Text style={{ color: "#EF4444" }}>*</Text>
        </Text>
        <BottomSheetTextInput
          ref={lastNameInputRef}
          style={[
            styles.textInput,
            {
              backgroundColor: colors.inputBg,
              borderColor: colors.inputBorder,
              color: colors.textPrimary,
            },
          ]}
          value={editLastName}
          onChangeText={setEditLastName}
          editable={!savingProfile}
          placeholder="Enter last name"
          placeholderTextColor={colors.textMuted}
          autoCapitalize="words"
          returnKeyType="done"
        />
      </View>

      <View style={styles.fieldGroup}>
        <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Gender</Text>
        <View
          style={[
            styles.readOnlyBox,
            { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
          ]}
        >
          <Ionicons name="male-female-outline" size={16} color={colors.textMuted} />
          <Text style={[styles.readOnlyValue, { color: colors.textSecondary }]} numberOfLines={1}>
            {genderDisplay}
          </Text>
          <Ionicons name="lock-closed-outline" size={16} color={colors.textMuted} />
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Date of Birth</Text>
        <View
          style={[
            styles.readOnlyBox,
            { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
          ]}
        >
          <Ionicons name="calendar-outline" size={16} color={colors.textMuted} />
          <Text style={[styles.readOnlyValue, { color: colors.textSecondary }]} numberOfLines={1}>
            {dobDisplay}
          </Text>
          <Ionicons name="lock-closed-outline" size={16} color={colors.textMuted} />
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Email Address</Text>
        <View
          style={[
            styles.readOnlyBox,
            { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
          ]}
        >
          <Ionicons name="mail-outline" size={16} color={colors.textMuted} />
          <Text style={[styles.readOnlyValue, { color: colors.textSecondary }]} numberOfLines={1}>
            {emailAddress || "—"}
          </Text>
          <Ionicons name="lock-closed-outline" size={16} color={colors.textMuted} />
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
          Primary Contact Number
        </Text>
        <View
          style={[
            styles.readOnlyBox,
            { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
          ]}
        >
          <Ionicons name="call-outline" size={16} color={colors.textMuted} />
          <Text style={[styles.readOnlyValue, { color: colors.textSecondary }]} numberOfLines={1}>
            {contactNumber || "—"}
          </Text>
          <Ionicons name="lock-closed-outline" size={16} color={colors.textMuted} />
        </View>
      </View>
    </AppBottomSheet>
  );
}

const styles = StyleSheet.create({
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  modalTitle: { fontSize: 18, fontWeight: "700" },
  photoPickerSection: { alignItems: "center", marginBottom: 20 },
  modalAvatarWrapper: { position: "relative", marginBottom: 12 },
  modalAvatarImage: { width: 88, height: 88, borderRadius: 44 },
  modalCameraBadge: {
    position: "absolute",
    bottom: 0,
    right: 0,
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  photoActionRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  photoActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    gap: 5,
  },
  photoActionText: { fontSize: 12.5, fontWeight: "700" },
  photoHint: { fontSize: 11.5, marginTop: 6 },
  fieldGroup: { marginBottom: 14 },
  fieldLabel: { fontSize: 13, fontWeight: "600", marginBottom: 6 },
  textInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 46,
    fontSize: 14,
  },
  readOnlyBox: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 46,
    gap: 10,
  },
  readOnlyValue: { flex: 1, fontSize: 14, fontWeight: "500" },
  modalFooter: {
    flexDirection: "row",
    gap: 12,
  },
  modalCancelBtn: {
    flex: 1,
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  modalCancelText: { fontSize: 14, fontWeight: "700" },
  modalSaveBtn: {
    flex: 1.5,
    height: 46,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  modalSaveText: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
  disabledControl: { opacity: 0.55 },
});

export default EditProfileModal;
