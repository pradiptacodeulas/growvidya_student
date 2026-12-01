import React, { useCallback, useMemo } from "react";
import { useFetchResource } from "../hooks/useFetchResource";
import { dashboardService } from "../services/dashboardService";
import {
  AllocationDetailScreen,
  AllocationInfoRow,
  formatCurrencyAmount,
  isPlainRecord,
} from "../components/common/AllocationDetailScreen";
import { formatTime12h } from "../utils/dateUtils";

export default function TransportScreen() {
  const fetchTransport = useCallback(async (signal: AbortSignal) => {
    const data = await dashboardService.getTransport(signal);
    return isPlainRecord(data) ? data : null;
  }, []);

  const { data: transport, loading, refreshing, error, refresh, retry } =
    useFetchResource<Record<string, any> | null>(fetchTransport, {
      initialData: null,
      fallbackError: "Failed to load transport details.",
    });

  const rows = useMemo<AllocationInfoRow[]>(() => {
    if (!transport) return [];
    const list: AllocationInfoRow[] = [];

    const addRow = (label: string, val: unknown, phone?: string | null) => {
      if (val !== undefined && val !== null && String(val).trim() !== "") {
        list.push({ label, value: String(val).trim(), phone });
      }
    };

    addRow(
      "Route Name",
      transport.route_name || transport.transport_route || transport.route
    );
    addRow("Bus Name", transport.bus_name || transport.vehicle_name);
    addRow(
      "Vehicle Number",
      transport.number_plate || transport.vehicle_number || transport.vehicle_no
    );
    addRow("Pickup Point", transport.pickup_point || transport.pickup_location);
    addRow("Drop Point", transport.drop_point);

    const pickupTime = formatTime12h(transport.pickup_time, true);
    if (pickupTime) addRow("Pickup Time", pickupTime);

    const dropTime = formatTime12h(transport.drop_time, true);
    if (dropTime) addRow("Drop Time", dropTime);

    const seatStr = String(transport.seat ?? "").trim();
    if (seatStr) {
      addRow("Bus Capacity", /seat/i.test(seatStr) ? seatStr : `${seatStr} Seats`);
    }

    addRow("Vehicle Color", transport.color);

    const formattedFare =
      formatCurrencyAmount(transport.fare) ?? formatCurrencyAmount(transport.monthly_fee);
    if (formattedFare) {
      addRow("Fare", formattedFare);
    }

    addRow("Driver Name", transport.driver_name);
    const driverPhone = String(transport.driver_phone || transport.driver_contact || "").trim();
    if (driverPhone) {
      addRow("Driver Contact", driverPhone, driverPhone);
    }

    return list;
  }, [transport]);

  const isEnrolled = Boolean(transport && rows.length > 0);

  return (
    <AllocationDetailScreen
      title="Transport"
      loading={loading}
      refreshing={refreshing}
      error={error}
      hasData={Boolean(transport)}
      isAllocated={isEnrolled}
      rows={rows}
      onRefresh={refresh}
      onRetry={retry}
      loadingMessage="Loading transport details..."
      errorTitle="Failed to Load Transport"
      allocatedStatus={{ label: "Transport Enrolled", icon: "bus-outline" }}
      unallocatedStatus={{ label: "Self Commute", icon: "walk-outline", tone: "amber" }}
      emptyState={{
        icon: "bus-outline",
        title: "No Transport Assigned",
        subtitle: "No school transport facility is currently assigned to your profile.",
      }}
    />
  );
}
