import { useEffect } from "react";
import { Keyboard, Platform } from "react-native";
import { KeyboardState, useAnimatedKeyboard, useSharedValue } from "react-native-reanimated";

/**
 * Shared animated keyboard tracker that guards against stale Reanimated
 * KeyboardState.OPEN values reported on screen mount before any real keyboard
 * show event has fired.
 */
export function useSafeAnimatedKeyboard() {
  const keyboard = useAnimatedKeyboard();
  const ignoreStaleOpen = useSharedValue(!Keyboard.isVisible());

  useEffect(() => {
    // Re-sync in case Keyboard.isVisible() settles immediately after mount
    if (Keyboard.isVisible()) {
      ignoreStaleOpen.value = false;
    }

    const showEvent = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";

    const showSub = Keyboard.addListener(showEvent, () => {
      ignoreStaleOpen.value = false;
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      ignoreStaleOpen.value = false;
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [ignoreStaleOpen]);

  return { keyboard, ignoreStaleOpen, KeyboardState };
}
