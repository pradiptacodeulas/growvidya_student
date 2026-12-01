import React, { useCallback, useMemo } from "react";
import { useFetchResource } from "../hooks/useFetchResource";
import { dashboardService } from "../services/dashboardService";
import {
  AllocationDetailScreen,
  AllocationInfoRow,
  formatCurrencyAmount,
  isPlainRecord,
} from "../components/common/AllocationDetailScreen";

export default function HostelScreen() {
  const fetchHostel = useCallback(async (signal: AbortSignal) => {
    const data = await dashboardService.getHostel(signal);
    return isPlainRecord(data) ? data : null;
  }, []);

  const { data: hostel, loading, refreshing, error, refresh, retry } =
    useFetchResource<Record<string, any> | null>(fetchHostel, {
      initialData: null,
      fallbackError: "Failed to load hostel details.",
    });

  const rows = useMemo<AllocationInfoRow[]>(() => {
    if (!hostel) return [];
    const list: AllocationInfoRow[] = [];

    const addRow = (label: string, val: unknown, phone?: string | null) => {
      if (val !== undefined && val !== null && String(val).trim() !== "") {
        list.push({ label, value: String(val).trim(), phone });
      }
    };

    addRow("Hostel Name", hostel.hostel_name);
    addRow("Hostel Type", hostel.hostel_type);
    addRow("Room Number", hostel.room_number || hostel.room_no);
    addRow("Room Type", hostel.room_type);

    const formattedFee =
      formatCurrencyAmount(hostel.hostel_fee) ??
      formatCurrencyAmount(hostel.cost_per_bed) ??
      formatCurrencyAmount(hostel.monthly_fee);
    if (formattedFee) {
      addRow("Hostel Fee", formattedFee);
    }

    addRow("Warden Name", hostel.warden_name);
    const wardenPhone = String(hostel.warden_contact || hostel.warden_phone || "").trim();
    if (wardenPhone) {
      addRow("Warden Contact", wardenPhone, wardenPhone);
    }

    addRow("Address", hostel.hostel_address || hostel.address);
    return list;
  }, [hostel]);

  const isBoarder = Boolean(hostel && rows.length > 0);

  return (
    <AllocationDetailScreen
      title="Hostel"
      loading={loading}
      refreshing={refreshing}
      error={error}
      hasData={Boolean(hostel)}
      isAllocated={isBoarder}
      rows={rows}
      onRefresh={refresh}
      onRetry={retry}
      loadingMessage="Loading hostel details..."
      errorTitle="Failed to Load Hostel"
      allocatedStatus={{ label: "Hostel Boarder", icon: "bed-outline" }}
      unallocatedStatus={{ label: "Day Scholar", icon: "home-outline", tone: "primary" }}
      emptyState={{
        icon: "bed-outline",
        title: "No Hostel Allocated",
        subtitle: "No hostel room is currently allocated to your profile.",
      }}
    />
  );
}
