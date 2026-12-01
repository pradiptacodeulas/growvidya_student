import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { setStatusBarHidden, setStatusBarStyle } from "expo-status-bar";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { Ionicons } from "@expo/vector-icons";
import Toast from "react-native-toast-message";
import { useTheme } from "../context/ThemeContext";
import { appDialog } from "../components/common/AppDialog";
import {
  downloadAndShareRemoteFile,
  extractSafeFilename,
  getVerifiedDownloadedRecord,
  inferMimeType,
  openImageInSystemGallery,
  saveRemoteFileToDevice,
} from "../utils/fileUtils";

const AUTO_HIDE_MS = 3000;

export default function ImageViewerScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();

  const params = useLocalSearchParams<{ url?: string | string[]; title?: string | string[] }>();
  const rawUrlParam = Array.isArray(params.url) ? params.url[0] : params.url;
  const rawTitleParam = Array.isArray(params.title) ? params.title[0] : params.title;
  const imageUrl = typeof rawUrlParam === "string" ? rawUrlParam.trim() : "";
  const title = (typeof rawTitleParam === "string" ? rawTitleParam : "").trim() || "Photo";

  const [isFocused, setIsFocused] = useState(true);
  const [showChrome, setShowChrome] = useState(true);
  const [imageLoading, setImageLoading] = useState(Boolean(imageUrl));
  const [imageError, setImageError] = useState(!imageUrl);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isDownloaded, setIsDownloaded] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [openingGallery, setOpeningGallery] = useState(false);

  const isMountedRef = useRef(true);
  const autoHideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isGesturingRef = useRef(false);
  const autoHideStateRef = useRef({
    isFocused: true,
    showChrome: true,
    busy: false,
    imageError: !imageUrl,
  });

  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const savedTranslateX = useSharedValue(0);
  const savedTranslateY = useSharedValue(0);
  const chromeOpacity = useSharedValue(1);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Reset image load state and transform whenever imageUrl changes
  useEffect(() => {
    setImageLoading(Boolean(imageUrl));
    setImageError(!imageUrl);
    scale.value = 1;
    savedScale.value = 1;
    translateX.value = 0;
    translateY.value = 0;
    savedTranslateX.value = 0;
    savedTranslateY.value = 0;
  }, [imageUrl, scale, savedScale, translateX, translateY, savedTranslateX, savedTranslateY]);

  // Keep chromeOpacity animation cleanly outside state updaters
  useEffect(() => {
    chromeOpacity.value = withTiming(showChrome ? 1 : 0, { duration: 200 });
  }, [showChrome, chromeOpacity]);

  const clearAutoHideTimer = useCallback(() => {
    if (autoHideTimerRef.current) {
      clearTimeout(autoHideTimerRef.current);
      autoHideTimerRef.current = null;
    }
  }, []);

  const scheduleAutoHide = useCallback(() => {
    clearAutoHideTimer();
    const { isFocused: focused, showChrome: visible, busy, imageError: hasErr } =
      autoHideStateRef.current;
    if (!focused || !visible || busy || hasErr || isGesturingRef.current) {
      return;
    }
    autoHideTimerRef.current = setTimeout(() => {
      if (isMountedRef.current && !isGesturingRef.current) {
        setShowChrome(false);
      }
    }, AUTO_HIDE_MS);
  }, [clearAutoHideTimer]);

  const pauseAutoHideForGesture = useCallback(() => {
    isGesturingRef.current = true;
    clearAutoHideTimer();
  }, [clearAutoHideTimer]);

  const resumeAutoHideAfterGesture = useCallback(() => {
    isGesturingRef.current = false;
    scheduleAutoHide();
  }, [scheduleAutoHide]);

  // Sync status bar while focused and unconditionally restore on blur/unmount
  useFocusEffect(
    useCallback(() => {
      setIsFocused(true);
      return () => {
        setIsFocused(false);
        clearAutoHideTimer();
        setStatusBarHidden(false, "fade");
        setStatusBarStyle(colors.statusBarStyle);
      };
    }, [clearAutoHideTimer, colors.statusBarStyle])
  );

  useEffect(() => {
    if (!isFocused) return;
    if (showChrome) {
      setStatusBarStyle("light");
      setStatusBarHidden(false, "fade");
    } else {
      setStatusBarHidden(true, "fade");
    }
  }, [isFocused, showChrome]);

  // Auto-hide controls & status bar after 3 seconds of inactivity (WhatsApp-style)
  useEffect(() => {
    autoHideStateRef.current = {
      isFocused,
      showChrome,
      busy: isDownloading || isSharing || openingGallery,
      imageError,
    };
    scheduleAutoHide();
    return () => {
      clearAutoHideTimer();
    };
  }, [
    isFocused,
    showChrome,
    isDownloading,
    isSharing,
    openingGallery,
    imageError,
    scheduleAutoHide,
    clearAutoHideTimer,
  ]);

  const toggleChrome = useCallback(() => {
    setShowChrome((prev) => !prev);
  }, []);

  // Memoize gestures so chrome auto-hide re-renders NEVER cancel active pinch/pan gestures
  const composedGesture = useMemo(() => {
    const pinchGesture = Gesture.Pinch()
      .onBegin(() => {
        scheduleOnRN(pauseAutoHideForGesture);
      })
      .onUpdate((e) => {
        const nextScale = Math.min(4, Math.max(1, savedScale.value * e.scale));
        scale.value = nextScale;
        const maxX = ((nextScale - 1) * windowWidth) / 2;
        const maxY = ((nextScale - 1) * windowHeight) / 2;
        translateX.value = Math.min(maxX, Math.max(-maxX, translateX.value));
        translateY.value = Math.min(maxY, Math.max(-maxY, translateY.value));
      })
      .onEnd(() => {
        if (scale.value <= 1.05) {
          scale.value = withTiming(1, { duration: 180 });
          savedScale.value = 1;
          translateX.value = withTiming(0, { duration: 180 });
          translateY.value = withTiming(0, { duration: 180 });
          savedTranslateX.value = 0;
          savedTranslateY.value = 0;
        } else {
          savedScale.value = scale.value;
          const maxX = ((scale.value - 1) * windowWidth) / 2;
          const maxY = ((scale.value - 1) * windowHeight) / 2;
          const clampedX = Math.min(maxX, Math.max(-maxX, translateX.value));
          const clampedY = Math.min(maxY, Math.max(-maxY, translateY.value));
          translateX.value = withTiming(clampedX, { duration: 150 });
          translateY.value = withTiming(clampedY, { duration: 150 });
          savedTranslateX.value = clampedX;
          savedTranslateY.value = clampedY;
        }
      })
      .onFinalize(() => {
        scheduleOnRN(resumeAutoHideAfterGesture);
      });

    const panGesture = Gesture.Pan()
      .onBegin(() => {
        scheduleOnRN(pauseAutoHideForGesture);
      })
      .onUpdate((e) => {
        if (scale.value <= 1.05) return;
        const maxX = ((scale.value - 1) * windowWidth) / 2;
        const maxY = ((scale.value - 1) * windowHeight) / 2;
        const nextX = savedTranslateX.value + e.translationX;
        const nextY = savedTranslateY.value + e.translationY;
        translateX.value = Math.min(maxX, Math.max(-maxX, nextX));
        translateY.value = Math.min(maxY, Math.max(-maxY, nextY));
      })
      .onEnd(() => {
        savedTranslateX.value = translateX.value;
        savedTranslateY.value = translateY.value;
      })
      .onFinalize(() => {
        scheduleOnRN(resumeAutoHideAfterGesture);
      });

    const doubleTapGesture = Gesture.Tap()
      .numberOfTaps(2)
      .onEnd(() => {
        scheduleOnRN(resumeAutoHideAfterGesture);
        if (scale.value > 1.2) {
          scale.value = withTiming(1, { duration: 200 });
          savedScale.value = 1;
          translateX.value = withTiming(0, { duration: 200 });
          translateY.value = withTiming(0, { duration: 200 });
          savedTranslateX.value = 0;
          savedTranslateY.value = 0;
        } else {
          scale.value = withTiming(2.5, { duration: 200 });
          savedScale.value = 2.5;
        }
      });

    const singleTapGesture = Gesture.Tap()
      .numberOfTaps(1)
      .onEnd(() => {
        scheduleOnRN(toggleChrome);
      });

    return Gesture.Simultaneous(
      pinchGesture,
      panGesture,
      Gesture.Exclusive(doubleTapGesture, singleTapGesture)
    );
  }, [
    windowWidth,
    windowHeight,
    scale,
    savedScale,
    translateX,
    translateY,
    savedTranslateX,
    savedTranslateY,
    toggleChrome,
    pauseAutoHideForGesture,
    resumeAutoHideAfterGesture,
  ]);

  const animatedImageStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
      { scale: scale.value },
    ],
  }));

  const animatedChromeStyle = useAnimatedStyle(() => ({
    opacity: chromeOpacity.value,
  }));

  const safeFilename = useMemo(() => {
    const raw = extractSafeFilename(imageUrl, "photo.jpg");
    return /\.[a-z0-9]{1,8}$/i.test(raw) ? raw : `${raw}.jpg`;
  }, [imageUrl]);

  const inferredImageMime = inferMimeType(safeFilename || imageUrl);
  const imageMimeType = inferredImageMime.startsWith("image/")
    ? inferredImageMime
    : "image/jpeg";

  useEffect(() => {
    let cancelled = false;
    if (!imageUrl) {
      setIsDownloaded(false);
      return;
    }
    getVerifiedDownloadedRecord(imageUrl, safeFilename, imageMimeType)
      .then((record) => {
        if (!cancelled && isMountedRef.current) {
          setIsDownloaded(Boolean(record));
        }
      })
      .catch(() => {
        if (!cancelled && isMountedRef.current) setIsDownloaded(false);
      });
    return () => {
      cancelled = true;
    };
  }, [imageUrl, safeFilename, imageMimeType]);

  const handleOpenInGallery = async () => {
    if (!imageUrl || openingGallery) return;
    setOpeningGallery(true);
    clearAutoHideTimer();
    try {
      await openImageInSystemGallery(imageUrl);
    } catch (err: any) {
      console.warn("openImageInSystemGallery error:", err);
      if (!isMountedRef.current) return;
      appDialog.alert(
        "Cannot Open Image",
        "Could not open the image in the Photos/Gallery app. Please make sure Google Photos or a Gallery app is installed."
      );
    } finally {
      if (isMountedRef.current) {
        setOpeningGallery(false);
      }
    }
  };

  const handleShare = async () => {
    if (!imageUrl || isSharing) return;
    setIsSharing(true);
    clearAutoHideTimer();
    try {
      await downloadAndShareRemoteFile(imageUrl, safeFilename);
    } catch (err: any) {
      console.warn("Share image error:", err);
      if (!isMountedRef.current) return;
      Toast.show({
        type: "error",
        text1: "Share failed",
        text2: err?.message || "Please try again.",
      });
    } finally {
      if (isMountedRef.current) {
        setIsSharing(false);
      }
    }
  };

  const handleDownload = async () => {
    if (!imageUrl || isDownloading) return;
    setIsDownloading(true);
    clearAutoHideTimer();
    try {
      const result = await saveRemoteFileToDevice(imageUrl, safeFilename, imageMimeType);
      if (!isMountedRef.current) return;
      if (result.saved) {
        setIsDownloaded(true);
        if (result.alreadyExists) {
          Toast.show({
            type: "info",
            text1: "Already downloaded",
            text2: "This image is already saved on your device.",
          });
        } else if (result.usedFallback) {
          Toast.show({
            type: "success",
            text1: "Saved to app storage",
            text2: "Saved in app Images folder.",
          });
        } else {
          Toast.show({
            type: "success",
            text1: "Downloaded successfully",
          });
        }
      }
    } catch (err: any) {
      console.warn("Download image error:", err);
      if (!isMountedRef.current) return;
      Toast.show({
        type: "error",
        text1: "Download failed",
        text2: err?.message || "Please try again.",
      });
    } finally {
      if (isMountedRef.current) {
        setIsDownloading(false);
      }
    }
  };

  return (
    <View style={styles.container}>
      {/* Interactive Fullscreen Photo Stage */}
      <GestureDetector gesture={composedGesture}>
        <View style={styles.imageStage}>
          {imageUrl && !imageError ? (
            <Animated.Image
              source={{ uri: imageUrl }}
              style={[styles.fullscreenImage, animatedImageStyle]}
              resizeMode="contain"
              onLoadStart={() => setImageLoading(true)}
              onLoadEnd={() => setImageLoading(false)}
              onError={() => {
                setImageLoading(false);
                setImageError(true);
              }}
            />
          ) : null}

          {imageLoading && !imageError && (
            <View style={styles.centerFeedback} pointerEvents="none">
              <ActivityIndicator size="large" color="#FFFFFF" />
            </View>
          )}

          {imageError && (
            <View style={styles.centerFeedback}>
              <Ionicons name="image-outline" size={44} color="rgba(255,255,255,0.5)" />
              <Text style={styles.errorText}>Unable to load image</Text>
            </View>
          )}
        </View>
      </GestureDetector>

      {/* Top AppBar Overlay (Back + Title) */}
      <Animated.View
        pointerEvents={showChrome ? "box-none" : "none"}
        style={[styles.topOverlay, animatedChromeStyle]}
      >
        <LinearGradient
          colors={["rgba(0, 0, 0, 0.82)", "rgba(0, 0, 0, 0.42)", "transparent"]}
          style={[styles.topGradient, { paddingTop: insets.top + 8 }]}
        >
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => router.back()}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            activeOpacity={0.75}
            accessibilityLabel="Go back"
          >
            <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
          </TouchableOpacity>

          <View style={styles.titleWrap}>
            <Text style={styles.headerTitle} numberOfLines={1}>
              {title}
            </Text>
          </View>
        </LinearGradient>
      </Animated.View>

      {/* Bottom Action Bar Overlay (Gallery / Share / Download) */}
      {Boolean(imageUrl) && !imageError && (
        <Animated.View
          pointerEvents={showChrome ? "box-none" : "none"}
          style={[styles.bottomOverlay, animatedChromeStyle]}
        >
          <LinearGradient
            colors={["transparent", "rgba(0, 0, 0, 0.5)", "rgba(0, 0, 0, 0.86)"]}
            style={[styles.bottomGradient, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}
          >
            <View style={styles.bottomActionsRow}>
              <TouchableOpacity
                style={[styles.bottomActionPill, openingGallery && styles.actionDisabled]}
                onPress={handleOpenInGallery}
                disabled={openingGallery}
                activeOpacity={0.75}
              >
                {openingGallery ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Ionicons name="images-outline" size={18} color="#FFFFFF" />
                )}
                <Text style={styles.bottomActionLabel}>
                  {openingGallery ? "Opening..." : "Gallery"}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.bottomActionPill, isSharing && styles.actionDisabled]}
                onPress={handleShare}
                disabled={isSharing}
                activeOpacity={0.75}
              >
                {isSharing ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Ionicons name="share-social-outline" size={18} color="#FFFFFF" />
                )}
                <Text style={styles.bottomActionLabel}>
                  {isSharing ? "Sharing..." : "Share"}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.bottomActionPill,
                  isDownloaded && styles.bottomActionSaved,
                  isDownloading && styles.actionDisabled,
                ]}
                onPress={handleDownload}
                disabled={isDownloading}
                activeOpacity={0.75}
              >
                {isDownloading ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : isDownloaded ? (
                  <Ionicons name="checkmark-circle" size={18} color="#34D399" />
                ) : (
                  <Ionicons name="download-outline" size={18} color="#FFFFFF" />
                )}
                <Text
                  style={[
                    styles.bottomActionLabel,
                    isDownloaded && styles.bottomActionLabelSaved,
                  ]}
                >
                  {isDownloading ? "Saving..." : isDownloaded ? "Saved" : "Download"}
                </Text>
              </TouchableOpacity>
            </View>
          </LinearGradient>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#000000",
  },
  imageStage: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    overflow: "hidden",
  },
  fullscreenImage: {
    width: "100%",
    height: "100%",
  },
  centerFeedback: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  errorText: {
    color: "rgba(255, 255, 255, 0.72)",
    fontSize: 14,
    fontWeight: "500",
  },
  topOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
  },
  topGradient: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingBottom: 24,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255, 255, 255, 0.14)",
    justifyContent: "center",
    alignItems: "center",
  },
  titleWrap: {
    flex: 1,
    marginLeft: 12,
    marginRight: 8,
  },
  headerTitle: {
    color: "#FFFFFF",
    fontSize: 16.5,
    fontWeight: "700",
    textShadowColor: "rgba(0, 0, 0, 0.55)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  bottomOverlay: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 10,
  },
  bottomGradient: {
    paddingTop: 28,
    paddingHorizontal: 16,
  },
  bottomActionsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  bottomActionPill: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderRadius: 22,
    backgroundColor: "rgba(255, 255, 255, 0.15)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.18)",
  },
  bottomActionSaved: {
    backgroundColor: "rgba(16, 185, 129, 0.2)",
    borderColor: "rgba(52, 211, 153, 0.45)",
  },
  actionDisabled: {
    opacity: 0.65,
  },
  bottomActionLabel: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "600",
  },
  bottomActionLabelSaved: {
    color: "#34D399",
  },
});
