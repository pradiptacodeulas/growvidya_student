import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Toast from "react-native-toast-message";
import { useTheme } from "../../context/ThemeContext";

export type DialogVariant = "default" | "danger" | "warning" | "success" | "info";

export interface DialogButton {
  text: string;
  style?: "default" | "cancel" | "destructive";
  onPress?: () => void | Promise<void>;
}

export interface ShowDialogOptions {
  title: string;
  message?: string;
  variant?: DialogVariant;
  icon?: keyof typeof Ionicons.glyphMap;
  buttons?: DialogButton[];
  cancelable?: boolean;
  keepOpenWhilePending?: boolean;
}

export interface ConfirmDialogOptions {
  title: string;
  message?: string;
  confirmText?: string;
  cancelText?: string;
  destructive?: boolean;
  variant?: DialogVariant;
  icon?: keyof typeof Ionicons.glyphMap;
  keepOpenWhilePending?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel?: () => void;
}

type DialogListener = (options: ShowDialogOptions | null) => void;

const listeners = new Set<DialogListener>();

const emitDialog = (options: ShowDialogOptions | null) => {
  listeners.forEach((listener) => listener(options));
};

export const appDialog = {
  show: (options: ShowDialogOptions) => {
    emitDialog(options);
  },

  hide: () => {
    emitDialog(null);
  },

  alert: (
    title: string,
    message?: string,
    buttons?: DialogButton[],
    options?: {
      cancelable?: boolean;
      variant?: DialogVariant;
      icon?: keyof typeof Ionicons.glyphMap;
      keepOpenWhilePending?: boolean;
    }
  ) => {
    emitDialog({
      title,
      message,
      buttons: buttons && buttons.length > 0 ? buttons : [{ text: "OK", style: "default" }],
      cancelable: options?.cancelable ?? true,
      variant: options?.variant,
      icon: options?.icon,
      keepOpenWhilePending: options?.keepOpenWhilePending ?? false,
    });
  },

  confirm: (options: ConfirmDialogOptions) => {
    emitDialog({
      title: options.title,
      message: options.message,
      variant: options.variant ?? (options.destructive ? "danger" : "default"),
      icon: options.icon,
      cancelable: true,
      keepOpenWhilePending: options.keepOpenWhilePending ?? false,
      buttons: [
        {
          text: options.cancelText || "Cancel",
          style: "cancel",
          onPress: options.onCancel,
        },
        {
          text: options.confirmText || "Confirm",
          style: options.destructive ? "destructive" : "default",
          onPress: options.onConfirm,
        },
      ],
    });
  },
};

const inferVisuals = (
  options: ShowDialogOptions,
  primaryColor: string,
  primaryLight: string,
  isDark: boolean
): { icon: keyof typeof Ionicons.glyphMap; color: string; bg: string } => {
  const lowerTitle = (options.title || "").toLowerCase();
  const hasDestructive = Boolean(options.buttons?.some((b) => b.style === "destructive"));
  const isConfirm = (options.buttons?.length ?? 0) >= 2;

  let variant: DialogVariant = options.variant || "default";
  if (!options.variant) {
    if (
      hasDestructive ||
      /error|failed|denied|invalid|locked|cannot/i.test(lowerTitle)
    ) {
      variant = "danger";
    } else if (/success|complete|updated|submitted|saved/i.test(lowerTitle)) {
      variant = "success";
    } else if (/warning|notice|incomplete|missing|large/i.test(lowerTitle)) {
      variant = "warning";
    } else {
      variant = "info";
    }
  }

  let icon: keyof typeof Ionicons.glyphMap = options.icon || "information-circle-outline";
  if (!options.icon) {
    if (/logout|log out|sign out/i.test(lowerTitle)) {
      icon = "log-out-outline";
    } else if (/delete|remove/i.test(lowerTitle)) {
      icon = "trash-outline";
    } else if (variant === "danger") {
      icon = "alert-circle-outline";
    } else if (variant === "success") {
      icon = "checkmark-circle-outline";
    } else if (variant === "warning") {
      icon = "warning-outline";
    } else if (isConfirm) {
      icon = "help-circle-outline";
    }
  }

  switch (variant) {
    case "danger":
      return {
        icon,
        color: isDark ? "#F87171" : "#EF4444",
        bg: isDark ? "rgba(239, 68, 68, 0.16)" : "#FEE2E2",
      };
    case "warning":
      return {
        icon,
        color: isDark ? "#FBBF24" : "#D97706",
        bg: isDark ? "rgba(245, 158, 11, 0.16)" : "#FEF3C7",
      };
    case "success":
      return {
        icon,
        color: isDark ? "#34D399" : "#059669",
        bg: isDark ? "rgba(16, 185, 129, 0.16)" : "#D1FAE5",
      };
    case "info":
    case "default":
    default:
      return {
        icon,
        color: primaryColor,
        bg: primaryLight,
      };
  }
};

export function AppDialogHost() {
  const { colors, isDark } = useTheme();
  const [dialog, setDialog] = useState<ShowDialogOptions | null>(null);
  const [pendingIndex, setPendingIndex] = useState<number | null>(null);
  const activeDialogIdRef = useRef(0);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    const listener: DialogListener = (next) => {
      activeDialogIdRef.current += 1;
      setPendingIndex(null);
      setDialog(next);
    };
    listeners.add(listener);
    return () => {
      isMountedRef.current = false;
      listeners.delete(listener);
    };
  }, []);

  if (!dialog) return null;

  const buttons: DialogButton[] =
    dialog.buttons && dialog.buttons.length > 0
      ? dialog.buttons
      : [{ text: "OK", style: "default" }];

  const isCancelable = dialog.cancelable !== false && pendingIndex === null;
  const visuals = inferVisuals(dialog, colors.primary, colors.primaryLight, isDark);

  const runCallbackSafely = (fn?: () => void | Promise<void>) => {
    if (!fn) return;
    try {
      const result = fn();
      if (result && typeof (result as Promise<void>).catch === "function") {
        (result as Promise<void>).catch((err: any) => {
          console.warn("[AppDialog callback failed]:", err);
          Toast.show({
            type: "error",
            text1: "Action Failed",
            text2: err?.message || "Something went wrong. Please try again.",
          });
        });
      }
    } catch (err: any) {
      console.warn("[AppDialog callback failed]:", err);
      Toast.show({
        type: "error",
        text1: "Action Failed",
        text2: err?.message || "Something went wrong. Please try again.",
      });
    }
  };

  const handleClose = () => {
    if (!isCancelable) return;
    const cancelBtn = buttons.find((b) => b.style === "cancel");
    activeDialogIdRef.current += 1;
    setDialog(null);
    runCallbackSafely(cancelBtn?.onPress);
  };

  const handleButtonPress = async (btn: DialogButton, idx: number) => {
    if (pendingIndex !== null) return;

    const thisId = activeDialogIdRef.current;

    if (dialog.keepOpenWhilePending && btn.style !== "cancel" && btn.onPress) {
      try {
        setPendingIndex(idx);
        await btn.onPress();
      } catch (err: any) {
        console.warn("[AppDialog action failed]:", err);
        Toast.show({
          type: "error",
          text1: "Action Failed",
          text2: err?.message || "Something went wrong. Please try again.",
        });
      } finally {
        if (isMountedRef.current && activeDialogIdRef.current === thisId) {
          setPendingIndex(null);
          setDialog(null);
        }
      }
      return;
    }

    activeDialogIdRef.current += 1;
    setDialog(null);
    runCallbackSafely(btn.onPress);
  };

  const isStacked = buttons.length > 2;

  return (
    <Modal
      visible={Boolean(dialog)}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={handleClose}
    >
      <Pressable style={styles.overlay} onPress={handleClose}>
        <Pressable
          style={[
            styles.card,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
            },
          ]}
          onPress={(e) => e.stopPropagation()}
        >
          <View style={[styles.iconCircle, { backgroundColor: visuals.bg }]}>
            <Ionicons name={visuals.icon} size={26} color={visuals.color} />
          </View>

          <Text style={[styles.title, { color: colors.textPrimary }]}>{dialog.title}</Text>

          {!!dialog.message && (
            <Text style={[styles.message, { color: colors.textSecondary }]}>{dialog.message}</Text>
          )}

          <View style={[styles.actions, isStacked && styles.actionsStacked]}>
            {buttons.map((btn, idx) => {
              const isCancel = btn.style === "cancel";
              const isDestructive = btn.style === "destructive";
              const isLoading = pendingIndex === idx;

              const bgColor = isCancel
                ? colors.surfaceSubtle
                : isDestructive
                ? "#EF4444"
                : colors.primary;

              const textColor = isCancel ? colors.textPrimary : "#FFFFFF";

              return (
                <TouchableOpacity
                  key={`${btn.text}-${idx}`}
                  style={[
                    styles.button,
                    !isStacked && styles.buttonFlex,
                    {
                      backgroundColor: bgColor,
                      borderColor: isCancel ? colors.border : bgColor,
                      borderWidth: isCancel ? 1 : 0,
                      opacity: pendingIndex !== null && !isLoading ? 0.6 : 1,
                    },
                  ]}
                  onPress={() => handleButtonPress(btn, idx)}
                  disabled={pendingIndex !== null}
                  activeOpacity={0.75}
                >
                  {isLoading ? (
                    <ActivityIndicator size="small" color={textColor} />
                  ) : (
                    <Text style={[styles.buttonText, { color: textColor }]} numberOfLines={1}>
                      {btn.text}
                    </Text>
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
  },
  card: {
    width: "100%",
    maxWidth: 340,
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 18,
    alignItems: "center",
    elevation: 10,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 14,
  },
  iconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 14,
  },
  title: {
    fontSize: 17,
    fontWeight: "700",
    textAlign: "center",
    marginBottom: 6,
  },
  message: {
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: "center",
    marginBottom: 20,
  },
  actions: {
    flexDirection: "row",
    width: "100%",
    gap: 10,
  },
  actionsStacked: {
    flexDirection: "column",
  },
  button: {
    height: 44,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 14,
  },
  buttonFlex: {
    flex: 1,
  },
  buttonText: {
    fontSize: 14,
    fontWeight: "700",
  },
});

export default AppDialogHost;
