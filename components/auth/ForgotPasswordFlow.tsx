import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Toast from "react-native-toast-message";
import { useTheme } from "../../context/ThemeContext";
import { authService } from "../../services/authService";
import { OtpInput } from "./OtpInput";

export interface ForgotPasswordFlowProps {
  identifier: string;
  onIdentifierChange: (val: string) => void;
  onStepChange: (step: 1 | 2 | 3, maskedEmail: string) => void;
  onError: (msg: string) => void;
  onEmailMissing: (msg: string) => void;
  onBackToSignIn: () => void;
  onResetComplete: () => void;
}

export function ForgotPasswordFlow({
  identifier,
  onIdentifierChange,
  onStepChange,
  onError,
  onEmailMissing,
  onBackToSignIn,
  onResetComplete,
}: ForgotPasswordFlowProps) {
  const { colors } = useTheme();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [otp, setOtp] = useState("");
  const [maskedEmail, setMaskedEmail] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmNewPassword, setShowConfirmNewPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  const otpInputRef = useRef<TextInput>(null);
  const confirmPasswordRef = useRef<TextInput>(null);
  const focusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedRef = useRef(true);
  const requestGenRef = useRef(0);

  const clearFocusTimer = () => {
    if (focusTimerRef.current) {
      clearTimeout(focusTimerRef.current);
      focusTimerRef.current = null;
    }
  };

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      requestGenRef.current += 1;
      clearFocusTimer();
    };
  }, []);

  useEffect(() => {
    clearFocusTimer();
    onStepChange(step, maskedEmail);
  }, [step, maskedEmail, onStepChange]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((prev) => prev - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const handleRequestOtp = async () => {
    if (loading) return;
    onError("");
    onEmailMissing("");
    const cleanId = identifier.trim();
    if (!cleanId) {
      const msg = "Please enter your Email Address or Student ID.";
      onError(msg);
      Toast.show({ type: "error", text1: "Validation Error", text2: msg });
      return;
    }

    const reqGen = ++requestGenRef.current;
    setLoading(true);
    try {
      const resData = await authService.requestForgotPasswordOtp(cleanId);
      if (!isMountedRef.current || reqGen !== requestGenRef.current) return;

      const masked = resData?.maskedEmail || resData?.maskedIdentifier || cleanId;
      setMaskedEmail(masked);
      setOtp("");
      setStep(2);
      setCooldown(30);

      Toast.show({
        type: "success",
        text1: "Reset OTP Sent!",
        text2: `A 6-digit password reset code has been sent to ${masked}.`,
      });

      clearFocusTimer();
      focusTimerRef.current = setTimeout(() => {
        focusTimerRef.current = null;
        if (isMountedRef.current) {
          otpInputRef.current?.focus();
        }
      }, 300);
    } catch (err: any) {
      if (!isMountedRef.current || reqGen !== requestGenRef.current) return;
      const msg = err?.message || "Failed to send password reset OTP.";
      if (err?.emailMissing) {
        onEmailMissing(msg);
      } else {
        onError(msg);
      }
      Toast.show({ type: "error", text1: "Request Failed", text2: msg });
    } finally {
      if (isMountedRef.current && reqGen === requestGenRef.current) {
        setLoading(false);
      }
    }
  };

  const handleVerifyOtp = async () => {
    if (loading) return;
    onError("");
    const cleanCode = otp.trim();
    if (cleanCode.length !== 6) {
      const msg = "Please enter the complete 6-digit OTP.";
      onError(msg);
      Toast.show({ type: "error", text1: "Validation Error", text2: msg });
      return;
    }

    const reqGen = ++requestGenRef.current;
    setLoading(true);
    try {
      const resData = await authService.verifyForgotPasswordOtp(identifier.trim(), cleanCode);
      if (!isMountedRef.current || reqGen !== requestGenRef.current) return;

      setResetToken(resData?.resetToken || "");
      setStep(3);
      Toast.show({
        type: "success",
        text1: "OTP Verified",
        text2: "Please enter your new password.",
      });
    } catch (err: any) {
      if (!isMountedRef.current || reqGen !== requestGenRef.current) return;
      const msg = err?.message || "Invalid or expired OTP.";
      onError(msg);
      Toast.show({ type: "error", text1: "Verification Failed", text2: msg });
    } finally {
      if (isMountedRef.current && reqGen === requestGenRef.current) {
        setLoading(false);
      }
    }
  };

  const handleResetSubmit = async () => {
    if (loading) return;
    onError("");

    if (!newPassword || newPassword.length < 6) {
      const msg = "New password must be at least 6 characters long.";
      onError(msg);
      Toast.show({ type: "error", text1: "Validation Error", text2: msg });
      return;
    }
    if (newPassword !== confirmNewPassword) {
      const msg = "New password and confirm password do not match.";
      onError(msg);
      Toast.show({ type: "error", text1: "Validation Error", text2: msg });
      return;
    }

    const reqGen = ++requestGenRef.current;
    setLoading(true);
    try {
      const res = await authService.resetPassword({
        resetToken,
        newPassword,
        confirmPassword: confirmNewPassword,
      });
      if (!isMountedRef.current || reqGen !== requestGenRef.current) return;

      Toast.show({
        type: "success",
        text1: "Password Reset Successful",
        text2: res?.message || "You can now sign in with your new password.",
      });

      onResetComplete();
    } catch (err: any) {
      if (!isMountedRef.current || reqGen !== requestGenRef.current) return;
      const msg = err?.message || "Failed to reset password.";
      onError(msg);
      Toast.show({ type: "error", text1: "Reset Failed", text2: msg });
    } finally {
      if (isMountedRef.current && reqGen === requestGenRef.current) {
        setLoading(false);
      }
    }
  };

  return (
    <View style={styles.formGroup}>
      {step === 1 && (
        <>
          <Text style={[styles.formLabel, { color: colors.textPrimary }]}>
            Email Address or Student ID
          </Text>
          <View
            style={[
              styles.inputWrapper,
              { backgroundColor: colors.inputBg, borderColor: colors.inputBorder },
            ]}
          >
            <Ionicons
              name="id-card-outline"
              size={20}
              color={colors.textMuted}
              style={styles.inputIcon}
            />
            <TextInput
              style={[styles.textInput, { color: colors.textPrimary }]}
              placeholder="e.g. Admission No. or Email"
              placeholderTextColor={colors.textMuted}
              value={identifier}
              onChangeText={onIdentifierChange}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="done"
              onSubmitEditing={() => {
                if (!loading) handleRequestOtp();
              }}
            />
          </View>

          <TouchableOpacity
            style={[styles.primaryBtn, { backgroundColor: colors.primary }, loading && styles.disabled]}
            onPress={handleRequestOtp}
            disabled={loading}
            activeOpacity={0.8}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <View style={styles.btnRow}>
                <Ionicons name="mail" size={18} color="#FFFFFF" style={{ marginRight: 6 }} />
                <Text style={styles.primaryBtnText}>Send Reset OTP</Text>
              </View>
            )}
          </TouchableOpacity>
        </>
      )}

      {step === 2 && (
        <>
          <OtpInput value={otp} onChange={setOtp} inputRef={otpInputRef} autoFocus />

          <View style={styles.actionsRow}>
            <TouchableOpacity
              disabled={loading}
              onPress={() => {
                requestGenRef.current += 1;
                clearFocusTimer();
                setStep(1);
                setOtp("");
                onError("");
              }}
              activeOpacity={0.7}
              style={[styles.linkBtn, loading && styles.disabled]}
            >
              <Ionicons name="pencil-outline" size={14} color={colors.textMuted} style={{ marginRight: 4 }} />
              <Text style={[styles.linkText, { color: colors.textMuted }]}>
                Change Email / Student ID
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              disabled={cooldown > 0 || loading}
              onPress={handleRequestOtp}
              activeOpacity={0.7}
              style={styles.linkBtn}
            >
              <Ionicons
                name="refresh-outline"
                size={14}
                color={cooldown > 0 ? colors.textMuted : colors.primary}
                style={{ marginRight: 4 }}
              />
              <Text
                style={[
                  styles.linkText,
                  { color: cooldown > 0 ? colors.textMuted : colors.primary, fontWeight: "700" },
                ]}
              >
                {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend OTP"}
              </Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={[
              styles.primaryBtn,
              { backgroundColor: colors.primary },
              (loading || otp.length !== 6) && styles.disabled,
            ]}
            onPress={handleVerifyOtp}
            disabled={loading || otp.length !== 6}
            activeOpacity={0.8}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <View style={styles.btnRow}>
                <Ionicons name="checkmark-circle" size={18} color="#FFFFFF" style={{ marginRight: 6 }} />
                <Text style={styles.primaryBtnText}>Verify OTP</Text>
              </View>
            )}
          </TouchableOpacity>
        </>
      )}

      {step === 3 && (
        <>
          <Text style={[styles.formLabel, { color: colors.textPrimary }]}>New Password</Text>
          <View
            style={[
              styles.inputWrapper,
              { backgroundColor: colors.inputBg, borderColor: colors.inputBorder },
            ]}
          >
            <Ionicons
              name="lock-closed-outline"
              size={20}
              color={colors.textMuted}
              style={styles.inputIcon}
            />
            <TextInput
              style={[styles.textInput, { color: colors.textPrimary }]}
              placeholder="Min. 6 characters"
              placeholderTextColor={colors.textMuted}
              value={newPassword}
              onChangeText={setNewPassword}
              secureTextEntry={!showNewPassword}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => confirmPasswordRef.current?.focus()}
            />
            <TouchableOpacity
              style={styles.eyeBtn}
              onPress={() => setShowNewPassword((v) => !v)}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons
                name={showNewPassword ? "eye-off-outline" : "eye-outline"}
                size={20}
                color={colors.textMuted}
              />
            </TouchableOpacity>
          </View>

          <Text style={[styles.formLabel, { color: colors.textPrimary, marginTop: 16 }]}>
            Confirm New Password
          </Text>
          <View
            style={[
              styles.inputWrapper,
              { backgroundColor: colors.inputBg, borderColor: colors.inputBorder },
            ]}
          >
            <Ionicons
              name="lock-closed-outline"
              size={20}
              color={colors.textMuted}
              style={styles.inputIcon}
            />
            <TextInput
              ref={confirmPasswordRef}
              style={[styles.textInput, { color: colors.textPrimary }]}
              placeholder="Re-enter new password"
              placeholderTextColor={colors.textMuted}
              value={confirmNewPassword}
              onChangeText={setConfirmNewPassword}
              secureTextEntry={!showConfirmNewPassword}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="done"
              onSubmitEditing={() => {
                if (!loading) handleResetSubmit();
              }}
            />
            <TouchableOpacity
              style={styles.eyeBtn}
              onPress={() => setShowConfirmNewPassword((v) => !v)}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons
                name={showConfirmNewPassword ? "eye-off-outline" : "eye-outline"}
                size={20}
                color={colors.textMuted}
              />
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={[styles.primaryBtn, { backgroundColor: colors.primary }, loading && styles.disabled]}
            onPress={handleResetSubmit}
            disabled={loading}
            activeOpacity={0.8}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <View style={styles.btnRow}>
                <Ionicons name="key-outline" size={18} color="#FFFFFF" style={{ marginRight: 6 }} />
                <Text style={styles.primaryBtnText}>Reset Password</Text>
              </View>
            )}
          </TouchableOpacity>
        </>
      )}

      <TouchableOpacity
        onPress={onBackToSignIn}
        disabled={loading}
        activeOpacity={0.7}
        style={[styles.linkBtn, { alignSelf: "center", marginTop: 18 }, loading && styles.disabled]}
      >
        <Ionicons name="arrow-back-outline" size={16} color={colors.primary} style={{ marginRight: 6 }} />
        <Text style={[styles.linkText, { color: colors.primary, fontSize: 13 }]}>Back to Sign In</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  formGroup: { width: "100%" },
  formLabel: { fontSize: 13, fontWeight: "600", marginBottom: 10 },
  inputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 52,
  },
  inputIcon: { marginRight: 10 },
  textInput: { flex: 1, fontSize: 14 },
  eyeBtn: { padding: 4 },
  primaryBtn: {
    height: 52,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
    marginTop: 22,
    elevation: 2,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  primaryBtnText: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  btnRow: { flexDirection: "row", alignItems: "center" },
  disabled: { opacity: 0.65 },
  actionsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 6,
  },
  linkBtn: { flexDirection: "row", alignItems: "center", paddingVertical: 4 },
  linkText: { fontSize: 12.5, fontWeight: "600" },
});

export default ForgotPasswordFlow;
