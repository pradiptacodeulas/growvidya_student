import React, { useEffect, useRef, useState } from "react";
import { Animated, AppState, AppStateStatus, StyleSheet, Text } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../context/ThemeContext";
import { formatCountdown } from "../../utils/assignmentHelpers";

export type TimerUrgency = "normal" | "low" | "critical" | "expired";

interface AttemptTimerProps {
  initialSeconds: number | null | undefined;
  active: boolean;
  paused?: boolean;
  onExpire: () => void;
  onUrgencyChange?: (urgency: TimerUrgency) => void;
}

const getUrgency = (seconds: number): TimerUrgency => {
  if (seconds <= 0) return "expired";
  if (seconds <= 60) return "critical";
  if (seconds <= 300) return "low";
  return "normal";
};

function AttemptTimerComponent({
  initialSeconds,
  active,
  paused = false,
  onExpire,
  onUrgencyChange,
}: AttemptTimerProps) {
  const { isDark } = useTheme();
  const hasValidInitial =
    initialSeconds != null &&
    typeof initialSeconds === "number" &&
    Number.isFinite(initialSeconds);

  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(() =>
    hasValidInitial ? Math.max(0, Math.floor(initialSeconds)) : null
  );

  const deadlineMsRef = useRef<number | null>(
    hasValidInitial ? Date.now() + Math.max(0, Math.floor(initialSeconds)) * 1000 : null
  );
  const expiredFiredRef = useRef(false);
  const lastUrgencyRef = useRef<TimerUrgency | null>(null);
  const onExpireRef = useRef(onExpire);
  const onUrgencyChangeRef = useRef(onUrgencyChange);
  const pulseAnim = useRef(new Animated.Value(1)).current;

  onExpireRef.current = onExpire;
  onUrgencyChangeRef.current = onUrgencyChange;

  // Reset wall-clock deadline whenever initialSeconds changes
  useEffect(() => {
    if (
      initialSeconds == null ||
      typeof initialSeconds !== "number" ||
      !Number.isFinite(initialSeconds)
    ) {
      deadlineMsRef.current = null;
      expiredFiredRef.current = false;
      lastUrgencyRef.current = null;
      setRemainingSeconds(null);
      return;
    }

    const safeInitial = Math.max(0, Math.floor(initialSeconds));
    deadlineMsRef.current = Date.now() + safeInitial * 1000;
    expiredFiredRef.current = false;
    setRemainingSeconds(safeInitial);
  }, [initialSeconds]);

  // Report urgency transitions (at most 3 transitions per attempt, never 1 Hz)
  useEffect(() => {
    if (remainingSeconds == null || !Number.isFinite(remainingSeconds)) return;
    const nextUrgency = getUrgency(remainingSeconds);
    if (lastUrgencyRef.current !== nextUrgency) {
      lastUrgencyRef.current = nextUrgency;
      onUrgencyChangeRef.current?.(nextUrgency);
    }
  }, [remainingSeconds]);

  // 1 Hz tick + AppState foreground resync anchored to wall-clock deadline
  useEffect(() => {
    if (!active || deadlineMsRef.current == null) return;

    const syncFromWallClock = (): number => {
      if (deadlineMsRef.current == null) return 0;
      const next = Math.max(
        0,
        Math.ceil((deadlineMsRef.current - Date.now()) / 1000)
      );
      setRemainingSeconds(next);

      if (next <= 0 && !expiredFiredRef.current) {
        expiredFiredRef.current = true;
        onExpireRef.current();
      }
      return next;
    };

    const current = syncFromWallClock();
    if (current <= 0) return;

    const intervalId = setInterval(() => {
      const next = syncFromWallClock();
      if (next <= 0) {
        clearInterval(intervalId);
      }
    }, 1000);

    const appStateSub = AppState.addEventListener(
      "change",
      (nextState: AppStateStatus) => {
        if (nextState === "active") {
          const next = syncFromWallClock();
          if (next <= 0) {
            clearInterval(intervalId);
          }
        }
      }
    );

    return () => {
      clearInterval(intervalId);
      appStateSub.remove();
    };
  }, [active, initialSeconds]);

  const isLow =
    remainingSeconds != null &&
    Number.isFinite(remainingSeconds) &&
    remainingSeconds <= 300;
  const isCritical =
    remainingSeconds != null &&
    Number.isFinite(remainingSeconds) &&
    remainingSeconds <= 60;

  useEffect(() => {
    if (!isCritical || paused || remainingSeconds === 0) {
      pulseAnim.setValue(1);
      return;
    }

    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 0.55,
          duration: 500,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 500,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [isCritical, paused, remainingSeconds, pulseAnim]);

  if (remainingSeconds == null || !Number.isFinite(remainingSeconds)) {
    return null;
  }

  return (
    <Animated.View
      style={[
        styles.timerPill,
        {
          opacity: isCritical && remainingSeconds > 0 ? pulseAnim : 1,
          backgroundColor: isCritical
            ? "#EF4444"
            : isLow
            ? "#F59E0B"
            : isDark
            ? "#1E293B"
            : "#0F172A",
        },
      ]}
    >
      <Ionicons name="stopwatch-outline" size={14} color="#FFFFFF" />
      <Text style={styles.timerText}>{formatCountdown(remainingSeconds)}</Text>
    </Animated.View>
  );
}

export const AttemptTimer = React.memo(AttemptTimerComponent);

const styles = StyleSheet.create({
  timerPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 16,
  },
  timerText: {
    color: "#FFFFFF",
    fontSize: 13.5,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
});

export default AttemptTimer;
