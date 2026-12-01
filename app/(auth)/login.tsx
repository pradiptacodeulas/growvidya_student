import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  Image,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import Toast from "react-native-toast-message";
import { useTheme } from "../../context/ThemeContext";
import { useAuth } from "../../context/AuthContext";
import { OtpInput } from "../../components/auth/OtpInput";
import { ForgotPasswordFlow } from "../../components/auth/ForgotPasswordFlow";
import { KeyboardSpacer } from "../../components/common/KeyboardSpacer";

export default function LoginScreen() {
  const { colors, isDark } = useTheme();
  const { login, requestPasscode, loginWithPasscode } = useAuth();

  const [authMethod, setAuthMethod] = useState<"passcode" | "password">("passcode");
  const [step, setStep] = useState<1 | 2>(1);
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [passcode, setPasscode] = useState("");
  const [maskedIdentifier, setMaskedIdentifier] = useState("");
  const [requestingPasscode, setRequestingPasscode] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  const [forgotMode, setForgotMode] = useState(false);
  const [forgotStep, setForgotStep] = useState<1 | 2 | 3>(1);
  const [forgotMaskedEmail, setForgotMaskedEmail] = useState("");

  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [emailMissingWarning, setEmailMissingWarning] = useState("");

  const passcodeInputRef = useRef<TextInput>(null);
  const passwordInputRef = useRef<TextInput>(null);
  const focusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedRef = useRef(true);
  const requestGenRef = useRef(0);

  const clearFocusTimer = useCallback(() => {
    if (focusTimerRef.current) {
      clearTimeout(focusTimerRef.current);
      focusTimerRef.current = null;
    }
  }, []);

  const invalidateInFlight = useCallback(() => {
    requestGenRef.current += 1;
    clearFocusTimer();
    setLoading(false);
    setRequestingPasscode(false);
  }, [clearFocusTimer]);

  const logoSource = isDark
    ? require("../../assets/images/logo_dark.png")
    : require("../../assets/images/logo_light.png");

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      requestGenRef.current += 1;
      clearFocusTimer();
    };
  }, [clearFocusTimer]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown((prev) => prev - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  const handleForgotStepChange = useCallback((nextStep: 1 | 2 | 3, masked: string) => {
    setForgotStep(nextStep);
    setForgotMaskedEmail(masked);
  }, []);

  const handleRequestPasscode = async () => {
    if (requestingPasscode) return;
    setErrorMessage("");
    setEmailMissingWarning("");
    const cleanId = identifier.trim();
    if (!cleanId) {
      const msg = "Please enter your Email Address or Student ID.";
      setErrorMessage(msg);
      Toast.show({ type: "error", text1: "Validation Error", text2: msg });
      return;
    }

    const reqGen = ++requestGenRef.current;
    setRequestingPasscode(true);
    try {
      const resData = await requestPasscode(cleanId);
      if (!isMountedRef.current || reqGen !== requestGenRef.current) return;

      const masked = resData?.maskedEmail || resData?.maskedIdentifier || cleanId;
      setMaskedIdentifier(masked);
      setPasscode("");
      setStep(2);
      setResendCooldown(30);

      Toast.show({
        type: "success",
        text1: "6-Digit OTP Sent!",
        text2: `A 6-digit verification code has been sent to ${masked}.`,
      });

      clearFocusTimer();
      focusTimerRef.current = setTimeout(() => {
        focusTimerRef.current = null;
        if (isMountedRef.current) {
          passcodeInputRef.current?.focus();
        }
      }, 300);
    } catch (err: any) {
      if (!isMountedRef.current || reqGen !== requestGenRef.current) return;
      const msg = err?.message || "Failed to send OTP. Please check your details.";
      if (err?.emailMissing) {
        setEmailMissingWarning(msg);
      } else {
        setErrorMessage(msg);
      }
      Toast.show({ type: "error", text1: "Request Failed", text2: msg });
    } finally {
      if (isMountedRef.current && reqGen === requestGenRef.current) {
        setRequestingPasscode(false);
      }
    }
  };

  const handleVerifyPasscode = async () => {
    if (loading) return;
    setErrorMessage("");
    const cleanCode = passcode.trim();
    if (cleanCode.length !== 6) {
      const msg = "Please enter the full 6-digit OTP.";
      setErrorMessage(msg);
      Toast.show({ type: "error", text1: "Validation Error", text2: msg });
      return;
    }

    const reqGen = ++requestGenRef.current;
    setLoading(true);
    try {
      await loginWithPasscode(identifier.trim(), cleanCode);
      if (!isMountedRef.current || reqGen !== requestGenRef.current) return;

      setIdentifier("");
      setPasscode("");
      setPassword("");
      setStep(1);
      Toast.show({
        type: "success",
        text1: "Welcome Back!",
        text2: "Signed in successfully.",
      });
    } catch (err: any) {
      if (!isMountedRef.current || reqGen !== requestGenRef.current) return;
      const msg = err?.message || "Invalid or expired 6-digit OTP. Please try again.";
      setErrorMessage(msg);
      Toast.show({ type: "error", text1: "Verification Failed", text2: msg });
    } finally {
      if (isMountedRef.current && reqGen === requestGenRef.current) {
        setLoading(false);
      }
    }
  };

  const handlePasswordLogin = async () => {
    if (loading) return;
    setErrorMessage("");
    setEmailMissingWarning("");
    const cleanId = identifier.trim();
    if (!cleanId) {
      const msg = "Please enter your Email Address or Student ID.";
      setErrorMessage(msg);
      Toast.show({ type: "error", text1: "Validation Error", text2: msg });
      return;
    }
    if (!password) {
      const msg = "Please enter your Password.";
      setErrorMessage(msg);
      Toast.show({ type: "error", text1: "Validation Error", text2: msg });
      return;
    }

    const reqGen = ++requestGenRef.current;
    setLoading(true);
    try {
      await login(cleanId, password);
      if (!isMountedRef.current || reqGen !== requestGenRef.current) return;

      setIdentifier("");
      setPassword("");
      setPasscode("");
      Toast.show({
        type: "success",
        text1: "Welcome Back!",
        text2: "Signed in successfully.",
      });
    } catch (err: any) {
      if (!isMountedRef.current || reqGen !== requestGenRef.current) return;
      const msg = err?.message || "Invalid credentials or account inactive.";
      setErrorMessage(msg);
      Toast.show({ type: "error", text1: "Login Failed", text2: msg });
    } finally {
      if (isMountedRef.current && reqGen === requestGenRef.current) {
        setLoading(false);
      }
    }
  };

  const handleSwitchToPasswordFromWarning = () => {
    invalidateInFlight();
    setForgotMode(false);
    setForgotStep(1);
    setAuthMethod("password");
    setStep(1);
    setPasscode("");
    setErrorMessage("");
    setEmailMissingWarning("");
  };

  const isOtpInputView =
    (!forgotMode && authMethod === "passcode" && step === 2) ||
    (forgotMode && forgotStep === 2);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.mainContent}>
            {!isOtpInputView && (
              <View style={styles.logoContainer}>
                <Image source={logoSource} style={styles.logoImage} resizeMode="contain" />
              </View>
            )}

            <View style={styles.headerTextSection}>
              <Text
                style={[
                  styles.titleText,
                  { color: colors.textPrimary, marginBottom: isOtpInputView ? 8 : 0 },
                ]}
              >
                {forgotMode
                  ? forgotStep === 1
                    ? "Forgot Password"
                    : forgotStep === 2
                    ? "Enter 6-Digit OTP"
                    : "Set New Password"
                  : authMethod === "passcode" && step === 2
                  ? "Enter 6-Digit OTP"
                  : "Student Sign In"}
              </Text>
              {isOtpInputView && (
                <Text style={[styles.subtitleText, { color: colors.textSecondary }]}>
                  {`We sent a 6-digit verification code to ${
                    (forgotMode ? forgotMaskedEmail : maskedIdentifier) || identifier
                  }`}
                </Text>
              )}
            </View>

            {!forgotMode && !isOtpInputView && (
              <View
                style={[
                  styles.authMethodTabs,
                  { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                ]}
              >
                <TouchableOpacity
                  style={[
                    styles.authMethodTab,
                    authMethod === "passcode" && { backgroundColor: colors.primary },
                  ]}
                  onPress={() => {
                    invalidateInFlight();
                    setAuthMethod("passcode");
                    setStep(1);
                    setPasscode("");
                    setErrorMessage("");
                    setEmailMissingWarning("");
                  }}
                  activeOpacity={0.8}
                >
                  <Ionicons
                    name="key-outline"
                    size={16}
                    color={authMethod === "passcode" ? "#FFFFFF" : colors.textMuted}
                  />
                  <Text
                    style={[
                      styles.authMethodTabText,
                      { color: authMethod === "passcode" ? "#FFFFFF" : colors.textMuted },
                    ]}
                  >
                    OTP
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.authMethodTab,
                    authMethod === "password" && { backgroundColor: colors.primary },
                  ]}
                  onPress={() => {
                    invalidateInFlight();
                    setAuthMethod("password");
                    setStep(1);
                    setErrorMessage("");
                    setEmailMissingWarning("");
                  }}
                  activeOpacity={0.8}
                >
                  <Ionicons
                    name="lock-closed-outline"
                    size={16}
                    color={authMethod === "password" ? "#FFFFFF" : colors.textMuted}
                  />
                  <Text
                    style={[
                      styles.authMethodTabText,
                      { color: authMethod === "password" ? "#FFFFFF" : colors.textMuted },
                    ]}
                  >
                    Password
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {!!emailMissingWarning && (
              <View
                style={[
                  styles.warningBox,
                  {
                    backgroundColor: isDark ? "#451A03" : "#FEF3C7",
                    borderColor: isDark ? "#78350F" : "#FDE68A",
                  },
                ]}
              >
                <View style={styles.warningHeaderRow}>
                  <Ionicons name="warning-outline" size={20} color="#D97706" />
                  <Text style={[styles.warningText, { color: isDark ? "#FDE68A" : "#92400E" }]}>
                    {emailMissingWarning}
                  </Text>
                </View>
                <TouchableOpacity
                  style={[
                    styles.warningSwitchBtn,
                    { backgroundColor: isDark ? "#78350F" : "#D97706" },
                  ]}
                  onPress={handleSwitchToPasswordFromWarning}
                  activeOpacity={0.8}
                >
                  <Ionicons name="lock-closed-outline" size={15} color="#FFFFFF" />
                  <Text style={styles.warningSwitchBtnText}>
                    Sign In with Student ID & Password
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {!!errorMessage && (
              <View style={[styles.errorBox, { backgroundColor: isDark ? "#7F1D1D" : "#FEE2E2" }]}>
                <Ionicons name="alert-circle-outline" size={20} color="#EF4444" />
                <Text style={[styles.errorText, { color: isDark ? "#FCA5A5" : "#991B1B" }]}>
                  {errorMessage}
                </Text>
              </View>
            )}

            {forgotMode ? (
              <ForgotPasswordFlow
                identifier={identifier}
                onIdentifierChange={setIdentifier}
                onStepChange={handleForgotStepChange}
                onError={setErrorMessage}
                onEmailMissing={setEmailMissingWarning}
                onBackToSignIn={() => {
                  setForgotMode(false);
                  setForgotStep(1);
                  setErrorMessage("");
                  setEmailMissingWarning("");
                }}
                onResetComplete={() => {
                  setForgotMode(false);
                  setForgotStep(1);
                  setPassword("");
                  setAuthMethod("password");
                  setErrorMessage("");
                }}
              />
            ) : authMethod === "passcode" ? (
              step === 1 ? (
                <View style={styles.formGroup}>
                  <Text style={[styles.formLabel, { color: colors.textPrimary }]}>
                    Email Address or Student ID
                  </Text>
                  <View
                    style={[
                      styles.inputIconWrapper,
                      { backgroundColor: colors.inputBg, borderColor: colors.inputBorder },
                    ]}
                  >
                    <Ionicons
                      name="id-card-outline"
                      size={20}
                      color={colors.textMuted}
                      style={styles.inputAddonIcon}
                    />
                    <TextInput
                      style={[styles.textInput, { color: colors.textPrimary }]}
                      placeholder="e.g. Admission No. or Email"
                      placeholderTextColor={colors.textMuted}
                      value={identifier}
                      onChangeText={setIdentifier}
                      autoCapitalize="none"
                      autoCorrect={false}
                      returnKeyType="done"
                      onSubmitEditing={() => {
                        if (!requestingPasscode) handleRequestPasscode();
                      }}
                    />
                  </View>

                  <TouchableOpacity
                    style={[
                      styles.loginButton,
                      { backgroundColor: colors.primary },
                      requestingPasscode && styles.disabledBtn,
                    ]}
                    onPress={handleRequestPasscode}
                    disabled={requestingPasscode}
                    activeOpacity={0.8}
                  >
                    {requestingPasscode ? (
                      <ActivityIndicator color="#ffffff" size="small" />
                    ) : (
                      <View style={styles.btnRow}>
                        <Ionicons name="key" size={18} color="#FFFFFF" style={{ marginRight: 6 }} />
                        <Text style={styles.loginButtonText}>Send 6-Digit OTP</Text>
                      </View>
                    )}
                  </TouchableOpacity>
                </View>
              ) : (
                <View style={styles.formGroup}>
                  <OtpInput
                    value={passcode}
                    onChange={setPasscode}
                    inputRef={passcodeInputRef}
                    autoFocus={step === 2}
                  />

                  <View style={styles.passcodeActionsRow}>
                    <TouchableOpacity
                      onPress={() => {
                        invalidateInFlight();
                        setStep(1);
                        setPasscode("");
                        setErrorMessage("");
                      }}
                      activeOpacity={0.7}
                      style={styles.actionLinkBtn}
                    >
                      <Ionicons
                        name="pencil-outline"
                        size={14}
                        color={colors.textMuted}
                        style={{ marginRight: 4 }}
                      />
                      <Text style={[styles.actionLinkText, { color: colors.textMuted }]}>
                        Change Email / Student ID
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      disabled={resendCooldown > 0 || requestingPasscode}
                      onPress={handleRequestPasscode}
                      activeOpacity={0.7}
                      style={styles.actionLinkBtn}
                    >
                      <Ionicons
                        name="refresh-outline"
                        size={14}
                        color={resendCooldown > 0 ? colors.textMuted : colors.primary}
                        style={{ marginRight: 4 }}
                      />
                      <Text
                        style={[
                          styles.actionLinkText,
                          {
                            color: resendCooldown > 0 ? colors.textMuted : colors.primary,
                            fontWeight: "700",
                          },
                        ]}
                      >
                        {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : "Resend OTP"}
                      </Text>
                    </TouchableOpacity>
                  </View>

                  <TouchableOpacity
                    style={[
                      styles.loginButton,
                      { backgroundColor: colors.primary },
                      (loading || passcode.length !== 6) && styles.disabledBtn,
                    ]}
                    onPress={handleVerifyPasscode}
                    disabled={loading || passcode.length !== 6}
                    activeOpacity={0.8}
                  >
                    {loading ? (
                      <ActivityIndicator color="#ffffff" size="small" />
                    ) : (
                      <View style={styles.btnRow}>
                        <Ionicons
                          name="checkmark-circle"
                          size={18}
                          color="#FFFFFF"
                          style={{ marginRight: 6 }}
                        />
                        <Text style={styles.loginButtonText}>Verify & Sign In</Text>
                      </View>
                    )}
                  </TouchableOpacity>
                </View>
              )
            ) : (
              <View style={styles.formGroup}>
                <Text style={[styles.formLabel, { color: colors.textPrimary }]}>
                  Email Address or Student ID
                </Text>
                <View
                  style={[
                    styles.inputIconWrapper,
                    { backgroundColor: colors.inputBg, borderColor: colors.inputBorder },
                  ]}
                >
                  <Ionicons
                    name="id-card-outline"
                    size={20}
                    color={colors.textMuted}
                    style={styles.inputAddonIcon}
                  />
                  <TextInput
                    style={[styles.textInput, { color: colors.textPrimary }]}
                    placeholder="e.g. Admission No. or Email"
                    placeholderTextColor={colors.textMuted}
                    value={identifier}
                    onChangeText={setIdentifier}
                    autoCapitalize="none"
                    autoCorrect={false}
                    returnKeyType="next"
                    submitBehavior="submit"
                    onSubmitEditing={() => passwordInputRef.current?.focus()}
                  />
                </View>

                <View style={styles.passwordLabelRow}>
                  <Text style={[styles.formLabel, { color: colors.textPrimary, marginBottom: 0 }]}>
                    Password
                  </Text>
                  <TouchableOpacity
                    onPress={() => {
                      invalidateInFlight();
                      setForgotMode(true);
                      setForgotStep(1);
                      setErrorMessage("");
                      setEmailMissingWarning("");
                    }}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.forgotPassText, { color: colors.primary }]}>
                      Forgot Password?
                    </Text>
                  </TouchableOpacity>
                </View>

                <View
                  style={[
                    styles.inputIconWrapper,
                    { backgroundColor: colors.inputBg, borderColor: colors.inputBorder },
                  ]}
                >
                  <Ionicons
                    name="lock-closed-outline"
                    size={20}
                    color={colors.textMuted}
                    style={styles.inputAddonIcon}
                  />
                  <TextInput
                    ref={passwordInputRef}
                    style={[styles.textInput, { color: colors.textPrimary }]}
                    placeholder="Enter Password"
                    placeholderTextColor={colors.textMuted}
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                    autoCorrect={false}
                    returnKeyType="done"
                    onSubmitEditing={() => {
                      if (!loading) handlePasswordLogin();
                    }}
                  />
                  <TouchableOpacity
                    style={styles.eyeIconContainer}
                    onPress={() => setShowPassword((v) => !v)}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  >
                    <Ionicons
                      name={showPassword ? "eye-off-outline" : "eye-outline"}
                      size={20}
                      color={colors.textMuted}
                    />
                  </TouchableOpacity>
                </View>

                <TouchableOpacity
                  style={[
                    styles.loginButton,
                    { backgroundColor: colors.primary, marginTop: 22 },
                    loading && styles.disabledBtn,
                  ]}
                  onPress={handlePasswordLogin}
                  disabled={loading}
                  activeOpacity={0.8}
                >
                  {loading ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={styles.loginButtonText}>Sign In with Password</Text>
                  )}
                </TouchableOpacity>
              </View>
            )}

            <View style={styles.footerSection}>
              <Text style={[styles.footerText, { color: colors.textMuted }]}>
                Need help accessing your portal? Contact your school administration office.
              </Text>
            </View>
          </View>
        </ScrollView>
        <KeyboardSpacer insideBottomSafeArea />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 24,
    paddingVertical: 24,
  },
  mainContent: { width: "100%" },
  logoContainer: { alignItems: "center", marginBottom: 28 },
  logoImage: { width: 250, height: 72 },
  headerTextSection: { alignItems: "center", marginBottom: 24 },
  titleText: { fontSize: 24, fontWeight: "700", marginBottom: 8 },
  subtitleText: {
    fontSize: 13.5,
    textAlign: "center",
    lineHeight: 20,
    paddingHorizontal: 10,
  },
  authMethodTabs: {
    flexDirection: "row",
    borderRadius: 14,
    borderWidth: 1,
    padding: 4,
    marginBottom: 26,
  },
  authMethodTab: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 11,
    borderRadius: 10,
    gap: 6,
  },
  authMethodTabText: { fontSize: 13, fontWeight: "700" },
  warningBox: {
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    gap: 12,
    marginBottom: 18,
  },
  warningHeaderRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  warningText: { flex: 1, fontSize: 13, lineHeight: 18, fontWeight: "500" },
  warningSwitchBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
    gap: 6,
  },
  warningSwitchBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    borderRadius: 12,
    gap: 8,
    marginBottom: 20,
  },
  errorText: { flex: 1, fontSize: 13 },
  formGroup: { width: "100%" },
  formLabel: { fontSize: 13, fontWeight: "600", marginBottom: 10 },
  passwordLabelRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 20,
    marginBottom: 10,
  },
  inputIconWrapper: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 52,
  },
  inputAddonIcon: { marginRight: 10 },
  textInput: { flex: 1, fontSize: 14 },
  eyeIconContainer: { padding: 4 },
  forgotPassText: { fontSize: 13, fontWeight: "600" },
  loginButton: {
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
  loginButtonText: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  btnRow: { flexDirection: "row", alignItems: "center" },
  disabledBtn: { opacity: 0.65 },
  passcodeActionsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 6,
  },
  actionLinkBtn: { flexDirection: "row", alignItems: "center", paddingVertical: 4 },
  actionLinkText: { fontSize: 12.5, fontWeight: "600" },
  footerSection: { marginTop: 32, alignItems: "center" },
  footerText: { fontSize: 12, textAlign: "center", lineHeight: 18 },
});
