import React, { useRef } from "react";
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useTheme } from "../../context/ThemeContext";

export interface OtpInputProps {
  value: string;
  onChange: (digits: string) => void;
  inputRef?: React.RefObject<TextInput | null>;
  autoFocus?: boolean;
  length?: number;
}

export function OtpInput({
  value,
  onChange,
  inputRef,
  autoFocus = false,
  length = 6,
}: OtpInputProps) {
  const { colors } = useTheme();
  const internalRef = useRef<TextInput>(null);
  const resolvedRef = inputRef ?? internalRef;
  const digits = value.split("");

  return (
    <TouchableOpacity
      style={styles.container}
      activeOpacity={1}
      onPress={() => resolvedRef.current?.focus()}
    >
      {Array.from({ length }).map((_, index) => {
        const digit = digits[index] || "";
        const isCurrent = value.length === index || (value.length === length && index === length - 1);
        return (
          <View
            key={index}
            style={[
              styles.digitBox,
              {
                backgroundColor: colors.inputBg,
                borderColor: isCurrent || digit ? colors.primary : colors.border,
              },
            ]}
          >
            <Text
              style={[
                styles.digitText,
                { color: digit ? colors.textPrimary : colors.textMuted },
              ]}
            >
              {digit || "•"}
            </Text>
          </View>
        );
      })}

      <TextInput
        ref={resolvedRef}
        style={styles.hiddenInput}
        value={value}
        onChangeText={(text) => onChange(text.replace(/[^0-9]/g, "").slice(0, length))}
        keyboardType="number-pad"
        maxLength={length}
        autoFocus={autoFocus}
        caretHidden
        textContentType="oneTimeCode"
        autoComplete="sms-otp"
      />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginVertical: 10,
    position: "relative",
  },
  digitBox: {
    flex: 1,
    height: 54,
    marginHorizontal: 4,
    borderRadius: 12,
    borderWidth: 1.5,
    justifyContent: "center",
    alignItems: "center",
  },
  digitText: {
    fontSize: 21,
    fontWeight: "700",
  },
  hiddenInput: {
    position: "absolute",
    width: "100%",
    height: "100%",
    opacity: 0,
  },
});

export default OtpInput;
