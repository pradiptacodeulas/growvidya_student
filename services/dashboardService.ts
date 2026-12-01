import { apiFetch } from "./apiClient";
import { StudentUserData } from "./authService";

export interface DashboardMetrics {
  attendancePercentage: number;
  presentDays: number;
  totalDays: number;
  dueAmount: number;
  paidAmount: number;
  totalFee: number;
  weeklyClassesCount: number;
  todayClassesCount: number;
  materialsCount: number;
  activitiesCount: number;
  totalAssignments: number;
  attemptedAssignments: number;
  pendingAssignments: number;
}

export interface TodayClass {
  id?: number | string;
  day?: number | string;
  day_id?: number | string;
  day_name?: string;
  period?: string;
  start_time?: string;
  end_time?: string;
  subject_name?: string;
  teacher_name?: string;
  room?: string;
  room_no?: string;
  room_number?: string;
}

export interface SchoolNotice {
  id: number | string;
  title: string;
  message: string;
  notice_date?: string;
  publish_on?: string;
  created_at?: string;
}

export interface SyllabusItem {
  id: number | string;
  school_id?: number;
  branch_id?: number | null;
  academic_year?: number | string;
  academic_year_code?: string;
  academic_year_name?: string;
  class_id?: number | string;
  class_name?: string;
  subject_id?: number | string;
  subject_name?: string;
  lession?: string;
  lesson?: string;
  status?: number | string;
  created_at?: string;
}

export interface HolidayItem {
  id: number | string;
  school_id?: number | string;
  branch_id?: number | string | null;
  branch_name?: string | null;
  title: string;
  from_date: string;
  to_date?: string;
  from_ymd?: string;
  to_ymd?: string;
  details?: string;
  status?: number | string;
  created_on?: string;
}

export interface LibraryMemberInfo {
  id: number;
  library_card_no: string;
  policy_name?: string;
  max_books_allowed?: number;
  max_loan_days?: number;
  max_renewals?: number;
}

export interface LibraryCirculationItem {
  id: number;
  loan_no?: string;
  book_title?: string;
  accession_no?: string;
  isbn?: string | null;
  library_name?: string | null;
  issue_date?: string | null;
  issued_at?: string | null;
  due_date?: string | null;
  return_date?: string | null;
  returned_at?: string | null;
  return_condition?: "GOOD" | "FAIR" | "DAMAGED" | "LOST" | string | null;
  loan_status: "ISSUED" | "OVERDUE" | "RETURNED" | "DAMAGED_RETURN" | "LOST_REPORTED" | string;
  remarks?: string | null;
  fine_amount?: number | string | null;
  current_days_past_due?: number;
}

export interface LibraryFineItem {
  id: number;
  fine_no?: string;
  fine_type: "OVERDUE" | "DAMAGE" | "LOST_BOOK" | string;
  assessed_amount: number | string;
  paid_amount: number | string;
  waived_amount: number | string;
  balance_amount: number | string;
  fine_status: "UNPAID" | "PARTIAL" | "PAID" | "WAIVED" | string;
  fee_invoice_id?: number | null;
  invoice_no?: string | null;
  invoice_status?: string | null;
  book_title?: string | null;
  accession_no?: string | null;
  remarks?: string | null;
  circulation_remarks?: string | null;
  waiver_reason?: string | null;
  issue_date?: string | null;
  due_date?: string | null;
  return_date?: string | null;
  return_condition?: string | null;
}

export interface LibraryNoDuesInfo {
  isCleared: boolean;
  unreturnedBooksCount: number;
  unpaidFinesCount?: number;
  unpaidFinesTotal: number;
  memberId?: number | null;
  libraryCardNo?: string | null;
}

export interface LibraryOverviewData {
  studentId: number | null;
  isParentPortal: boolean;
  member: LibraryMemberInfo | null;
  circulations: LibraryCirculationItem[];
  activeCirculations: LibraryCirculationItem[];
  historyCirculations: LibraryCirculationItem[];
  fines: LibraryFineItem[];
  noDues: LibraryNoDuesInfo | null;
}

export interface DashboardData {
  student: StudentUserData;
  metrics: DashboardMetrics;
  todayClasses: TodayClass[];
  notices: SchoolNotice[];
  recentActivities: any[];
}

export interface DashboardResponse {
  status: boolean;
  success: boolean;
  data: DashboardData;
  message?: string;
}

export interface UpdateProfilePayload {
  first_name?: string;
  last_name?: string;
  gender?: number | string;
  date_of_birth?: string;
  picture?: string;
}

const extractArray = (data: any, key?: string): any[] => {
  if (Array.isArray(data)) return data;
  if (key && Array.isArray(data?.[key])) return data[key];
  if (Array.isArray(data?.data)) return data.data;
  return [];
};

const assertSuccess = (res: { success: boolean; message?: string; aborted?: boolean }, fallback: string) => {
  if (res.aborted) {
    const abortErr: any = new Error("Request cancelled");
    abortErr.name = "AbortError";
    abortErr.aborted = true;
    throw abortErr;
  }
  if (!res.success) {
    throw new Error(res.message || fallback);
  }
};

export const dashboardService = {
  async getDashboardData(_token?: string, signal?: AbortSignal): Promise<DashboardResponse> {
    const res = await apiFetch("/student/dashboard", { method: "GET", signal });
    assertSuccess(res, "Failed to fetch dashboard data.");
    if (!res.data) {
      throw new Error("Failed to fetch dashboard data.");
    }
    return {
      status: true,
      success: true,
      data: res.data,
      message: res.message,
    };
  },

  async getProfile(signal?: AbortSignal): Promise<StudentUserData> {
    const res = await apiFetch("/student/profile", { method: "GET", signal });
    assertSuccess(res, "Failed to fetch student profile.");
    if (!res.data) {
      throw new Error("Failed to fetch student profile.");
    }
    return res.data;
  },

  async updateProfile(payload: UpdateProfilePayload): Promise<StudentUserData> {
    const res = await apiFetch("/student/profile", {
      method: "PUT",
      body: JSON.stringify(payload),
    });
    assertSuccess(res, "Failed to update profile.");
    return (res.data?.student || res.data || {}) as StudentUserData;
  },

  async getAttendance(month?: number, year?: number, signal?: AbortSignal) {
    const query = [month ? `month=${month}` : "", year ? `year=${year}` : ""]
      .filter(Boolean)
      .join("&");
    const res = await apiFetch(`/student/attendance${query ? `?${query}` : ""}`, {
      method: "GET",
      signal,
    });
    assertSuccess(res, "Failed to fetch attendance.");
    return res.data;
  },

  async getTimetable(signal?: AbortSignal) {
    const res = await apiFetch("/student/timetable", { method: "GET", signal });
    assertSuccess(res, "Failed to fetch class timetable.");
    return res.data;
  },

  async getExamResults(signal?: AbortSignal) {
    const res = await apiFetch("/student/exam-results", { method: "GET", signal });
    assertSuccess(res, "Failed to fetch exam results.");
    return extractArray(res.data, "results");
  },

  async getSyllabus(
    params?: Record<string, string | number>,
    signal?: AbortSignal
  ): Promise<SyllabusItem[]> {
    const query = params
      ? Object.entries(params)
          .filter(([, v]) => v !== undefined && v !== null && String(v) !== "")
          .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
          .join("&")
      : "";
    const res = await apiFetch(`/student/syllabus${query ? `?${query}` : ""}`, {
      method: "GET",
      signal,
    });
    assertSuccess(res, "Failed to fetch syllabus.");
    return extractArray(res.data, "syllabus");
  },

  async getStudyMaterials(signal?: AbortSignal) {
    const res = await apiFetch("/student/study-materials", { method: "GET", signal });
    assertSuccess(res, "Failed to fetch study materials.");
    return extractArray(res.data, "materials");
  },

  async getActivities(signal?: AbortSignal) {
    const res = await apiFetch("/student/activities", { method: "GET", signal });
    assertSuccess(res, "Failed to fetch student activities.");
    return extractArray(res.data, "activities");
  },

  async getTransport(signal?: AbortSignal) {
    const res = await apiFetch("/student/transport", { method: "GET", signal });
    assertSuccess(res, "Failed to fetch transport details.");
    return res.data;
  },

  async getHostel(signal?: AbortSignal) {
    const res = await apiFetch("/student/hostel", { method: "GET", signal });
    assertSuccess(res, "Failed to fetch hostel details.");
    return res.data;
  },

  async getDocuments(signal?: AbortSignal) {
    const res = await apiFetch("/student/documents", { method: "GET", signal });
    assertSuccess(res, "Failed to fetch documents.");
    return extractArray(res.data, "documents");
  },

  async getNotices(signal?: AbortSignal): Promise<SchoolNotice[]> {
    const res = await apiFetch("/student/notices", { method: "GET", signal });
    assertSuccess(res, "Failed to fetch notices.");
    return extractArray(res.data, "notices");
  },

  async getHolidays(signal?: AbortSignal): Promise<HolidayItem[]> {
    const res = await apiFetch("/student/holidays", { method: "GET", signal });
    assertSuccess(res, "Failed to fetch holidays.");
    return extractArray(res.data, "holidays");
  },

  async getLibraryOverview(signal?: AbortSignal): Promise<LibraryOverviewData> {
    const res = await apiFetch("/student/library/overview", { method: "GET", signal });
    assertSuccess(res, "Failed to fetch library records.");
    const raw = (res.data || {}) as Partial<LibraryOverviewData>;
    const circulations = Array.isArray(raw.circulations) ? raw.circulations : [];
    const activeStatuses = new Set(["ISSUED", "OVERDUE"]);
    const activeCirculations = Array.isArray(raw.activeCirculations)
      ? raw.activeCirculations
      : circulations.filter((c) => activeStatuses.has(String(c.loan_status || "").toUpperCase()));
    const historyCirculations = Array.isArray(raw.historyCirculations)
      ? raw.historyCirculations
      : circulations.filter((c) => !activeStatuses.has(String(c.loan_status || "").toUpperCase()));

    return {
      studentId: raw.studentId ?? null,
      isParentPortal: Boolean(raw.isParentPortal),
      member: raw.member ?? null,
      circulations,
      activeCirculations,
      historyCirculations,
      fines: Array.isArray(raw.fines) ? raw.fines : [],
      noDues: raw.noDues ?? null,
    };
  },
};

export default dashboardService;
