import React, { useEffect } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTheme } from "../context/ThemeContext";

const getSingleParam = (value?: string | string[]): string => {
  const first = Array.isArray(value) ? value[0] : value;
  return first != null ? String(first).trim() : "";
};

const isValidAttemptedScore = (
  scoreRaw: string,
  status: string
): boolean => {
  if (!scoreRaw) return false;
  if (
    status === "Pending" ||
    status === "In Progress" ||
    status === "Scheduled" ||
    status === "Expired"
  ) {
    return false;
  }

  const normalized = scoreRaw.toLowerCase();
  if (
    normalized === "null" ||
    normalized === "undefined" ||
    normalized === "nan" ||
    normalized === "—" ||
    normalized === "-"
  ) {
    return false;
  }

  const numericStr = scoreRaw.replace(/%$/, "").trim();
  if (!numericStr) return false;

  const parsed = Number(numericStr);
  return Number.isFinite(parsed) && parsed > 0;
};

export default function AssignmentDetailRedirectScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{
    id?: string | string[];
    title?: string | string[];
    mode?: string | string[];
    status?: string | string[];
    score?: string | string[];
    hasInProgress?: string | string[];
  }>();

  const assignmentId = getSingleParam(params.id);
  const title = getSingleParam(params.title);
  const mode = getSingleParam(params.mode);
  const status = getSingleParam(params.status);
  const score = getSingleParam(params.score);
  const hasInProgress = getSingleParam(params.hasInProgress);

  useEffect(() => {
    if (!assignmentId) {
      router.replace("/(tabs)/assignment");
      return;
    }

    const isResuming =
      hasInProgress === "true" ||
      status === "In Progress" ||
      mode === "attempt";

    const shouldShowResult =
      !isResuming &&
      (mode === "result" ||
        status === "Attempted" ||
        isValidAttemptedScore(score, status));

    if (shouldShowResult) {
      router.replace({
        pathname: "/assignment-result",
        params: {
          id: assignmentId,
          ...(title ? { title } : {}),
        },
      });
    } else {
      router.replace({
        pathname: "/assignment-attempt",
        params: {
          id: assignmentId,
          ...(title ? { title } : {}),
        },
      });
    }
  }, [assignmentId, title, mode, status, score, hasInProgress, router]);

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.background }]}
      edges={["top", "left", "right", "bottom"]}
    >
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={[styles.text, { color: colors.textMuted }]}>
          Opening assignment...
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  text: {
    fontSize: 14,
    fontWeight: "500",
  },
});
