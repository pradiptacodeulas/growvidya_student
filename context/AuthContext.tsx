import React, { createContext, useContext, useState, useEffect, useCallback, useRef, useMemo } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { authService, StudentUserData } from "../services/authService";
import { setAuthToken, setLoggingOut, setOnUnauthorized } from "../services/apiClient";
import { connectSocket, disconnectSocket } from "../services/socket.service";
import {
  registerForPushNotificationsAsync,
  unregisterPushToken,
} from "../services/notification.service";
import { clearDownloadRegistryCache } from "../utils/fileUtils";

const USER_STORAGE_KEY = "@student_user";
const TOKEN_STORAGE_KEY = "@student_token";

interface AuthContextType {
  user: StudentUserData | null;
  token: string | null;
  isLoading: boolean;
  isAuthenticating: boolean;
  login: (admissionNumber: string, password: string) => Promise<StudentUserData>;
  requestPasscode: (identifier: string) => Promise<any>;
  loginWithPasscode: (identifier: string, passcode: string) => Promise<StudentUserData>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<StudentUserData | null>;
  updateUser: (partial: Partial<StudentUserData>) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<StudentUserData | null>(null);
  const [token, setToken] = useState<string | null>(null);
  // isLoading strictly tracks initial boot hydration so login attempts NEVER unmount the Navigator
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isAuthenticating, setIsAuthenticating] = useState<boolean>(false);
  const isLoggingOutRef = useRef<boolean>(false);
  const authGenRef = useRef<number>(0);
  const userRef = useRef<StudentUserData | null>(null);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    setOnUnauthorized(() => {
      authGenRef.current += 1;
      setLoggingOut(true);
      unregisterPushToken().catch(() => {});
      disconnectSocket();
      clearDownloadRegistryCache();
      setAuthToken(null);
      userRef.current = null;
      setUser(null);
      setToken(null);
      setLoggingOut(false);
    });
    return () => setOnUnauthorized(null);
  }, []);

  // Load persisted user & token from AsyncStorage on app boot, then silently verify via /me
  useEffect(() => {
    let isMounted = true;
    const bootGen = authGenRef.current;

    const loadStoredAuth = async () => {
      try {
        const storedUserJson = await AsyncStorage.getItem(USER_STORAGE_KEY);
        const storedToken = await AsyncStorage.getItem(TOKEN_STORAGE_KEY);

        if (storedUserJson && storedToken && isMounted && bootGen === authGenRef.current) {
          let parsedUser: StudentUserData;
          try {
            parsedUser = JSON.parse(storedUserJson);
          } catch {
            // Corrupted JSON in storage — wipe cleanly so user can log in fresh
            await AsyncStorage.multiRemove([USER_STORAGE_KEY, TOKEN_STORAGE_KEY]).catch(() => {});
            return;
          }

          setAuthToken(storedToken);
          userRef.current = parsedUser;
          setUser(parsedUser);
          setToken(storedToken);

          connectSocket(storedToken).catch(() => {});
          registerForPushNotificationsAsync().catch(() => {});

          // Background session verification & fresh student profile sync
          authService
            .getMe()
            .then(async (fresh) => {
              if (!isMounted || !fresh || bootGen !== authGenRef.current) return;
              const merged = { ...(userRef.current || parsedUser), ...fresh };
              userRef.current = merged;
              setUser(merged);
              await AsyncStorage.setItem(USER_STORAGE_KEY, JSON.stringify(merged)).catch(() => {});
            })
            .catch(() => {});
        }
      } catch (e) {
        console.warn("Failed to load stored auth data:", e);
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    loadStoredAuth();
    return () => {
      isMounted = false;
    };
  }, []);

  const completeLogin = useCallback(async (userData: StudentUserData, authToken: string) => {
    authGenRef.current += 1;
    setLoggingOut(false);
    await AsyncStorage.setItem(USER_STORAGE_KEY, JSON.stringify(userData));
    await AsyncStorage.setItem(TOKEN_STORAGE_KEY, authToken);

    setAuthToken(authToken);
    userRef.current = userData;
    setUser(userData);
    setToken(authToken);

    connectSocket(authToken).catch(() => {});
    registerForPushNotificationsAsync().catch(() => {});
  }, []);

  const login = useCallback(
    async (admission_number: string, password: string): Promise<StudentUserData> => {
      setIsAuthenticating(true);
      try {
        const response = await authService.login({ admission_number, password });

        if (response.success && response.data) {
          const userData = response.data.student;
          const authToken = response.data.token;
          await completeLogin(userData, authToken);
          return userData;
        } else {
          throw new Error(response.message || "Login failed");
        }
      } finally {
        setIsAuthenticating(false);
      }
    },
    [completeLogin]
  );

  const requestPasscode = useCallback(async (identifier: string): Promise<any> => {
    return await authService.requestPasscode(identifier);
  }, []);

  const loginWithPasscode = useCallback(
    async (identifier: string, passcode: string): Promise<StudentUserData> => {
      setIsAuthenticating(true);
      try {
        const response = await authService.verifyPasscode(identifier, passcode);

        if (response.success && response.data) {
          const userData = response.data.student;
          const authToken = response.data.token;
          await completeLogin(userData, authToken);
          return userData;
        } else {
          throw new Error(response.message || "Passcode verification failed");
        }
      } finally {
        setIsAuthenticating(false);
      }
    },
    [completeLogin]
  );

  const logout = useCallback(async (): Promise<void> => {
    if (isLoggingOutRef.current) return;
    isLoggingOutRef.current = true;
    authGenRef.current += 1;

    let timerId: ReturnType<typeof setTimeout> | null = null;
    try {
      const timeoutCap = new Promise<void>((resolve) => {
        timerId = setTimeout(resolve, 3000);
      });
      // Unregister push token FIRST while inMemoryToken is still intact, then notify server logout
      await Promise.race([
        (async () => {
          await unregisterPushToken().catch(() => {});
          await authService.logout().catch(() => {});
        })(),
        timeoutCap,
      ]);
    } catch {
      // ignore
    } finally {
      if (timerId) clearTimeout(timerId);
      setLoggingOut(true);
      disconnectSocket();
      setAuthToken(null);
      await AsyncStorage.multiRemove([USER_STORAGE_KEY, TOKEN_STORAGE_KEY]).catch(() => {});
      clearDownloadRegistryCache();
      userRef.current = null;
      setUser(null);
      setToken(null);
      setLoggingOut(false);
      isLoggingOutRef.current = false;
    }
  }, []);

  const refreshMe = useCallback(async (): Promise<StudentUserData | null> => {
    const reqGen = authGenRef.current;
    try {
      const me = await authService.getMe();
      if (me && reqGen === authGenRef.current) {
        const merged = userRef.current ? { ...userRef.current, ...me } : me;
        userRef.current = merged;
        setUser(merged);
        await AsyncStorage.setItem(USER_STORAGE_KEY, JSON.stringify(merged)).catch(() => {});
        return me;
      }
      return null;
    } catch {
      return null;
    }
  }, []);

  const updateUser = useCallback(async (partial: Partial<StudentUserData>): Promise<void> => {
    const next = userRef.current
      ? ({ ...userRef.current, ...partial } as StudentUserData)
      : (partial as StudentUserData);
    userRef.current = next;
    setUser(next);
    await AsyncStorage.setItem(USER_STORAGE_KEY, JSON.stringify(next)).catch(() => {});
  }, []);

  const contextValue = useMemo<AuthContextType>(
    () => ({
      user,
      token,
      isLoading,
      isAuthenticating,
      login,
      requestPasscode,
      loginWithPasscode,
      logout,
      refreshMe,
      updateUser,
    }),
    [user, token, isLoading, isAuthenticating, login, requestPasscode, loginWithPasscode, logout, refreshMe, updateUser]
  );

  return <AuthContext.Provider value={contextValue}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};

export default AuthContext;
