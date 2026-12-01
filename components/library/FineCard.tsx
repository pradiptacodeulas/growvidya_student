import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../context/ThemeContext";
import { LibraryFineItem } from "../../services/dashboardService";

export const parseNumericAmount = (val?: number | string | null): number => {
  if (val === undefined || val === null) return 0;
  const cleaned = String(val).replace(/,/g, "").trim();
  if (!cleaned) return 0;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : 0;
};

export const formatLibraryCurrency = (val?: number | string | null): string => {
  const num = parseNumericAmount(val);
  return num.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};

const getFineTypeMeta = (fineType: string, isDark: boolean) => {
  switch (String(fineType || "").toUpperCase()) {
    case "DAMAGE":
      return {
        label: "Book Damaged",
        bg: isDark ? "rgba(239, 68, 68, 0.22)" : "#FEE2E2",
        color: isDark ? "#F87171" : "#DC2626",
      };
    case "LOST_BOOK":
      return {
        label: "Book Lost",
        bg: isDark ? "rgba(148, 163, 184, 0.24)" : "#1F2937",
        color: isDark ? "#F8FAFC" : "#FFFFFF",
      };
    case "OVERDUE":
      return {
        label: "Late Return Fine",
        bg: isDark ? "rgba(245, 158, 11, 0.2)" : "#FEF3C7",
        color: isDark ? "#FBBF24" : "#B45309",
      };
    default:
      return {
        label: fineType || "Library Fine",
        bg: isDark ? "#1C2230" : "#F1F5F9",
        color: isDark ? "#CBD5E1" : "#475569",
      };
  }
};

const getFineStatusMeta = (fine: LibraryFineItem, isDark: boolean) => {
  const invStatus = String(fine.invoice_status || "").toLowerCase();
  const fineStatus = String(fine.fine_status || "").toUpperCase();

  if (fineStatus === "PAID") {
    return {
      label: "Paid",
      bg: isDark ? "rgba(16, 185, 129, 0.2)" : "#ECFDF5",
      color: isDark ? "#34D399" : "#059669",
    };
  }
  if (fineStatus === "WAIVED") {
    return {
      label: "Waived",
      bg: isDark ? "rgba(14, 165, 233, 0.2)" : "#E0F2FE",
      color: isDark ? "#38BDF8" : "#0284C7",
    };
  }
  if (invStatus === "pending verification" || invStatus === "pending") {
    return {
      label: "Pending Verification",
      bg: isDark ? "rgba(245, 158, 11, 0.22)" : "#FEF3C7",
      color: isDark ? "#FBBF24" : "#B45309",
    };
  }
  if (fineStatus === "PARTIAL") {
    return {
      label: "Partially Paid",
      bg: isDark ? "rgba(245, 158, 11, 0.2)" : "#FEF3C7",
      color: isDark ? "#FBBF24" : "#B45309",
    };
  }
  return {
    label: "Unpaid",
    bg: isDark ? "rgba(239, 68, 68, 0.22)" : "#FEE2E2",
    color: isDark ? "#F87171" : "#DC2626",
  };
};

export interface FineCardProps {
  fine: LibraryFineItem;
}

export function FineCard({ fine }: FineCardProps) {
  const { colors, isDark } = useTheme();
  const typeMeta = getFineTypeMeta(fine.fine_type, isDark);
  const statusMeta = getFineStatusMeta(fine, isDark);
  const balance = parseNumericAmount(fine.balance_amount);
  const paid = parseNumericAmount(fine.paid_amount);
  const waived = parseNumericAmount(fine.waived_amount);
  const remarkText = fine.remarks || fine.circulation_remarks;
  const accessionText = String(fine.accession_no || "").trim();
  const fineNoText = String(fine.fine_no || "").trim();
  const metaParts = [
    accessionText ? `Accession: ${accessionText}` : "",
    fineNoText,
  ].filter(Boolean);

  return (
    <View
      style={[
        styles.itemCard,
        {
          backgroundColor: colors.cardBg,
          borderColor:
            balance > 0
              ? isDark
                ? "rgba(239, 68, 68, 0.35)"
                : "#FECACA"
              : colors.border,
        },
      ]}
    >
      <View style={styles.itemHeaderRow}>
        <View style={[styles.pillBadge, { backgroundColor: typeMeta.bg }]}>
          <Text style={[styles.pillBadgeText, { color: typeMeta.color }]}>{typeMeta.label}</Text>
        </View>
        <View style={[styles.pillBadge, { backgroundColor: statusMeta.bg }]}>
          <Text style={[styles.pillBadgeText, { color: statusMeta.color }]}>
            {statusMeta.label}
          </Text>
        </View>
      </View>

      <Text style={[styles.bookTitle, { color: colors.textPrimary }]}>
        {fine.book_title || "Library Book"}
      </Text>

      {metaParts.length > 0 && (
        <Text style={[styles.metaLine, { color: colors.textSecondary }]}>
          {metaParts.join("  •  ")}
        </Text>
      )}

      {!!remarkText && (
        <View
          style={[
            styles.remarkBox,
            {
              backgroundColor: colors.surfaceSubtle,
              borderColor: colors.border,
            },
          ]}
        >
          <Ionicons
            name="chatbox-ellipses-outline"
            size={14}
            color={colors.textSecondary}
            style={{ marginTop: 1 }}
          />
          <Text style={[styles.remarkText, { color: colors.textPrimary }]}>{remarkText}</Text>
        </View>
      )}

      {!!fine.waiver_reason && (
        <Text style={[styles.waiverText, { color: isDark ? "#38BDF8" : "#0284C7" }]}>
          Waiver Note: {fine.waiver_reason}
        </Text>
      )}

      <View style={[styles.amountGrid, { borderTopColor: colors.border }]}>
        <View style={styles.amountCol}>
          <Text style={[styles.amountLabel, { color: colors.textMuted }]}>Assessed</Text>
          <Text style={[styles.amountValue, { color: colors.textPrimary }]}>
            ₹{formatLibraryCurrency(fine.assessed_amount)}
          </Text>
        </View>
        <View style={styles.amountCol}>
          <Text style={[styles.amountLabel, { color: colors.textMuted }]}>Paid / Waived</Text>
          <Text style={[styles.amountValue, { color: "#10B981" }]}>
            ₹{formatLibraryCurrency(paid + waived)}
          </Text>
        </View>
        <View style={[styles.amountCol, { alignItems: "flex-end" }]}>
          <Text style={[styles.amountLabel, { color: colors.textMuted }]}>Balance Due</Text>
          <Text
            style={[
              styles.amountValue,
              {
                color: balance > 0 ? (isDark ? "#F87171" : "#DC2626") : "#10B981",
                fontWeight: "800",
              },
            ]}
          >
            ₹{formatLibraryCurrency(balance)}
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  itemCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
  },
  itemHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 8,
  },
  pillBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 20,
  },
  pillBadgeText: {
    fontSize: 11,
    fontWeight: "700",
  },
  bookTitle: {
    fontSize: 15.5,
    fontWeight: "700",
    lineHeight: 21,
  },
  metaLine: {
    fontSize: 12.5,
    fontWeight: "600",
    marginTop: 3,
  },
  remarkBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 7,
    marginTop: 10,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  remarkText: {
    fontSize: 12.5,
    lineHeight: 18,
    flex: 1,
  },
  waiverText: {
    fontSize: 12,
    fontWeight: "600",
    marginTop: 8,
  },
  amountGrid: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  amountCol: {
    flex: 1,
  },
  amountLabel: {
    fontSize: 10.5,
    fontWeight: "600",
    marginBottom: 2,
  },
  amountValue: {
    fontSize: 13.5,
    fontWeight: "700",
  },
});

export default FineCard;
