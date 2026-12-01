import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Stack, useRouter, useSegments } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import "react-native-reanimated";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import Toast, { ToastConfig, BaseToast, BaseToastProps, InfoToast } from "react-native-toast-message";
import { ThemeProvider, useTheme } from "../context/ThemeContext";
import { AppProvider } from "../context/AppContext";
import { AuthProvider, useAuth } from "../context/AuthContext";
import { ThemeColors } from "../constants/theme";
import GlobalMessageListener from "../components/GlobalMessageListener";
import { AppDialogHost } from "../components/common/AppDialog";
import { KeyboardObserver } from "../components/common/KeyboardSpacer";
import { AnimatedSplashOverlay } from "../components/common/AnimatedSplashOverlay";
import { getFirebaseMessagingBridge } from "../services/firebaseMessaging";

SplashScreen.preventAutoHideAsync().catch(() => {});

// Top-level background message handler for when app is killed or in background
const fbBridge = getFirebaseMessagingBridge();
if (fbBridge && typeof fbBridge.module.setBackgroundMessageHandler === "function") {
  fbBridge.module.setBackgroundMessageHandler(fbBridge.instance, async () => {
    // Background FCM message acknowledged
  });
}

const createToastConfig = (colors: ThemeColors, isDark: boolean): ToastConfig => {
  const bg = colors.surface;
  const text1Style = { fontSize: 14, fontWeight: "700" as const, color: colors.textPrimary };
  const text2Style = { fontSize: 12.5, lineHeight: 18, color: colors.textSecondary, marginTop: 2 };
  const contentContainerStyle = { paddingHorizontal: 14, paddingVertical: 2 };

  const createRenderer = (accent: string, ToastComponent: typeof BaseToast = BaseToast) => {
    const ToastRenderer = (props: BaseToastProps) => (
      <ToastComponent
        {...props}
        text1NumberOfLines={2}
        text2NumberOfLines={4}
        style={{
          borderLeftColor: accent,
          borderColor: colors.border,
          borderWidth: isDark ? 1 : 0,
          borderLeftWidth: 5,
          borderRadius: 14,
          height: "auto",
          minHeight: 56,
          width: "92%",
          paddingVertical: 10,
          backgroundColor: bg,
        }}
        contentContainerStyle={contentContainerStyle}
        text1Style={text1Style}
        text2Style={text2Style}
      />
    );
    return ToastRenderer;
  };

  return {
    success: createRenderer(colors.success),
    error: createRenderer(colors.danger),
    warning: createRenderer(colors.warning),
    info: createRenderer(colors.info, InfoToast),
  };
};

function ThemedToast() {
  const { colors, isDark } = useTheme();
  const toastConfig = useMemo(() => createToastConfig(colors, isDark), [colors, isDark]);
  return <Toast config={toastConfig} />;
}

function RootLayoutContent() {
  const { colors } = useTheme();
  const { user, token, isLoading } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  const [splashFinished, setSplashFinished] = useState(false);
  const nativeSplashHiddenRef = useRef(false);

  const isAuthenticated = Boolean(user && token);

  const hideNativeSplashOnce = useCallback(() => {
    if (nativeSplashHiddenRef.current) return;
    nativeSplashHiddenRef.current = true;
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  useEffect(() => {
    if (isLoading) return;

    const firstSegment = segments[0] as string | undefined;
    const inAuthGroup = firstSegment === "(auth)";
    const isRootIndex = !firstSegment || firstSegment === "index";

    if (!isAuthenticated && !inAuthGroup) {
      router.replace("/(auth)/login");
    } else if (isAuthenticated && (inAuthGroup || isRootIndex)) {
      router.replace("/(tabs)");
    }
  }, [isAuthenticated, isLoading, segments, router]);

  const showSplash = !splashFinished;

  return (
    <>
      <StatusBar style={showSplash ? "dark" : colors.statusBarStyle} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="chat" />
        <Stack.Screen
          name="image-viewer"
          options={{
            animation: "fade",
            contentStyle: { backgroundColor: "#000000" },
          }}
        />
        <Stack.Screen name="assignment-detail" />
        <Stack.Screen name="assignment-attempt" />
        <Stack.Screen name="assignment-result" />
        <Stack.Screen name="syllabus" />
        <Stack.Screen name="holidays" />
        <Stack.Screen name="change-password" />
        <Stack.Screen name="notices" />
        <Stack.Screen name="timetable" />
        <Stack.Screen name="attendance" />
        <Stack.Screen name="exam-results" />
        <Stack.Screen name="study-materials" />
        <Stack.Screen name="transport" />
        <Stack.Screen name="hostel" />
        <Stack.Screen name="activities" />
        <Stack.Screen name="documents" />
        <Stack.Screen name="library" />
      </Stack>
      {showSplash && (
        <AnimatedSplashOverlay
          appReady={!isLoading}
          onReadyToHideNativeSplash={hideNativeSplashOnce}
          onFinish={() => setSplashFinished(true)}
        />
      )}
      <AppDialogHost />
    </>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider>
        <AuthProvider>
          <AppProvider>
            <BottomSheetModalProvider>
              <GlobalMessageListener />
              <KeyboardObserver />
              <RootLayoutContent />
            </BottomSheetModalProvider>
            <ThemedToast />
          </AppProvider>
        </AuthProvider>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}
