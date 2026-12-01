import React, { createContext, useContext, useState, useCallback, useEffect, useRef, useMemo } from "react";
import {
  dashboardService,
  DashboardData,
  SyllabusItem,
  HolidayItem,
  SchoolNotice,
} from "../services/dashboardService";
import { assignmentService, AssignmentItem } from "../services/assignmentService";
import { messageService } from "../services/messageService";
import { connectSocket, disconnectSocket } from "../services/socket.service";
import { useAuth } from "./AuthContext";

interface AppContextType {
  dashboardData: DashboardData | null;
  loadingDashboard: boolean;
  dashboardError: string;
  apiAssignments: AssignmentItem[];
  loadingAssignments: boolean;
  assignmentsError: string;
  apiSyllabus: SyllabusItem[];
  loadingSyllabus: boolean;
  syllabusError: string;
  apiHolidays: HolidayItem[];
  loadingHolidays: boolean;
  holidaysError: string;
  apiNotices: SchoolNotice[];
  loadingNotices: boolean;
  noticesError: string;
  unreadMessagesCount: number;
  activeChatKey: string | null;
  setActiveChatKey: (key: string | null) => void;
  fetchDashboard: () => Promise<void>;
  fetchAssignments: () => Promise<void>;
  fetchSyllabus: () => Promise<void>;
  fetchHolidays: () => Promise<void>;
  fetchNotices: () => Promise<void>;
  fetchUnreadCount: () => Promise<void>;
  setUnreadMessagesCount: React.Dispatch<React.SetStateAction<number>>;
}

type ResourceKey = "dashboard" | "assignments" | "syllabus" | "holidays" | "notices" | "unread";

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, token, updateUser } = useAuth();
  const [dashboardData, setDashboardData] = useState<DashboardData | null>(null);
  const [loadingDashboard, setLoadingDashboard] = useState<boolean>(false);
  const [dashboardError, setDashboardError] = useState<string>("");

  const [apiAssignments, setApiAssignments] = useState<AssignmentItem[]>([]);
  const [loadingAssignments, setLoadingAssignments] = useState<boolean>(false);
  const [assignmentsError, setAssignmentsError] = useState<string>("");

  const [apiSyllabus, setApiSyllabus] = useState<SyllabusItem[]>([]);
  const [loadingSyllabus, setLoadingSyllabus] = useState<boolean>(false);
  const [syllabusError, setSyllabusError] = useState<string>("");

  const [apiHolidays, setApiHolidays] = useState<HolidayItem[]>([]);
  const [loadingHolidays, setLoadingHolidays] = useState<boolean>(false);
  const [holidaysError, setHolidaysError] = useState<string>("");

  const [apiNotices, setApiNotices] = useState<SchoolNotice[]>([]);
  const [loadingNotices, setLoadingNotices] = useState<boolean>(false);
  const [noticesError, setNoticesError] = useState<string>("");

  const [unreadMessagesCount, setUnreadMessagesCount] = useState<number>(0);
  const [activeChatKey, setActiveChatKey] = useState<string | null>(null);

  const controllersRef = useRef<Partial<Record<ResourceKey, AbortController>>>({});
  const sessionGenRef = useRef<number>(0);
  const tokenRef = useRef<string | null>(token);
  const lastStudentIdRef = useRef<string | null>(user?.id ? String(user.id) : null);
  const fetchAssignmentsRef = useRef<() => Promise<void>>(async () => {});
  const fetchUnreadCountRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    tokenRef.current = token;
  }, [token]);

  useEffect(() => {
    if (user?.id && !lastStudentIdRef.current) {
      lastStudentIdRef.current = String(user.id);
    } else if (!user) {
      lastStudentIdRef.current = null;
    }
  }, [user]);

  const startRequest = useCallback((key: ResourceKey) => {
    controllersRef.current[key]?.abort();
    const controller = new AbortController();
    controllersRef.current[key] = controller;
    return { controller, sessionGen: sessionGenRef.current };
  }, []);

  const abortAllRequests = useCallback(() => {
    Object.values(controllersRef.current).forEach((ctrl) => ctrl?.abort());
    controllersRef.current = {};
  }, []);

  const fetchDashboard = useCallback(async () => {
    const { controller, sessionGen } = startRequest("dashboard");
    setLoadingDashboard(true);
    setDashboardError("");
    try {
      const res = await dashboardService.getDashboardData(undefined, controller.signal);
      if (controller.signal.aborted || sessionGen !== sessionGenRef.current) return;
      if (res.success && res.data) {
        setDashboardData(res.data);

        const freshStudent = res.data.student;
        if (freshStudent) {
          updateUser(freshStudent).catch(() => {});

          const freshId = freshStudent.id ? String(freshStudent.id) : null;
          const prevId = lastStudentIdRef.current;
          if (freshId) {
            lastStudentIdRef.current = freshId;
          }

          // Student promoted across academic years -> new student_master ID:
          // refresh class-scoped data and reconnect Socket.IO to join the new room.
          if (prevId && freshId && prevId !== freshId) {
            fetchAssignmentsRef.current().catch(() => {});
            fetchUnreadCountRef.current().catch(() => {});
            const activeToken = tokenRef.current;
            if (activeToken) {
              disconnectSocket();
              connectSocket(activeToken).catch(() => {});
            }
          }
        }
      }
    } catch (err: any) {
      if (err?.aborted || err?.name === "AbortError" || sessionGen !== sessionGenRef.current) {
        return;
      }
      console.warn("Error loading dashboard data:", err);
      setDashboardError(err?.message || "Failed to load dashboard data.");
    } finally {
      if (!controller.signal.aborted && sessionGen === sessionGenRef.current) {
        setLoadingDashboard(false);
      }
    }
  }, [startRequest, updateUser]);

  const fetchAssignments = useCallback(async () => {
    const { controller, sessionGen } = startRequest("assignments");
    setLoadingAssignments(true);
    setAssignmentsError("");
    try {
      const res = await assignmentService.getAssignments(controller.signal);
      if (res.aborted || controller.signal.aborted || sessionGen !== sessionGenRef.current) return;
      if (res.success && Array.isArray(res.data)) {
        setApiAssignments(res.data);
      } else if (!res.success) {
        setAssignmentsError(res.message || "Failed to load assignments.");
      }
    } catch (err: any) {
      if (err?.aborted || err?.name === "AbortError" || sessionGen !== sessionGenRef.current) {
        return;
      }
      console.warn("Error loading assignments:", err);
      setAssignmentsError(err?.message || "Failed to load assignments.");
    } finally {
      if (!controller.signal.aborted && sessionGen === sessionGenRef.current) {
        setLoadingAssignments(false);
      }
    }
  }, [startRequest]);

  const fetchSyllabus = useCallback(async () => {
    const { controller, sessionGen } = startRequest("syllabus");
    setLoadingSyllabus(true);
    setSyllabusError("");
    try {
      const list = await dashboardService.getSyllabus(undefined, controller.signal);
      if (controller.signal.aborted || sessionGen !== sessionGenRef.current) return;
      if (Array.isArray(list)) {
        setApiSyllabus(list);
      }
    } catch (err: any) {
      if (err?.aborted || err?.name === "AbortError" || sessionGen !== sessionGenRef.current) {
        return;
      }
      console.warn("Error loading syllabus:", err);
      setSyllabusError(err?.message || "Failed to load syllabus.");
    } finally {
      if (!controller.signal.aborted && sessionGen === sessionGenRef.current) {
        setLoadingSyllabus(false);
      }
    }
  }, [startRequest]);

  const fetchHolidays = useCallback(async () => {
    const { controller, sessionGen } = startRequest("holidays");
    setLoadingHolidays(true);
    setHolidaysError("");
    try {
      const list = await dashboardService.getHolidays(controller.signal);
      if (controller.signal.aborted || sessionGen !== sessionGenRef.current) return;
      if (Array.isArray(list)) {
        setApiHolidays(list);
      }
    } catch (err: any) {
      if (err?.aborted || err?.name === "AbortError" || sessionGen !== sessionGenRef.current) {
        return;
      }
      console.warn("Error loading holidays:", err);
      setHolidaysError(err?.message || "Failed to load holidays.");
    } finally {
      if (!controller.signal.aborted && sessionGen === sessionGenRef.current) {
        setLoadingHolidays(false);
      }
    }
  }, [startRequest]);

  const fetchNotices = useCallback(async () => {
    const { controller, sessionGen } = startRequest("notices");
    setLoadingNotices(true);
    setNoticesError("");
    try {
      const list = await dashboardService.getNotices(controller.signal);
      if (controller.signal.aborted || sessionGen !== sessionGenRef.current) return;
      if (Array.isArray(list)) {
        setApiNotices(list);
      }
    } catch (err: any) {
      if (err?.aborted || err?.name === "AbortError" || sessionGen !== sessionGenRef.current) {
        return;
      }
      console.warn("Error loading notices:", err);
      setNoticesError(err?.message || "Failed to load notices.");
    } finally {
      if (!controller.signal.aborted && sessionGen === sessionGenRef.current) {
        setLoadingNotices(false);
      }
    }
  }, [startRequest]);

  const fetchUnreadCount = useCallback(async () => {
    const { controller, sessionGen } = startRequest("unread");
    try {
      const count = await messageService.getUnreadCount(controller.signal);
      if (controller.signal.aborted || sessionGen !== sessionGenRef.current) return;
      if (count !== null) {
        setUnreadMessagesCount(count);
      }
    } catch (err) {
      console.warn("Error loading unread count:", err);
    }
  }, [startRequest]);

  useEffect(() => {
    fetchAssignmentsRef.current = fetchAssignments;
    fetchUnreadCountRef.current = fetchUnreadCount;
  }, [fetchAssignments, fetchUnreadCount]);

  useEffect(() => {
    sessionGenRef.current += 1;
    if (token) {
      fetchDashboard();
      fetchUnreadCount();
    } else {
      abortAllRequests();
      lastStudentIdRef.current = null;
      setDashboardData(null);
      setLoadingDashboard(false);
      setApiAssignments([]);
      setLoadingAssignments(false);
      setApiSyllabus([]);
      setLoadingSyllabus(false);
      setApiHolidays([]);
      setLoadingHolidays(false);
      setApiNotices([]);
      setLoadingNotices(false);
      setUnreadMessagesCount(0);
      setActiveChatKey(null);
      setDashboardError("");
      setAssignmentsError("");
      setSyllabusError("");
      setHolidaysError("");
      setNoticesError("");
    }
    return () => {
      abortAllRequests();
    };
  }, [token, fetchDashboard, fetchUnreadCount, abortAllRequests]);

  const contextValue = useMemo<AppContextType>(
    () => ({
      dashboardData,
      loadingDashboard,
      dashboardError,
      apiAssignments,
      loadingAssignments,
      assignmentsError,
      apiSyllabus,
      loadingSyllabus,
      syllabusError,
      apiHolidays,
      loadingHolidays,
      holidaysError,
      apiNotices,
      loadingNotices,
      noticesError,
      unreadMessagesCount,
      activeChatKey,
      setActiveChatKey,
      fetchDashboard,
      fetchAssignments,
      fetchSyllabus,
      fetchHolidays,
      fetchNotices,
      fetchUnreadCount,
      setUnreadMessagesCount,
    }),
    [
      dashboardData,
      loadingDashboard,
      dashboardError,
      apiAssignments,
      loadingAssignments,
      assignmentsError,
      apiSyllabus,
      loadingSyllabus,
      syllabusError,
      apiHolidays,
      loadingHolidays,
      holidaysError,
      apiNotices,
      loadingNotices,
      noticesError,
      unreadMessagesCount,
      activeChatKey,
      fetchDashboard,
      fetchAssignments,
      fetchSyllabus,
      fetchHolidays,
      fetchNotices,
      fetchUnreadCount,
    ]
  );

  return <AppContext.Provider value={contextValue}>{children}</AppContext.Provider>;
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error("useApp must be used within an AppProvider");
  }
  return context;
};

export default AppContext;
