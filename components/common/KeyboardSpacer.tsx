import React from "react";
import { Platform, View } from "react-native";
import Animated, {
  useAnimatedKeyboard,
  useAnimatedReaction,
  useAnimatedStyle,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useSafeAnimatedKeyboard } from "../../hooks/useSafeKeyboardHeight";

/**
 * Mount once at the app root so Reanimated's native KeyboardAnimationManager
 * stays subscribed across screen transitions (preventing stale keyboard heights
 * if a screen unmounts while the keyboard is closing).
 */
export function KeyboardObserver() {
  useAnimatedKeyboard();
  return null;
}

interface KeyboardSpacerProps {
  /**
   * Set to true when the parent already consumes bottom safe-area inset
   * (e.g., <SafeAreaView> with default or "bottom" edge).
   * Subtracts insets.bottom from keyboard.height to avoid double bottom padding.
   */
  insideBottomSafeArea?: boolean;
  /** Minimum resting height when the keyboard is closed. */
  minHeight?: number;
  /** Extra breathing room above the keyboard while it is open. */
  extraPadding?: number;
  /**
   * Android uses softwareKeyboardLayoutMode: "resize", so KeyboardSpacer
   * skips animated keyboard padding on Android by default to prevent double
   * padding. Set true only inside fixed/adjustPan surfaces that don't resize.
   */
  forceAndroid?: boolean;
}

function AnimatedKeyboardSpacer({
  bottomOffset,
  restingHeight,
  extraPadding,
}: {
  bottomOffset: number;
  restingHeight: number;
  extraPadding: number;
}) {
  const { keyboard, ignoreStaleOpen, KeyboardState } = useSafeAnimatedKeyboard();

  useAnimatedReaction(
    () => ({ state: keyboard.state.value, height: keyboard.height.value }),
    (curr) => {
      if (
        ignoreStaleOpen.value &&
        (curr.state === KeyboardState.OPENING ||
          curr.state === KeyboardState.CLOSING ||
          curr.state === KeyboardState.CLOSED ||
          curr.height <= 0)
      ) {
        ignoreStaleOpen.value = false;
      }
    }
  );

  const animatedStyle = useAnimatedStyle(() => {
    const rawHeight =
      ignoreStaleOpen.value && keyboard.state.value === KeyboardState.OPEN
        ? 0
        : keyboard.height.value;
    const effectiveKeyboard = Math.max(0, rawHeight - bottomOffset);
    const targetHeight =
      effectiveKeyboard > 0 ? effectiveKeyboard + extraPadding : restingHeight;
    return {
      height: Math.max(targetHeight, restingHeight),
    };
  }, [bottomOffset, extraPadding, restingHeight]);

  return <Animated.View style={animatedStyle} />;
}

export function KeyboardSpacer({
  insideBottomSafeArea = false,
  minHeight,
  extraPadding = 0,
  forceAndroid = false,
}: KeyboardSpacerProps) {
  const insets = useSafeAreaInsets();
  const restingHeight = minHeight ?? (insideBottomSafeArea ? 0 : insets.bottom);
  const bottomOffset = insideBottomSafeArea ? insets.bottom : 0;

  if (Platform.OS === "android" && !forceAndroid) {
    return restingHeight > 0 ? <View style={{ height: restingHeight }} /> : null;
  }

  return (
    <AnimatedKeyboardSpacer
      bottomOffset={bottomOffset}
      restingHeight={restingHeight}
      extraPadding={extraPadding}
    />
  );
}

export default KeyboardSpacer;
