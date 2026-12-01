import React, { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet } from "react-native";
import { Image } from "expo-image";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

// Cap splash playback at a snappy 1800ms so cold boot feels responsive while still animating smoothly.
const GIF_PLAYBACK_DURATION_MS = 1800;
const NATIVE_SPLASH_FALLBACK_MS = 900;
const FADE_OUT_DURATION_MS = 350;

const SPLASH_GIF = require("../../assets/images/login_animation.gif");

export interface AnimatedSplashOverlayProps {
  /** True once initial auth/app hydration has completed in the background. */
  appReady: boolean;
  /** Called once the GIF is decoded and ready, so the native OS splash can hide seamlessly. */
  onReadyToHideNativeSplash: () => void;
  /** Called after the fade-out finishes so the parent can unmount this overlay. */
  onFinish: () => void;
}

export function AnimatedSplashOverlay({
  appReady,
  onReadyToHideNativeSplash,
  onFinish,
}: AnimatedSplashOverlayProps) {
  const [playbackDone, setPlaybackDone] = useState(false);
  const [isFadingOut, setIsFadingOut] = useState(false);

  const opacity = useSharedValue(1);
  const startedRef = useRef(false);
  const fadingRef = useRef(false);
  const finishedRef = useRef(false);
  const playbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fallbackHideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fadeFallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const onReadyRef = useRef(onReadyToHideNativeSplash);
  onReadyRef.current = onReadyToHideNativeSplash;
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  const completeSplash = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    onFinishRef.current();
  }, []);

  const beginPlayback = useCallback(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    if (fallbackHideTimerRef.current) {
      clearTimeout(fallbackHideTimerRef.current);
      fallbackHideTimerRef.current = null;
    }

    onReadyRef.current();

    playbackTimerRef.current = setTimeout(() => {
      setPlaybackDone(true);
    }, GIF_PLAYBACK_DURATION_MS);
  }, []);

  const handleGifError = useCallback(() => {
    startedRef.current = true;
    if (fallbackHideTimerRef.current) {
      clearTimeout(fallbackHideTimerRef.current);
      fallbackHideTimerRef.current = null;
    }
    if (playbackTimerRef.current) {
      clearTimeout(playbackTimerRef.current);
      playbackTimerRef.current = null;
    }
    onReadyRef.current();
    setPlaybackDone(true);
  }, []);

  // Safety fallback in case onLoad is delayed or skipped on a device
  useEffect(() => {
    fallbackHideTimerRef.current = setTimeout(() => {
      beginPlayback();
    }, NATIVE_SPLASH_FALLBACK_MS);

    return () => {
      if (fallbackHideTimerRef.current) clearTimeout(fallbackHideTimerRef.current);
      if (playbackTimerRef.current) clearTimeout(playbackTimerRef.current);
      if (fadeFallbackTimerRef.current) clearTimeout(fadeFallbackTimerRef.current);
    };
  }, [beginPlayback]);

  // Fade out smoothly once both one GIF cycle and app hydration are complete
  useEffect(() => {
    if (!playbackDone || !appReady || fadingRef.current) return;
    fadingRef.current = true;
    setIsFadingOut(true);

    opacity.value = withTiming(
      0,
      {
        duration: FADE_OUT_DURATION_MS,
        easing: Easing.out(Easing.cubic),
      },
      (finished) => {
        if (finished) {
          scheduleOnRN(completeSplash);
        }
      }
    );

    fadeFallbackTimerRef.current = setTimeout(() => {
      completeSplash();
    }, FADE_OUT_DURATION_MS + 120);
  }, [playbackDone, appReady, opacity, completeSplash]);

  const animatedContainerStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  return (
    <Animated.View
      pointerEvents={isFadingOut ? "none" : "auto"}
      style={[styles.overlay, animatedContainerStyle]}
    >
      <Image
        source={SPLASH_GIF}
        style={styles.gif}
        contentFit="contain"
        autoplay
        cachePolicy="memory"
        onLoad={beginPlayback}
        onError={handleGifError}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#FFFFFF",
    justifyContent: "center",
    alignItems: "center",
    zIndex: 9999,
    elevation: 9999,
  },
  gif: {
    width: "100%",
    height: "100%",
  },
});

export default AnimatedSplashOverlay;
