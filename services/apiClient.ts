import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";

let inMemoryToken: string | null = null;
let onUnauthorizedCallback: (() => void) | null = null;
let isHandling401 = false;
let isLoggingOut = false;

export const setAuthToken = (token: string | null): void => {
  inMemoryToken = token;
  if (token) {
    isHandling401 = false;
    isLoggingOut = false;
  }
};

export const setLoggingOut = (loggingOut: boolean): void => {
  isLoggingOut = loggingOut;
};

export const getAuthToken = (): string | null => {
  return inMemoryToken;
};

export const setOnUnauthorized = (cb: (() => void) | null): void => {
  onUnauthorizedCallback = cb;
};

const getHostFromExpo = (): string => {
  const hostUri =
    Constants.expoConfig?.hostUri ||
    (Constants as any)?.manifest2?.extra?.expoClient?.hostUri ||
    (Constants as any)?.manifest?.hostUri;
  return hostUri ? hostUri.split(":")[0] : "localhost";
};

const replaceLocalHost = (rawUrl: string, expoHost: string): string => {
  return rawUrl.replace(/localhost|127\.0\.0\.1/gi, expoHost).replace(/\/+$/, "");
};

export const getServerBaseUrl = (): string => {
  const expoHost = getHostFromExpo();
  const envServerUrl = process.env.EXPO_PUBLIC_SERVER_URL?.trim();
  if (envServerUrl) {
    return replaceLocalHost(envServerUrl, expoHost);
  }
  const envApiUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (envApiUrl) {
    return replaceLocalHost(envApiUrl, expoHost)
      .replace(/\/api\/v1\/?$/i, "")
      .replace(/\/+$/, "");
  }
  return "";
};

export const getBaseApiUrl = (): string => {
  const expoHost = getHostFromExpo();
  const envApiUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (envApiUrl) {
    return replaceLocalHost(envApiUrl, expoHost);
  }
  const serverBase = getServerBaseUrl();
  return serverBase ? `${serverBase}/api/v1` : "";
};

const appendAuthTokenIfProtected = (resolvedUrl: string): string => {
  if (!resolvedUrl || resolvedUrl.includes("token=") || !inMemoryToken) {
    return resolvedUrl;
  }
  const isProtectedUpload = resolvedUrl.includes("/upload/");
  const isProtectedLegacyAsset =
    resolvedUrl.includes("/vidya_assets/") && !resolvedUrl.includes("/vidya_assets/images/");
  if (!isProtectedUpload && !isProtectedLegacyAsset) {
    return resolvedUrl;
  }
  const cleanToken = inMemoryToken.replace(/^Bearer\s+/i, "");
  const sep = resolvedUrl.includes("?") ? "&" : "?";
  return `${resolvedUrl}${sep}token=${encodeURIComponent(cleanToken)}`;
};

const resolveMediaPath = (rawPath: string): string => {
  const base = getServerBaseUrl();
  const normalized = rawPath.trim().replace(/\\/g, "/");

  if (
    normalized.startsWith("http://") ||
    normalized.startsWith("https://") ||
    normalized.startsWith("data:") ||
    normalized.startsWith("file:")
  ) {
    let resolved = normalized;
    if (/https?:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2)(:\d+)?/i.test(resolved) && base) {
      resolved = resolved.replace(/https?:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2)(:\d+)?/i, base);
    }
    return appendAuthTokenIfProtected(resolved);
  }

  let clean = normalized.replace(/^public\//i, "").replace(/^\/+/, "");
  if (clean.startsWith("vidya_assets/") && !clean.startsWith("vidya_assets/images/")) {
    clean = `upload/${clean.slice("vidya_assets/".length)}`;
  } else if (!clean.startsWith("upload/") && !clean.startsWith("vidya_assets/")) {
    clean = `upload/${clean}`;
  }

  const resolvedUrl = base ? `${base}/${clean}` : `/${clean}`;
  return appendAuthTokenIfProtected(resolvedUrl);
};

/**
 * Resolve full Avatar URL from file path
 */
export const getAvatarUrl = (
  picture?: string | null,
  gender?: string | number | null
): string => {
  const base = getServerBaseUrl();
  const isFemale =
    Number(gender) === 2 ||
    String(gender).trim().toLowerCase() === "female" ||
    String(gender).trim().toLowerCase() === "f";
  const defaultAvatar = base
    ? isFemale
      ? `${base}/vidya_assets/images/female-user.png`
      : `${base}/vidya_assets/images/male-user.png`
    : "";

  if (!picture || typeof picture !== "string" || picture.trim() === "") {
    return defaultAvatar;
  }

  if (picture.includes("via.placeholder.com")) {
    return defaultAvatar;
  }

  return resolveMediaPath(picture);
};

/**
 * Check if picture string points to a real uploaded avatar
 */
export const hasValidAvatar = (picture?: string | null): boolean => {
  if (!picture || typeof picture !== "string") return false;
  const trimmed = picture.trim().toLowerCase();
  if (
    trimmed === "" ||
    trimmed === "null" ||
    trimmed === "undefined" ||
    trimmed.includes("placeholder") ||
    trimmed.includes("male-user.png") ||
    trimmed.includes("female-user.png")
  ) {
    return false;
  }
  return true;
};

/**
 * Generate avatar initials
 */
export const getNameInitials = (name?: string | null): string => {
  if (!name || typeof name !== "string") return "";
  const cleaned = name.trim().replace(/[^a-zA-Z0-9\s]/g, "");
  if (!cleaned) return "";

  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return (words[0][0] + words[words.length - 1][0]).toUpperCase();
  }
  if (words.length === 1 && words[0].length >= 2) {
    return words[0].slice(0, 2).toUpperCase();
  }
  return words[0]?.[0]?.toUpperCase() || "";
};

/**
 * Resolve full Document / Media URL (with JWT ?token= for protected /upload/* paths)
 */
export const getFileUrl = (filePath?: string | null): string => {
  if (!filePath || typeof filePath !== "string" || filePath.trim() === "") {
    return "";
  }
  return resolveMediaPath(filePath);
};

const NON_ADMIN_SUBSCRIPTION_PAUSED_MSG =
  "School portal services are temporarily paused. Please contact your School Administration.";
const NON_ADMIN_FEATURE_DISABLED_MSG =
  "This module is currently not enabled for your school. Please contact your School Administration.";
const NON_ADMIN_STORAGE_FULL_MSG =
  "School cloud storage capacity has been reached. Please contact your School Administration.";

const SUBSCRIPTION_LOCK_CODES = new Set([
  "SUBSCRIPTION_EXPIRED",
  "SUBSCRIPTION_SUSPENDED",
  "SUBSCRIPTION_PENDING_APPROVAL",
  "SUBSCRIPTION_REQUIRED",
]);

const FEATURE_LOCK_CODES = new Set([
  "FEATURE_NOT_IN_PLAN",
  "FEATURE_NOT_INCLUDED",
]);

const isPublicAuthEndpoint = (endpoint: string): boolean => {
  const lower = endpoint.toLowerCase();
  return (
    lower.includes("/auth/login") ||
    lower.includes("/auth/studentlogin") ||
    lower.includes("passcode") ||
    lower.includes("/auth/request-otp") ||
    lower.includes("/auth/verify-otp") ||
    lower.includes("/forgot-password")
  );
};

/**
 * Format user-friendly error messages
 */
export const cleanErrorMessage = (
  msg: any,
  fallback = "An unexpected error occurred. Please try again."
): string => {
  if (!msg) return fallback;
  if (typeof msg !== "string") return String(msg);

  const text = msg.trim();

  if (text.includes("Request failed with status 402") || text.includes("status code 402")) {
    return NON_ADMIN_SUBSCRIPTION_PAUSED_MSG;
  }

  if (
    text.toLowerCase().includes("upgrade your") ||
    text.toLowerCase().includes("not included in your")
  ) {
    return NON_ADMIN_FEATURE_DISABLED_MSG;
  }

  if (
    text.includes("Unexpected token") ||
    text.includes("JSON at position") ||
    text.includes("unparseable response")
  ) {
    return "The server returned an unexpected response. Please check your connection and try again.";
  }

  if (
    text === "Network request failed" ||
    text === "Failed to fetch" ||
    text === "Network Error" ||
    text.includes("Network Error") ||
    text.includes("ERR_NETWORK") ||
    text.includes("ECONNREFUSED")
  ) {
    return "Unable to connect to the server. Please check your internet connection.";
  }

  if (text.includes("timeout") || text.includes("timed out") || text.includes("ECONNABORTED")) {
    return "The request timed out. Please check your internet connection and try again.";
  }

  if (/^(failed|error|failed!|error!|something went wrong|an error occurred)$/i.test(text)) {
    return fallback;
  }

  return text;
};

/**
 * Universal apiFetch with automatic token injection, caller AbortSignal support, and full-request timeout
 */
export const apiFetch = async (
  endpoint: string,
  options: RequestInit = {},
  timeoutMs = 15000
): Promise<{
  success: boolean;
  message?: string;
  data?: any;
  errors?: any;
  error?: string;
  status: number;
  aborted?: boolean;
}> => {
  const base = getBaseApiUrl();
  if (!endpoint.startsWith("http") && !base) {
    const msg = "Server URL is not configured. Please check your app environment configuration.";
    console.warn("[apiFetch] Missing EXPO_PUBLIC_API_URL / EXPO_PUBLIC_SERVER_URL.");
    return { success: false, message: msg, error: msg, status: 0 };
  }
  const cleanEndpoint = endpoint.startsWith("http")
    ? endpoint
    : `${base}${endpoint.startsWith("/") ? endpoint : `/${endpoint}`}`;

  const publicAuth = isPublicAuthEndpoint(endpoint);

  let token = publicAuth ? null : inMemoryToken;
  if (!publicAuth && !token && !isLoggingOut) {
    try {
      const storedToken = await AsyncStorage.getItem("@student_token");
      if (storedToken && !isLoggingOut) {
        token = storedToken;
        inMemoryToken = token;
      }
    } catch {
      // ignore
    }
  }

  const isFormData = options.body instanceof FormData;

  const headers: Record<string, string> = {
    Accept: "application/json",
    ...(isFormData ? {} : { "Content-Type": "application/json" }),
    ...(options.headers as Record<string, string>),
  };

  if (token && !headers.Authorization && !headers.authorization) {
    headers.Authorization = token.startsWith("Bearer ") ? token : `Bearer ${token}`;
  }

  const controller = new AbortController();
  const externalSignal = options.signal;
  let abortedByCaller = false;
  const onExternalAbort = () => {
    abortedByCaller = true;
    controller.abort();
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      return { success: false, message: "Request cancelled", error: "Request cancelled", status: 0, aborted: true };
    }
    externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }

  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(cleanEndpoint, {
      ...options,
      headers,
      signal: controller.signal,
    });

    const rawText = await response.text();
    let json: any = null;
    if (rawText) {
      try {
        json = JSON.parse(rawText);
      } catch {
        // Only attempt substring parse if content doesn't look like HTML
        if (!/^\s*<!doctype|^\s*<html/i.test(rawText)) {
          const firstBrace = rawText.indexOf("{");
          const lastBrace = rawText.lastIndexOf("}");
          if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
            try {
              json = JSON.parse(rawText.substring(firstBrace, lastBrace + 1));
            } catch {}
          }
        }
      }
    }

    if (response.status === 401 && !publicAuth && !isHandling401) {
      isHandling401 = true;
      inMemoryToken = null;
      await AsyncStorage.multiRemove(["@student_token", "@student_user"]).catch(() => {});
      if (onUnauthorizedCallback) {
        onUnauthorizedCallback();
      }
      setTimeout(() => {
        isHandling401 = false;
      }, 3000);
    }

    const explicitFailure = json?.success === false || json?.status === false;
    const isSuccess = response.ok && !explicitFailure;
    const message =
      json?.message || (response.ok ? "Success" : `Request failed with status ${response.status}`);
    const data = json?.data !== undefined ? json.data : json;
    const errors = json?.errors;
    const errCode = json?.errors?.code || json?.code || null;

    if (!isSuccess) {
      let errMsg = cleanErrorMessage(message);
      if (response.status === 402 || (errCode && SUBSCRIPTION_LOCK_CODES.has(String(errCode)))) {
        errMsg = NON_ADMIN_SUBSCRIPTION_PAUSED_MSG;
      } else if (errCode && FEATURE_LOCK_CODES.has(String(errCode))) {
        errMsg = NON_ADMIN_FEATURE_DISABLED_MSG;
      } else if (errCode === "STORAGE_QUOTA_EXCEEDED") {
        errMsg = NON_ADMIN_STORAGE_FULL_MSG;
      }
      return {
        success: false,
        message: errMsg,
        error: errMsg,
        data,
        errors,
        status: response.status,
      };
    }

    return {
      success: true,
      message,
      data,
      errors,
      status: response.status,
    };
  } catch (error: any) {
    if (error?.name === "AbortError") {
      if (abortedByCaller || externalSignal?.aborted) {
        return {
          success: false,
          message: "Request cancelled",
          error: "Request cancelled",
          status: 0,
          aborted: true,
        };
      }
      const msg = "Request timed out. Please check your internet connection.";
      return { success: false, message: msg, error: msg, status: 408 };
    }
    const msg = cleanErrorMessage(error?.message);
    return { success: false, message: msg, error: msg, status: 0 };
  } finally {
    clearTimeout(timeoutId);
    if (externalSignal) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
  }
};

export default apiFetch;
