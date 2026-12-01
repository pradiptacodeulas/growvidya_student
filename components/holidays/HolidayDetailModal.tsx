import React, { useEffect, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../context/ThemeContext";
import { getHolidayStatusMeta, NormalizedHoliday } from "./HolidayCard";
import { AppBottomSheet } from "../common/AppBottomSheet";

interface HolidayDetailModalProps {
  holiday: NormalizedHoliday | null;
  onClose: () => void;
}

export function HolidayDetailModal({ holiday, onClose }: HolidayDetailModalProps) {
  const { colors, isDark } = useTheme();
  const [lastHoliday, setLastHoliday] = useState<NormalizedHoliday | null>(holiday);

  useEffect(() => {
    if (holiday) {
      setLastHoliday(holiday);
    }
  }, [holiday]);

  const activeHoliday = holiday ?? lastHoliday;

  const statusMeta = activeHoliday
    ? getHolidayStatusMeta(activeHoliday.timelineStatus, isDark)
    : null;

  return (
    <AppBottomSheet
      visible={Boolean(holiday)}
      onClose={onClose}
      header={
        activeHoliday && statusMeta ? (
          <View style={styles.modalHeader}>
            <View style={styles.modalHeaderLeft}>
              <Text style={[styles.modalTitle, { color: colors.textPrimary }]} numberOfLines={2}>
                {activeHoliday.title || "Untitled Holiday"}
              </Text>
              <View style={[styles.metaBadgeRow, { marginTop: 8 }]}>
                <View style={[styles.statusBadge, { backgroundColor: statusMeta.bg }]}>
                  <Ionicons name={statusMeta.icon} size={12} color={statusMeta.color} />
                  <Text style={[styles.statusBadgeText, { color: statusMeta.color }]}>
                    {statusMeta.label}
                  </Text>
                </View>

                {activeHoliday.durationDays > 0 && (
                  <View
                    style={[
                      styles.durationPill,
                      { backgroundColor: colors.surfaceSubtle },
                    ]}
                  >
                    <Text style={[styles.durationPillText, { color: colors.textPrimary }]}>
                      {activeHoliday.durationDays}{" "}
                      {activeHoliday.durationDays === 1 ? "Day" : "Days"}
                    </Text>
                  </View>
                )}

                {activeHoliday.branch_name ? (
                  <View style={[styles.branchPill, { backgroundColor: colors.primaryLight }]}>
                    <Ionicons name="business-outline" size={11} color={colors.primary} />
                    <Text style={[styles.branchPillText, { color: colors.primary }]}>
                      {activeHoliday.branch_name}
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>

            <TouchableOpacity onPress={onClose} hitSlop={8}>
              <Ionicons name="close-circle-outline" size={26} color={colors.textMuted} />
            </TouchableOpacity>
          </View>
        ) : null
      }
    >
      {activeHoliday ? (
        <>
          {/* From Date / To Date Boxes */}
          <View style={styles.modalDateRow}>
            <View
              style={[
                styles.modalDateBox,
                { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.modalDateLabel, { color: colors.textMuted }]}>From Date</Text>
              <View style={styles.modalDateValRow}>
                <Ionicons name="calendar-outline" size={14} color={colors.primary} />
                <Text style={[styles.modalDateValue, { color: colors.textPrimary }]}>
                  {activeHoliday.fromDisplay}
                </Text>
              </View>
            </View>

            <View
              style={[
                styles.modalDateBox,
                { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.modalDateLabel, { color: colors.textMuted }]}>To Date</Text>
              <View style={styles.modalDateValRow}>
                <Ionicons name="calendar-outline" size={14} color={colors.textSecondary} />
                <Text style={[styles.modalDateValue, { color: colors.textPrimary }]}>
                  {activeHoliday.toDisplay}
                </Text>
              </View>
            </View>
          </View>

          {/* Details Section */}
          {activeHoliday.cleanDetails ? (
            <>
              <Text style={[styles.modalSectionLabel, { color: colors.textSecondary }]}>
                Details
              </Text>
              <View
                style={[
                  styles.modalDetailsBox,
                  { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                ]}
              >
                <Text style={[styles.modalDetailsText, { color: colors.textPrimary }]}>
                  {activeHoliday.cleanDetails}
                </Text>
              </View>
            </>
          ) : null}

          <TouchableOpacity
            style={[styles.closeModalBtn, { backgroundColor: colors.primary }]}
            onPress={onClose}
            activeOpacity={0.85}
          >
            <Text style={styles.closeModalBtnText}>Close</Text>
          </TouchableOpacity>
        </>
      ) : null}
    </AppBottomSheet>
  );
}

const styles = StyleSheet.create({
  modalHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
  },
  modalHeaderLeft: {
    flex: 1,
    paddingRight: 12,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: "800",
  },
  metaBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
  },
  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    gap: 4,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: "700",
  },
  durationPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  durationPillText: {
    fontSize: 11.5,
    fontWeight: "700",
  },
  branchPill: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    gap: 4,
  },
  branchPillText: {
    fontSize: 11,
    fontWeight: "700",
  },
  modalDateRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 14,
  },
  modalDateBox: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    padding: 11,
  },
  modalDateLabel: {
    fontSize: 11,
    fontWeight: "600",
    marginBottom: 4,
  },
  modalDateValRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  modalDateValue: {
    fontSize: 13,
    fontWeight: "700",
  },
  modalSectionLabel: {
    fontSize: 12,
    fontWeight: "700",
    marginBottom: 6,
  },
  modalDetailsBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
    marginBottom: 16,
  },
  modalDetailsText: {
    fontSize: 13.5,
    lineHeight: 20,
  },
  closeModalBtn: {
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  closeModalBtnText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
  },
});

export default HolidayDetailModal;
