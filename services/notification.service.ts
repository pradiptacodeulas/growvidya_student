import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { apiFetch, getAuthToken } from "./apiClient";
import { getFirebaseMessagingBridge } from "./firebaseMessaging";
import { router } from "expo-router";

let unsubscribeTokenRefresh: (() => void) | null = null;

// Configure foreground notification presentation behavior
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

/**
 * Configure Android notification channels
 */
export async function setupNotificationChannels(): Promise<void> {
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("default", {
      name: "Default Alerts",
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: "#4F46E5",
      sound: "default",
    });
  }
}

const clearTokenRefreshListener = () => {
  if (unsubscribeTokenRefresh) {
    try {
      unsubscribeTokenRefresh();
    } catch {
      // ignore
    }
    unsubscribeTokenRefresh = null;
  }
};

/**
 * Request notification permission, retrieve native Firebase FCM token, and register it with the backend
 */
export async function registerForPushNotificationsAsync(): Promise<string | null> {
  try {
    await setupNotificationChannels();

    // 1. Request OS permission for notifications across iOS and Android 13+
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;

    if (existingStatus !== "granted") {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== "granted") {
      console.log("[Push Notification]: Permission not granted by user");
      return null;
    }

    let token: string | null = null;
    const bridge = getFirebaseMessagingBridge();
    if (!bridge) {
      // Native Firebase Messaging is not linked in this runtime (e.g., Expo Go).
      // Do NOT fall back to Expo Push Tokens because the backend expects native FCM tokens.
      console.log(
        "[Notification]: Native Firebase Messaging unavailable in this runtime; skipping token registration."
      );
      return null;
    }

    const { module: fbMessaging, instance: messagingInstance } = bridge;
    try {
      if (
        Platform.OS === "ios" &&
        typeof fbMessaging.registerDeviceForRemoteMessages === "function"
      ) {
        await fbMessaging.registerDeviceForRemoteMessages(messagingInstance).catch(() => {});
      }
      token = await fbMessaging.getToken(messagingInstance);
    } catch {
      console.log("[Notification]: Failed to obtain native FCM token; skipping registration.");
      return null;
    }

    if (!token || token.startsWith("ExponentPushToken[")) {
      return null;
    }

    // Send token to Growvidya server
    const deviceType = Platform.OS === "ios" ? "ios" : Platform.OS === "android" ? "android" : "web";
    const deviceName =
      `${Device.manufacturer || ""} ${Device.modelName || Platform.OS.toUpperCase() + " Mobile"}`.trim();

    const regResult = await apiFetch("/notifications/device-token", {
      method: "POST",
      body: JSON.stringify({
        token,
        device_type: deviceType,
        device_name: deviceName,
      }),
    });

    if (regResult?.success) {
      await AsyncStorage.setItem("@fcm_push_token", token);

      // Unsubscribe any prior token refresh listener before attaching a fresh one
      clearTokenRefreshListener();

      if (fbMessaging && messagingInstance && typeof fbMessaging.onTokenRefresh === "function") {
        unsubscribeTokenRefresh = fbMessaging.onTokenRefresh(
          messagingInstance,
          async (refreshedToken: string) => {
            if (!refreshedToken || refreshedToken.startsWith("ExponentPushToken[")) return;
            // Dynamically verify the user is still authenticated before registering
            if (!getAuthToken()) return;

            await apiFetch("/notifications/device-token", {
              method: "POST",
              body: JSON.stringify({
                token: refreshedToken,
                device_type: deviceType,
                device_name: deviceName,
              }),
            }).catch(() => {});
            await AsyncStorage.setItem("@fcm_push_token", refreshedToken).catch(() => {});
          }
        );
      }

      return token;
    } else {
      console.warn(
        "[Push Notification] Failed to register token with server:",
        regResult?.message || regResult?.error
      );
      return null;
    }
  } catch (err: any) {
    console.error("[registerForPushNotifications Error]:", err?.message || err);
    return null;
  }
}

/**
 * Unregister device push token upon user logout
 */
export async function unregisterPushToken(): Promise<void> {
  clearTokenRefreshListener();

  try {
    const token = await AsyncStorage.getItem("@fcm_push_token");
    if (token) {
      if (getAuthToken()) {
        await apiFetch("/notifications/device-token", {
          method: "DELETE",
          body: JSON.stringify({ token }),
        }).catch(() => {});
      }
      await AsyncStorage.removeItem("@fcm_push_token");
    }
    const bridge = getFirebaseMessagingBridge();
    if (bridge && typeof bridge.module.deleteToken === "function") {
      await bridge.module.deleteToken(bridge.instance).catch(() => {});
    }
  } catch (err: any) {
    console.warn("[unregisterPushToken Error]:", err?.message);
  }
}

const extractQueryParam = (rawUrl: string, key: string): string => {
  if (!rawUrl || !rawUrl.includes("?")) return "";
  const query = rawUrl.split("?")[1]?.split("#")[0] || "";
  const pairs = query.split("&");
  const target = key.toLowerCase();
  for (const pair of pairs) {
    const [k, v = ""] = pair.split("=");
    if (k && k.toLowerCase() === target) {
      try {
        return decodeURIComponent(v);
      } catch {
        return v;
      }
    }
  }
  return "";
};

/**
 * Handle notification data payload and deep link to the target Expo Router screen
 */
export function handleNotificationData(data: any): void {
  if (!data || typeof data !== "object") return;

  try {
    const rawUrl = typeof data.url === "string" ? data.url.trim() : "";
    const lowerUrl = rawUrl.toLowerCase();
    const category = String(data.category || data.type || "").toLowerCase();

    // 1. Chat message notification
    const chatContactId =
      data.senderId ||
      data.sender_id ||
      data.contactId ||
      data.contact_id ||
      extractQueryParam(rawUrl, "contactId") ||
      extractQueryParam(rawUrl, "senderId");

    if (chatContactId) {
      const contactRole = String(
        data.senderRole ||
          data.sender_role ||
          data.contactRole ||
          extractQueryParam(rawUrl, "contactRole") ||
          extractQueryParam(rawUrl, "senderRole") ||
          "teacher"
      ).toLowerCase();
      const contactName = String(
        data.senderName || data.sender_name || data.contactName || ""
      ).trim();
      router.push({
        pathname: "/chat/[id]",
        params: {
          id: String(chatContactId),
          role: contactRole,
          ...(contactName ? { name: contactName } : {}),
        },
      });
      return;
    }

    if (category === "chat" || lowerUrl.includes("/messages") || lowerUrl.includes("/message")) {
      router.push("/(tabs)/message" as any);
      return;
    }

    // 2. Assignment notification
    const urlAssignmentMatch = rawUrl.split("?")[0].match(/\/assignments\/(\d+)/i);
    const assignmentId =
      data.assignmentId ||
      data.assignment_id ||
      extractQueryParam(rawUrl, "assignmentId") ||
      (urlAssignmentMatch ? urlAssignmentMatch[1] : "");

    if (assignmentId) {
      const actionHint = String(data.action || data.mode || data.status || "").toLowerCase();
      const isResultDeepLink =
        lowerUrl.includes("/result") ||
        actionHint.includes("result") ||
        actionHint.includes("graded") ||
        actionHint.includes("evaluated");

      router.push({
        pathname: "/assignment-detail",
        params: {
          id: String(assignmentId),
          ...(isResultDeepLink ? { mode: "result" } : {}),
        },
      });
      return;
    }

    if (category === "assignment" || lowerUrl.includes("/assignments")) {
      router.push("/(tabs)/assignment" as any);
      return;
    }

    // 3. Notices / Announcements
    if (
      data.noticeId ||
      data.notice_id ||
      category === "notice" ||
      category === "announcement" ||
      lowerUrl.includes("/notice")
    ) {
      router.push("/notices" as any);
      return;
    }

    // 4. Holidays
    if (category === "holiday" || lowerUrl.includes("/holiday")) {
      router.push("/holidays" as any);
      return;
    }

    // 5. Activities
    if (category === "activity" || lowerUrl.includes("/activit")) {
      router.push("/activities" as any);
      return;
    }

    // 6. Attendance
    if (category === "attendance" || lowerUrl.includes("/attendance")) {
      router.push("/attendance" as any);
      return;
    }

    // 7. Exam Results
    if (category === "result" || category === "exam" || lowerUrl.includes("/result")) {
      router.push("/exam-results" as any);
      return;
    }

    // 8. Study Materials
    if (
      category === "study_material" ||
      category === "study-material" ||
      lowerUrl.includes("/study-material")
    ) {
      router.push("/study-materials" as any);
      return;
    }

    // 9. Syllabus
    if (category === "syllabus" || lowerUrl.includes("/syllabus")) {
      router.push("/syllabus" as any);
      return;
    }

    // Additional safe mappings for existing student screens
    if (lowerUrl.includes("/timetable")) {
      router.push("/timetable" as any);
      return;
    }
    if (lowerUrl.includes("/transport")) {
      router.push("/transport" as any);
      return;
    }
    if (lowerUrl.includes("/hostel")) {
      router.push("/hostel" as any);
      return;
    }
    if (lowerUrl.includes("/document")) {
      router.push("/documents" as any);
      return;
    }
    if (category === "library" || lowerUrl.includes("/library")) {
      router.push("/library" as any);
      return;
    }

    // Never blindly push raw web URLs into Expo Router (avoids 404 screen)
  } catch (err: any) {
    console.warn("[handleNotificationData Error]:", err?.message);
  }
}

/**
 * Handle notification tap / interaction and deep link to the target screen
 */
export function handleNotificationResponse(response: Notifications.NotificationResponse): void {
  const data: any = response?.notification?.request?.content?.data;
  if (!data) return;
  handleNotificationData(data);
}
