import { ModalTextInput as TextInput } from "@/components/ModalDraft";
import { pageSideInset } from "@/lib/screen-insets";
import { router } from "expo-router";
import { pendingMeetingDestination } from "@/lib/meeting-link-return";
import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import ScreenSafeArea from "@/components/ScreenSafeArea";

import AmberButton from "@/components/AmberButton";
import { VNDRLY_LOGO_SQUARE } from "@/lib/vndrly-brand-assets";
import { useColors } from "@/hooks/useColors";
import { login } from "@/lib/api";
import { GATE_HOME } from "@/lib/gate-release";
import { peekGateHandoffDestination } from "@/lib/gate-handoff-return";
import { translateApiError } from "@/lib/apiErrors";
import {
  authenticateWithBiometrics,
  clearBiometricCredentials,
  getBiometricCapability,
  getBiometricCredentials,
  isBiometricLoginEnabled,
  saveBiometricCredentials,
  type BiometricCapability,
} from "@/lib/biometrics";

export default function LoginScreen() {
  const colors = useColors();
  const { t, i18n } = useTranslation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [capability, setCapability] = useState<BiometricCapability | null>(
    null,
  );
  const [biometricEnabled, setBiometricEnabled] = useState(false);
  const autoPromptedRef = useRef(false);
  const formReady = email.trim().length > 0 && password.length > 0;

  const performLogin = async (
    emailVal: string,
    passwordVal: string,
    options: { offerEnable?: boolean; fromBiometric?: boolean } = {},
  ) => {
    setLoginError(null);
    setBusy(true);
    try {
      // Capture before login publishes auth changes to the root router.
      const handoffDestination = peekGateHandoffDestination();
      const user = await login(emailVal.trim(), passwordVal);
      const landingRoute = user.mustChangePassword
        ? "/gate-password"
        : user.role === "guest"
          ? "/visitor-checkin"
          : (pendingMeetingDestination() ?? handoffDestination ?? GATE_HOME);
      if (
        !user.mustChangePassword &&
        options.offerEnable &&
        capability?.available &&
        capability.enrolled &&
        !biometricEnabled
      ) {
        Alert.alert(
          t("login.biometricEnableTitle", { label: capability.label }),
          t("login.biometricEnableBody", { label: capability.label }),
          [
            {
              text: t("login.notNow"),
              style: "cancel",
              onPress: () => router.replace(landingRoute as never),
            },
            {
              text: t("login.enable"),
              onPress: async () => {
                await saveBiometricCredentials(emailVal.trim(), passwordVal);
                router.replace(landingRoute as never);
              },
            },
          ],
        );
      } else {
        router.replace(landingRoute as never);
      }
    } catch (e: unknown) {
      const message = translateApiError(e, t);
      setLoginError(message);
      // If the saved biometric credentials no longer work (password
      // rotated, account deactivated, server-side session_version bump,
      // etc.), wipe them so the auto-prompt doesn't fire again on the
      // next mount and trap the user in a Face ID / passcode loop.
      // The user can re-enable biometric login after a successful
      // manual sign-in via the offerEnable prompt above.
      if (options.fromBiometric) {
        await clearBiometricCredentials();
        setBiometricEnabled(false);
      }
      if (Platform.OS !== "web") {
        Alert.alert(t("login.loginFailed"), message);
      }
    } finally {
      setBusy(false);
    }
  };

  const onSubmit = async () => {
    if (!email || !password) return;
    await performLogin(email, password, { offerEnable: true });
  };

  const onBiometricPress = async () => {
    if (!capability?.available || !capability.enrolled) return;
    const creds = await getBiometricCredentials();
    if (!creds) return;
    const ok = await authenticateWithBiometrics(
      t("login.signInWith", { label: capability.label }),
    );
    if (!ok) return;
    await performLogin(creds.email, creds.password, { fromBiometric: true });
  };

  // On mount: detect biometrics, auto-prompt if enabled and credentials saved
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const cap = await getBiometricCapability();
      const enabled = await isBiometricLoginEnabled();
      const creds = enabled ? await getBiometricCredentials() : null;
      if (cancelled) return;
      setCapability(cap);
      setBiometricEnabled(enabled && !!creds);
      if (
        !autoPromptedRef.current &&
        enabled &&
        creds &&
        cap.available &&
        cap.enrolled &&
        Platform.OS !== "web"
      ) {
        autoPromptedRef.current = true;
        const ok = await authenticateWithBiometrics(
          t("login.signInWith", { label: cap.label }),
        );
        if (!cancelled && ok) {
          await performLogin(creds.email, creds.password, {
            fromBiometric: true,
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const showBiometricButton =
    !!capability?.available &&
    capability.enrolled &&
    biometricEnabled &&
    Platform.OS !== "web";

  return (
    <ScreenSafeArea style={styles.flex}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.container}
          keyboardShouldPersistTaps="handled"
        >
          {/* Signed-out language switcher mirrors the web login screen
              (artifacts/vndrly/src/components/language-toggle.tsx). Pinned
              to the top-right so Spanish-speaking field employees and
              testers can switch between EN and ES before signing in;
              the choice persists via AsyncStorage in lib/i18n.ts. */}
          <View style={styles.topBar}>
            <Image
              source={VNDRLY_LOGO_SQUARE}
              style={styles.topBarLogo}
              resizeMode="contain"
              accessibilityLabel="VNDRLY"
            />

          </View>

          <View style={styles.brand}>
            <Image
              source={VNDRLY_LOGO_SQUARE}
              style={styles.logoImage}
              resizeMode="contain"
              accessibilityLabel="VNDRLY"
            />
            <Text style={[styles.title, { color: colors.foreground }]}>
              VNDRLY
            </Text>
            <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>
              {t("login.title")}
            </Text>
          </View>

          <View style={styles.form}>
            <Text style={[styles.label, { color: colors.foreground }]}>
              {t("login.emailLabel")}
            </Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              placeholder={t("login.emailPlaceholder")}
              placeholderTextColor={colors.mutedForeground}
              style={[
                styles.input,
                {
                  borderColor: colors.border,
                  color: colors.foreground,
                  backgroundColor: colors.card,
                },
              ]}
            />

            <Text
              style={[
                styles.label,
                { color: colors.foreground, marginTop: 12 },
              ]}
            >
              {t("login.passwordLabel")}
            </Text>
            <TextInput
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              placeholder={t("login.passwordPlaceholder")}
              placeholderTextColor={colors.mutedForeground}
              style={[
                styles.input,
                {
                  borderColor: colors.border,
                  color: colors.foreground,
                  backgroundColor: colors.card,
                },
              ]}
            />

            {loginError && (
              <Text
                accessibilityRole="alert"
                accessibilityLiveRegion="polite"
                style={[styles.loginError, { color: colors.destructive }]}
              >
                {loginError}
              </Text>
            )}

            {/* Primary CTA - canonical TogglePill colored state at rest
                (solid brand fill + 50% white top-half gloss + black/10
                hairline border + white drop-shadow text) so it reads as
                an action, not a form-not-ready chip. The form-not-ready
                signal is the standard `disabled` 50% opacity dim — no
                more `inactive` grey-sprite lock, which on mobile (no
                hover) made the CTA look like a permanently-grey pill. */}
            <AmberButton
              onPress={onSubmit}
              loading={busy}
              disabled={busy || !formReady}
              height={38}
              style={styles.button}
              textStyle={styles.buttonText}
            >
              {t("login.signIn")}
            </AmberButton>

            {showBiometricButton && (
              <>
                <TouchableOpacity
                  onPress={onBiometricPress}
                  disabled={busy}
                  style={[
                    styles.biometricButton,
                    {
                      borderColor: colors.primary,
                      opacity: busy ? 0.7 : 1,
                    },
                  ]}
                >
                  <Text
                    style={[styles.biometricText, { color: colors.primary }]}
                  >
                    {t("login.signInWith", { label: capability?.label ?? "" })}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={async () => {
                    await clearBiometricCredentials();
                    setBiometricEnabled(false);
                  }}
                  style={styles.linkButton}
                >
                  <Text
                    style={[styles.linkText, { color: colors.mutedForeground }]}
                  >
                    {t("login.forget", { label: capability?.label ?? "" })}
                  </Text>
                </TouchableOpacity>
              </>
            )}

            <Text style={[styles.helper, { color: colors.mutedForeground }]}>
              {t("login.fieldEmployeesNote")}
            </Text>

            <View
              style={[styles.divider, { backgroundColor: colors.border }]}
            />
            <AmberButton
              onPress={() => router.push("/guest-login")}
              disabled={busy}
              height={38}
              style={styles.button}
              textStyle={styles.buttonText}
              testID="button-continue-as-visitor"
            >
              {t("visitor.continueAsVisitor")}
            </AmberButton>
            <TouchableOpacity
              onPress={() => router.push("/guest-login")}
              disabled={busy}
              style={styles.linkButton}
              testID="button-gate-checkin"
            >
              <Text style={[styles.linkText, { color: colors.primary }]}>
                {t("visitor.gateCheckIn")}
              </Text>
            </TouchableOpacity>

            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                justifyContent: "center",
                alignItems: "center",
                columnGap: 8,
              }}
            >
              <TouchableOpacity
                onPress={() =>
                  void Linking.openURL("https://vndrly.ai/legal/eula")
                }
                disabled={busy}
                style={styles.linkButton}
                testID="link-platform-eula"
                accessibilityLabel={t("login.eulaLink")}
              >
                <Text
                  style={[
                    styles.linkText,
                    { color: colors.mutedForeground, fontSize: 12 },
                  ]}
                >
                  EULA
                </Text>
              </TouchableOpacity>
              <Text style={{ color: colors.mutedForeground }}>·</Text>
              <TouchableOpacity
                onPress={() =>
                  void Linking.openURL(
                    `https://vndrly.ai${i18n.language.startsWith("es") ? "/es" : ""}/legal/privacy/`,
                  )
                }
                disabled={busy}
                style={styles.linkButton}
                testID="link-privacy-policy"
              >
                <Text
                  style={[
                    styles.linkText,
                    { color: colors.mutedForeground, fontSize: 12 },
                  ]}
                >
                  {t("login.privacyPolicyLink")}
                </Text>
              </TouchableOpacity>
              <Text style={{ color: colors.mutedForeground }}>·</Text>
              <TouchableOpacity
                onPress={() =>
                  void Linking.openURL(
                    `https://vndrly.ai${i18n.language.startsWith("es") ? "/es" : ""}/legal/terms/`,
                  )
                }
                disabled={busy}
                style={styles.linkButton}
                testID="link-terms-conditions"
              >
                <Text
                  style={[
                    styles.linkText,
                    { color: colors.mutedForeground, fontSize: 12 },
                  ]}
                >
                  {t("login.termsConditionsLink")}
                </Text>
              </TouchableOpacity>
              <Text style={{ color: colors.mutedForeground }}>·</Text>
            <TouchableOpacity
              onPress={() =>
                void Linking.openURL(
                  `https://vndrly.ai${i18n.language.startsWith("es") ? "/es" : ""}/legal/sms-enrollment-policy/`,
                )
              }
              disabled={busy}
              style={styles.linkButton}
              testID="link-sms-enrollment-policy"
            >
              <Text
                style={[styles.linkText, { color: colors.mutedForeground, fontSize: 12 }]}
              >
                {t("login.smsEnrollmentLink")}
              </Text>
            </TouchableOpacity>
            </View>

            {/* Demo password reset button intentionally removed — passwords
                are managed via the DEMO_PASSWORD_OVERRIDE secret on the API
                server so the dev/prod databases stay in sync and never
                revert to the legacy `vndrly123` demo password. */}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenSafeArea>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { flexGrow: 1, padding: 24, paddingHorizontal: pageSideInset(24), justifyContent: "center" },
  languageToggleRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    marginBottom: 16,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 16,
  },
  topBarLogo: {
    width: 36,
    height: 36,
  },
  brand: { alignItems: "center", marginBottom: 32 },
  logoImage: {
    width: 96,
    height: 96,
    marginBottom: 16,
  },
  title: { fontFamily: "Inter_700Bold", fontSize: 28, letterSpacing: 2 },
  subtitle: { fontFamily: "Inter_400Regular", fontSize: 14, marginTop: 4 },
  form: { width: "100%" },
  loginError: {
    marginTop: 12,
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    lineHeight: 20,
  },
  label: { fontFamily: "Inter_500Medium", fontSize: 13, marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: "Inter_400Regular",
    fontSize: 16,
  },
  // Layout-only style for the two AmberButton CTAs ("Sign in to
  // Portal", "Continue as Visitor"). The pill shape, gloss, and
  // colored background come from TogglePillButton's sliced sprite
  // chrome — do NOT add `borderRadius` or `backgroundColor` here
  // or it will fight the sprite and produce a square-ish flat
  // rectangle behind the pill. Just spacing.
  button: {
    marginTop: 20,
  },
  buttonText: { fontFamily: "Inter_600SemiBold", fontSize: 16 },
  buttonTextInactive: { color: "#d1d5db" },
  biometricButton: {
    marginTop: 12,
    height: 50,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "transparent",
  },
  biometricText: { fontFamily: "Inter_600SemiBold", fontSize: 15 },
  linkButton: { marginTop: 10, alignItems: "center" },
  linkText: {
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    lineHeight: 17,
    maxWidth: 300,
    textAlign: "center",
  },
  divider: { height: 1, marginVertical: 16, opacity: 0.5 },
  helper: {
    marginTop: 16,
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    textAlign: "center",
    lineHeight: 18,
  },
});
