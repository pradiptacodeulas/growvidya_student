import React, {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  BackHandler,
  LayoutChangeEvent,
  StyleProp,
  StyleSheet,
  useWindowDimensions,
  View,
  ViewStyle,
} from "react-native";
import Animated, {
  useAnimatedReaction,
  useAnimatedStyle,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  BottomSheetBackdrop,
  BottomSheetBackdropProps,
  BottomSheetModal,
  BottomSheetScrollView,
  BottomSheetView,
  useBottomSheetInternal,
} from "@gorhom/bottom-sheet";
import { useTheme } from "../../context/ThemeContext";
import { useSafeAnimatedKeyboard } from "../../hooks/useSafeKeyboardHeight";

interface SlotStore<T> {
  value: T;
  listeners: Set<() => void>;
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => T;
}

function useSlotStore<T>(value: T): SlotStore<T> {
  const storeRef = useRef<SlotStore<T> | null>(null);
  if (!storeRef.current) {
    const store: SlotStore<T> = {
      value,
      listeners: new Set(),
      subscribe: (listener) => {
        store.listeners.add(listener);
        return () => {
          store.listeners.delete(listener);
        };
      },
      getSnapshot: () => store.value,
    };
    storeRef.current = store;
  }

  useLayoutEffect(() => {
    const store = storeRef.current;
    if (!store) return;
    if (store.value !== value) {
      store.value = value;
      store.listeners.forEach((listener) => listener());
    }
  }, [value]);

  return storeRef.current;
}

interface HandleSlotValue {
  header?: React.ReactNode;
  surfaceColor: string;
  borderColor: string;
}

interface FooterSlotValue {
  footer?: React.ReactNode;
  surfaceColor: string;
  borderColor: string;
  bottomInset: number;
  onFooterHeightChange: (height: number) => void;
}

const StableSheetHandle = memo(function StableSheetHandle({
  store,
}: {
  store: SlotStore<HandleSlotValue>;
}) {
  const { header, surfaceColor, borderColor } = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getSnapshot
  );

  return (
    <View style={[styles.handleContainer, { backgroundColor: surfaceColor }]}>
      <View style={[styles.handlePill, { backgroundColor: borderColor }]} />
      {header}
    </View>
  );
});

const StableSheetFooter = memo(function StableSheetFooter({
  store,
}: {
  store: SlotStore<FooterSlotValue>;
}) {
  const { footer, surfaceColor, borderColor, bottomInset, onFooterHeightChange } =
    useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);

  const { animatedLayoutState, animatedPosition } = useBottomSheetInternal();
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

  useEffect(() => {
    if (!footer) {
      onFooterHeightChange(0);
      animatedLayoutState.modify((state) => {
        "worklet";
        state.footerHeight = 0;
        return state;
      });
    }
  }, [footer, animatedLayoutState, onFooterHeightChange]);

  useEffect(() => {
    return () => {
      onFooterHeightChange(0);
      animatedLayoutState.modify((state) => {
        "worklet";
        state.footerHeight = 0;
        return state;
      });
    };
  }, [animatedLayoutState, onFooterHeightChange]);

  const handleLayout = useCallback(
    ({
      nativeEvent: {
        layout: { height },
      },
    }: LayoutChangeEvent) => {
      onFooterHeightChange(height);
      animatedLayoutState.modify((state) => {
        "worklet";
        state.footerHeight = height;
        return state;
      });
    },
    [animatedLayoutState, onFooterHeightChange]
  );

  const containerAnimatedStyle = useAnimatedStyle(() => {
    const { handleHeight, footerHeight, containerHeight } = animatedLayoutState.get();
    if (containerHeight <= 0 || handleHeight < 0 || footerHeight <= 0) {
      return {
        opacity: 0,
        transform: [{ translateY: 0 }],
      };
    }

    const position = animatedPosition.get();
    const rawKbHeight =
      ignoreStaleOpen.value && keyboard.state.value === KeyboardState.OPEN
        ? 0
        : keyboard.height.value;
    const kbHeight = Math.max(0, rawKbHeight);
    const effectiveBottom = Math.max(bottomInset, kbHeight);
    const translateY = Math.max(
      0,
      containerHeight - position - handleHeight - footerHeight - effectiveBottom
    );

    return {
      opacity: 1,
      transform: [{ translateY }],
    };
  }, [animatedLayoutState, animatedPosition, keyboard, ignoreStaleOpen, bottomInset]);

  if (!footer) return null;

  return (
    <Animated.View
      onLayout={handleLayout}
      style={[styles.footerOuter, containerAnimatedStyle]}
    >
      <View
        style={[
          styles.footerContainer,
          {
            backgroundColor: surfaceColor,
            borderTopColor: borderColor,
          },
        ]}
      >
        {footer}
      </View>
      {bottomInset > 0 && (
        <View
          pointerEvents="none"
          style={[
            styles.footerSkirt,
            {
              height: bottomInset + 4,
              backgroundColor: surfaceColor,
            },
          ]}
        />
      )}
    </Animated.View>
  );
});

export interface AppBottomSheetProps {
  visible: boolean;
  onClose: () => void;
  /** Fixed header rendered inside the drag-handle area above the sheet body. */
  header?: React.ReactNode;
  /** Optional sticky footer pinned to the bottom of the sheet (glides smoothly above keyboard). */
  footer?: React.ReactNode;
  /** Whether the body uses BottomSheetScrollView (true) or BottomSheetView (false). */
  scrollable?: boolean;
  /** Maximum height as a fraction of window height (default 0.85). */
  maxHeightRatio?: number;
  /** Allow dismissing via header drag, backdrop tap, or Android back button. */
  enableDismiss?: boolean;
  /** Keyboard handling mode for sheets containing BottomSheetTextInput. */
  keyboardBehavior?: "interactive" | "extend" | "fillParent";
  /** Optional style override for the inner content container. */
  contentContainerStyle?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

export function AppBottomSheet({
  visible,
  onClose,
  header,
  footer,
  scrollable = true,
  maxHeightRatio = 0.85,
  enableDismiss = true,
  keyboardBehavior = "interactive",
  contentContainerStyle,
  children,
}: AppBottomSheetProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();

  const modalRef = useRef<BottomSheetModal>(null);
  const isOpenRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [footerHeight, setFooterHeight] = useState(0);

  const handleFooterHeightChange = useCallback((height: number) => {
    setFooterHeight((prev) => (prev === height ? prev : height));
  }, []);

  const handleSlotValue = useMemo<HandleSlotValue>(
    () => ({
      header,
      surfaceColor: colors.surface,
      borderColor: colors.border,
    }),
    [header, colors.surface, colors.border]
  );

  const footerSlotValue = useMemo<FooterSlotValue>(
    () => ({
      footer,
      surfaceColor: colors.surface,
      borderColor: colors.border,
      bottomInset: insets.bottom,
      onFooterHeightChange: handleFooterHeightChange,
    }),
    [footer, colors.surface, colors.border, insets.bottom, handleFooterHeightChange]
  );

  const handleStore = useSlotStore(handleSlotValue);
  const footerStore = useSlotStore(footerSlotValue);

  useEffect(() => {
    if (visible && !isOpenRef.current) {
      if (modalRef.current) {
        isOpenRef.current = true;
        modalRef.current.present();
      }
    } else if (!visible && isOpenRef.current) {
      isOpenRef.current = false;
      modalRef.current?.dismiss();
    }
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (enableDismiss) {
        modalRef.current?.dismiss();
      }
      return true;
    });
    return () => sub.remove();
  }, [visible, enableDismiss]);

  const handleDismiss = useCallback(() => {
    const wasOpen = isOpenRef.current;
    isOpenRef.current = false;
    if (wasOpen) {
      onCloseRef.current();
    }
  }, []);

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        disappearsOnIndex={-1}
        appearsOnIndex={0}
        opacity={0.55}
        pressBehavior={enableDismiss ? "close" : "none"}
      />
    ),
    [enableDismiss]
  );

  // Permanent component references so @gorhom/bottom-sheet never unmounts/remounts slots
  const renderHandle = useCallback(
    () => <StableSheetHandle store={handleStore} />,
    [handleStore]
  );

  const renderFooter = useCallback(
    () => <StableSheetFooter store={footerStore} />,
    [footerStore]
  );

  const bottomPadding = Math.max(insets.bottom, 20);
  const hasFooter = Boolean(footer);

  return (
    <BottomSheetModal
      ref={modalRef}
      enablePanDownToClose={enableDismiss}
      enableHandlePanningGesture={enableDismiss}
      enableContentPanningGesture={false}
      enableDynamicSizing
      topInset={insets.top}
      maxDynamicContentSize={Math.round(windowHeight * maxHeightRatio)}
      keyboardBehavior={keyboardBehavior}
      keyboardBlurBehavior="restore"
      android_keyboardInputMode="adjustPan"
      backdropComponent={renderBackdrop}
      handleComponent={renderHandle}
      footerComponent={hasFooter ? renderFooter : undefined}
      onDismiss={handleDismiss}
      backgroundStyle={[styles.background, { backgroundColor: colors.surface }]}
    >
      {scrollable ? (
        <BottomSheetScrollView
          enableFooterMarginAdjustment={hasFooter}
          contentContainerStyle={StyleSheet.flatten([
            styles.scrollContent,
            { paddingBottom: hasFooter ? 16 : bottomPadding },
            contentContainerStyle,
          ])}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {children}
          {hasFooter && insets.bottom > 0 && (
            <View style={{ height: insets.bottom }} />
          )}
        </BottomSheetScrollView>
      ) : (
        <BottomSheetView
          style={[
            styles.staticContent,
            { paddingBottom: hasFooter ? footerHeight + bottomPadding : bottomPadding },
            contentContainerStyle,
          ]}
        >
          {children}
        </BottomSheetView>
      )}
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  background: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
  handleContainer: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 10,
  },
  handlePill: {
    width: 40,
    height: 4,
    borderRadius: 2,
    alignSelf: "center",
    marginBottom: 12,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 6,
  },
  staticContent: {
    paddingHorizontal: 20,
    paddingTop: 6,
  },
  footerOuter: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 9999,
  },
  footerContainer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 12,
  },
  footerSkirt: {
    position: "absolute",
    left: 0,
    right: 0,
    top: "100%",
  },
});

export default AppBottomSheet;
