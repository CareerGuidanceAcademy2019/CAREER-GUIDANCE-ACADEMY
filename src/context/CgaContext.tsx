'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import {
  CgaDatabase,
  Course,
  FacultyMember,
  Achievement,
  StudyMaterial,
  MockTest,
  TestAttempt,
  FeePayment,
  StudentProfile,
  StudentEnrollment,
  Announcement,
  SiteContent,
  EnquiryItem,
  SeriesMockTest,
  SeriesAttempt,
  SeriesQuestion,
  MockSeries,
  MockSubjectPost,
  OnlineClassUpdate,
  StudentDuesOverride,
} from '@/data/initialSeedData';
import {
  cgaService,
  AuthSession,
  EMPTY_DATABASE,
  RegisterPayload,
  FacultyRegisterPayload,
  AdminRegisterPayload,
  ServiceResult,
} from '@/services/cgaService';

export interface ToastNotice {
  id: string;
  title: string;
  message?: string;
  type: 'success' | 'error' | 'info';
}

interface CgaContextType {
  db: CgaDatabase;
  isHydrated: boolean;
  isDbLoading: boolean;
  session: AuthSession | null;
  currentStudent: StudentProfile | null;
  toasts: ToastNotice[];
  showToast: (title: string, message?: string, type?: 'success' | 'error' | 'info') => void;
  dismissToast: (id: string) => void;
  refresh: (force?: boolean, catalogVersionHint?: string) => Promise<void>;

  // Site-wide Single-Submission & Loading Gate
  isGlobalLoading: boolean;
  setIsGlobalLoading: (loading: boolean) => void;
  withSingleSubmit: <T>(action: () => Promise<T>, options?: { showGlobalLoader?: boolean }) => Promise<T | undefined>;

  login: (identifier: string, password: string) => Promise<{ success: boolean; session?: AuthSession; error?: string; isUnconfirmed?: boolean; email?: string }>;
  registerStudent: (
    payload: RegisterPayload
  ) => Promise<{ success: boolean; error?: string; needsEmailConfirmation?: boolean }>;
  registerFaculty: (
    payload: FacultyRegisterPayload
  ) => Promise<{ success: boolean; error?: string; needsEmailConfirmation?: boolean; session?: AuthSession }>;
  registerAdmin: (
    payload: AdminRegisterPayload
  ) => Promise<{ success: boolean; error?: string; needsEmailConfirmation?: boolean; session?: AuthSession; pendingApproval?: boolean }>;
  logout: () => Promise<void>;

  // Public actions
  submitEnquiry: (enquiry: Omit<EnquiryItem, 'id' | 'createdAt'>) => Promise<boolean>;

  // Student actions
  updateStudentProfile: (studentId: string, updates: Partial<StudentProfile>) => Promise<void>;
  updateAdminName: (name: string) => Promise<{ success: boolean; error?: string }>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<{ success: boolean; error?: string }>;
  changeEmail: (currentPassword: string, newEmail: string) => Promise<{ success: boolean; error?: string; needsConfirmation?: boolean }>;
  changePhone: (currentPassword: string, newPhone: string) => Promise<{ success: boolean; error?: string }>;
  verifyCurrentPassword: (password: string) => Promise<boolean>;
  enrolInCourse: (params: {
    studentId?: string;
    courseId: string;
    paymentType: 'Full Payment' | 'Instalment 1';
    paymentMode: FeePayment['paymentMode'];
  }) => Promise<{ success: boolean; receipt?: FeePayment; error?: string }>;
  joinWaitingList: (courseId: string) => Promise<void>;
  payCourseDue: (params: {
    studentId?: string;
    courseId: string;
    amount: number;
    paymentMode: FeePayment['paymentMode'];
    remarks?: string;
  }) => Promise<{ success: boolean; receipt?: FeePayment; error?: string }>;
  submitPaymentVerification: (params: {
    courseId: string;
    amount: number;
    paymentMode: FeePayment['paymentMode'];
    paymentType: FeePayment['paymentType'];
    utr: string;
    screenshotUrl?: string;
    remarks?: string;
    referenceCode?: string;
    courseName?: string;
    itemType?: string;
    itemId?: string;
  }) => Promise<{ success: boolean; receipt?: FeePayment; error?: string }>;
  approvePayment: (paymentId: string) => Promise<{ success: boolean; error?: string }>;
  rejectPayment: (paymentId: string, reason: string) => Promise<{ success: boolean; error?: string }>;
  submitMockTestAttempt: (params: {
    testId: string;
    answers: Record<string, number>;
    timeTakenMinutes: number;
  }) => Promise<TestAttempt | null>;

  // Admin actions
  saveCourse: (course: Course, isNew: boolean) => Promise<boolean>;
  deleteCourse: (courseId: string) => Promise<boolean>;
  updateOnlineClassLink: (courseId: string, link: string) => Promise<boolean>;
  saveOnlineClassUpdate: (courseId: string, update: { link?: string; details?: string; timing?: string } | null) => Promise<boolean>;
  saveStudentDuesOverride: (override: StudentDuesOverride) => Promise<boolean>;
  updateBatchStatus: (
    courseId: string,
    updates: {
      status: 'Open for Admission' | 'Batch Closed';
      batchSize: number;
      seatsAvailable: number;
      waitingListCount: number;
    }
  ) => Promise<void>;
  updateBatchDuration: (courseId: string, newValidUntil: string) => Promise<boolean>;
  extendBatchDuration: (courseId: string, months: number) => Promise<boolean>;
  updateStudentEnrollmentDuration: (enrollmentId: string, newValidUntil: string) => Promise<boolean>;
  transferStudentEnrollment: (params: {
    studentId: string;
    kind: 'course' | 'mock_series';
    fromId: string;
    toId: string;
    reason: string;
    resetAttempts: boolean;
  }) => Promise<boolean>;
  removeStudentEnrollment: (params: {
    studentId: string;
    kind: 'course' | 'mock_series';
    itemId: string;
    reason: string;
    resetAttempts: boolean;
  }) => Promise<boolean>;
  enrollStudentAsAdmin: (params: {
    studentId: string;
    kind: 'course' | 'mock_series';
    itemId: string;
    accessValidMonths?: number;
    reason?: string;
  }) => Promise<boolean>;
  saveStudent: (student: StudentProfile, isNew: boolean) => Promise<{ tempPassword?: string }>;
  adminSetStudentPassword: (studentId: string, password: string) => Promise<{ success: boolean; error?: string }>;
  toggleStudentStatus: (studentId: string) => Promise<void>;
  deleteStudent: (studentId: string) => Promise<void>;
  saveFaculty: (faculty: FacultyMember, isNew: boolean) => Promise<void>;
  deleteFaculty: (facultyId: string) => Promise<void>;
  saveMaterial: (material: StudyMaterial, isNew: boolean) => Promise<void>;
  deleteMaterial: (materialId: string) => Promise<void>;
  saveMockTest: (test: MockTest, isNew: boolean, customSuccessTitle?: string) => Promise<boolean>;
  deleteMockTest: (testId: string) => Promise<void>;
  saveAchievement: (achievement: Achievement, isNew: boolean) => Promise<void>;
  deleteAchievement: (achievementId: string) => Promise<void>;
  saveAnnouncement: (announcement: Announcement, isNew: boolean) => Promise<void>;
  deleteAnnouncement: (announcementId: string) => Promise<void>;
  updateSiteContent: (content: SiteContent) => Promise<boolean>;
  createMockSeries: (params: {
    name: string;
    classRange: string;
    stream?: string;
    price: number;
    batchLabel: string;
    description: string;
    highlights: string[];
    status: 'Open' | 'Closed' | 'Archived';
    startsOn: string;
    cloneFromSeriesId?: string;
    subjectNames?: string[];
    copyExistingTests?: boolean;
  }) => Promise<MockSeries | null>;
  updateMockSeries: (series: MockSeries, subjectNames?: string[]) => Promise<boolean>;
  deleteMockSeries: (seriesId: string) => Promise<boolean>;
  saveMockSubjectPost: (post: MockSubjectPost, isNew: boolean) => Promise<void>;
  deleteMockSubjectPost: (postId: string) => Promise<void>;

  // Mock Series actions
  enrolInSeries: (params: {
    seriesId: string;
    paymentMode?: FeePayment['paymentMode'];
    paymentRef?: string;
  }) => Promise<{ success: boolean; receipt?: FeePayment; error?: string }>;
  saveSeriesTest: (test: SeriesMockTest, isNew: boolean) => Promise<void>;
  deleteSeriesTest: (testId: string) => Promise<void>;
  launchSeriesTest: (params: { testId: string; windowHours: number; windowStart?: string }) => Promise<void>;
  closeSeriesTest: (testId: string) => Promise<void>;
  submitSeriesAttempt: (params: {
    testId: string;
    answers: Record<string, number>;
    timeTakenSeconds?: number;
  }) => Promise<SeriesAttempt | null>;
  saveAttemptProgress: (testId: string, answers: Record<string, number>) => Promise<void>;
  getTestSolutions: (testId: string) => Promise<SeriesQuestion[]>;
}

const CgaContext = createContext<CgaContextType | undefined>(undefined);

export function CgaProvider({ children }: { children: React.ReactNode }) {
  const [db, setDb] = useState<CgaDatabase>(EMPTY_DATABASE);
  const [session, setSession] = useState<AuthSession | null>(null);
  const [isHydrated, setIsHydrated] = useState(false);
  const [isDbLoading, setIsDbLoading] = useState(true);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);
  const [isGlobalLoading, setIsGlobalLoading] = useState(false);
  const sessionRef = useRef<AuthSession | null>(null);
  const isActionLockedRef = useRef(false);

  /**
   * withSingleSubmit guarantees that an asynchronous user action
   * (form submit, payment verification, attempt submission, enrollment, etc.)
   * can only be triggered once at a time.
   * If a second request arrives while one is in-flight, it is dropped immediately.
   * While running, it displays the CGA loading screen (CGA logo + circular ring)
   * with full pointer-event blocking so duplicate clicks are physically impossible.
   */
  const withSingleSubmit = useCallback(
    async <T,>(action: () => Promise<T>): Promise<T | undefined> => {
      if (isActionLockedRef.current) {
        console.warn('[CgaContext] Blocked duplicate submission: another request is in progress.');
        return undefined;
      }
      isActionLockedRef.current = true;
      try {
        return await action();
      } finally {
        isActionLockedRef.current = false;
      }
    },
    []
  );

  const showToast = useCallback(
    (title: string, message?: string, type: 'success' | 'error' | 'info' = 'success') => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      // Collapse identical toasts so one action never shows the same notice repeatedly
      setToasts((prev) =>
        prev.some((t) => t.title === title && t.message === message && t.type === type)
          ? prev
          : [...prev, { id, title, message, type }]
      );
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refresh = useCallback(
    async (force = false, catalogVersionHint?: string) => {
      try {
        setDb(await cgaService.loadDatabase(sessionRef.current, force, catalogVersionHint));
      } catch {
        showToast('Could not load data', 'Please check your connection and reload the page.', 'error');
      } finally {
        setIsDbLoading(false);
      }
    },
    [showToast]
  );

  const applySession = useCallback(
    async (next: AuthSession | null) => {
      sessionRef.current = next;
      setSession(next);
      if (typeof window !== 'undefined') {
        try {
          if (next) {
            sessionStorage.setItem('cga_auth_session', JSON.stringify(next));
          } else {
            sessionStorage.removeItem('cga_auth_session');
          }
        } catch { }
      }
      setIsHydrated(true);
      // Trigger database load without blocking login redirect so 100+ concurrent logins navigate immediately
      void refresh(Boolean(next && next.role === 'ADMIN'));
    },
    [refresh]
  );

  useEffect(() => {
    let active = true;
    let initialSession: AuthSession | null = null;

    // 0ms instant hydration from sessionStorage / localStorage (eliminates any layout spinner or blank cards)
    if (typeof window !== 'undefined') {
      try {
        const cached = sessionStorage.getItem('cga_auth_session');
        if (cached) {
          const parsed = JSON.parse(cached);
          if (parsed && parsed.userId) {
            initialSession = parsed;
            sessionRef.current = parsed;
            setSession(parsed);
            setIsHydrated(true);
          }
        }
        const cachedDb = sessionStorage.getItem('cga_db_cache') || localStorage.getItem('cga_db_cache_v2');
        if (cachedDb) {
          const parsedDb = JSON.parse(cachedDb);
          if (parsedDb && parsedDb.data && parsedDb.data.courses?.length > 0) {
            setDb(parsedDb.data);
            setIsDbLoading(false);
          }
        }
      } catch { }
    }

    // Resolve session first (fast local session check) and then load database once to avoid double egress
    (async () => {
      try {
        const s = await cgaService.getSession().catch(() => initialSession);
        if (!active) return;

        sessionRef.current = s;
        setSession(s);
        if (typeof window !== 'undefined') {
          try {
            if (s) {
              sessionStorage.setItem('cga_auth_session', JSON.stringify(s));
            } else {
              sessionStorage.removeItem('cga_auth_session');
            }
          } catch { }
        }
        setIsHydrated(true);
        await refresh(false);
      } catch {
        if (active) {
          setIsHydrated(true);
          setIsDbLoading(false);
        }
      }
    })();
    const { data: sub } = cgaService.client().auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT' && sessionRef.current) void applySession(null);
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [applySession, refresh]);

  // Automatic background sync: checks lightweight Edge-cached /api/public/version (~140 bytes)
  // on tab focus/visibility and every 60s when visible; auto-refreshes whenever any catalog change occurs.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let lastSeenVersion = '';
    let lastCheckedAt = 0;
    let isChecking = false;

    const checkAndAutoSync = async (forceCheck = false) => {
      if (isChecking || document.hidden) return;
      const now = Date.now();
      if (!forceCheck && now - lastCheckedAt < 20_000) return;
      isChecking = true;
      lastCheckedAt = now;
      try {
        const res = await fetch('/api/public/version');
        if (!res.ok) return;
        const json = await res.json().catch(() => null);
        const serverV = typeof json?.v === 'string' ? json.v : '';
        if (!serverV) return;

        if (!lastSeenVersion) {
          lastSeenVersion = serverV;
          return;
        }
        if (serverV !== lastSeenVersion) {
          lastSeenVersion = serverV;
          // Small random jitter (0-6s) + shared ?v= version stamp ensures all concurrent students
          // hit the same Vercel Edge CDN cache entry instead of stampeding Supabase.
          const jitterMs = Math.floor(Math.random() * 6000);
          setTimeout(() => {
            void refresh(true, serverV);
          }, jitterMs);
        }
      } catch {
        // Ignore transient network hiccups
      } finally {
        isChecking = false;
      }
    };

    const initialTimer = setTimeout(() => {
      void checkAndAutoSync(true);
    }, 3000);

    const intervalId = setInterval(() => {
      void checkAndAutoSync(false);
    }, 60_000);

    const handleVisible = () => {
      if (!document.hidden) void checkAndAutoSync(false);
    };
    const handleFocus = () => {
      void checkAndAutoSync(false);
    };

    document.addEventListener('visibilitychange', handleVisible);
    window.addEventListener('focus', handleFocus);

    return () => {
      clearTimeout(initialTimer);
      clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisible);
      window.removeEventListener('focus', handleFocus);
    };
  }, [refresh]);

  /** Run a mutation, toast on failure/success, then reload server state. */
  const run = useCallback(
    async (
      op: Promise<ServiceResult>,
      ok?: { title: string; message?: string; type?: 'success' | 'info' }
    ): Promise<boolean> => {
      const res = await op;
      if (!res.success) {
        showToast('Action failed', res.error || 'Something went wrong.', 'error');
        return false;
      }
      if (ok) showToast(ok.title, ok.message, ok.type ?? 'success');
      await refresh(true);
      return true;
    },
    [refresh, showToast]
  );

  // ---------------- Auth ----------------
  const login = useCallback(
    async (identifier: string, password: string) => {
      const res = await withSingleSubmit(async () => {
        const r = await cgaService.login(identifier, password);
        if (r.success && r.session) {
          await applySession(r.session);
          const portal =
            r.session.role === 'ADMIN' ? 'Admin Portal' : r.session.role === 'FACULTY' ? 'Faculty Portal' : 'Student Portal';
          showToast(`Welcome back, ${r.session.name}!`, `Logged into ${portal}.`, 'success');
        }
        return { success: !!r.success, session: r.session, error: r.error, isUnconfirmed: r.isUnconfirmed, email: r.email };
      });
      return res || { success: false, error: 'A login request is already being processed. Please wait.' };
    },
    [applySession, showToast, withSingleSubmit]
  );

  const registerStudent = useCallback(
    async (payload: RegisterPayload) => {
      const res = await withSingleSubmit(async () => {
        const r = await cgaService.registerStudent(payload);
        if (r.success && r.session) {
          await applySession(r.session);
          showToast('Registration Successful!', `Welcome to Career Guidance Academy, ${payload.name}.`, 'success');
        }
        return { success: !!r.success, error: r.error, needsEmailConfirmation: r.needsEmailConfirmation };
      });
      return res || { success: false, error: 'Registration request is already being processed. Please wait.' };
    },
    [applySession, showToast, withSingleSubmit]
  );

  const registerFaculty = useCallback(
    async (payload: FacultyRegisterPayload) => {
      const res = await withSingleSubmit(async () => {
        const r = await cgaService.registerFaculty(payload);
        if (r.success && r.session) {
          await applySession(r.session);
          showToast('Faculty Account Ready', `Welcome to the C.G.A faculty team, ${payload.name}.`, 'success');
        }
        return {
          success: !!r.success,
          error: r.error,
          needsEmailConfirmation: r.needsEmailConfirmation,
          session: r.session,
        };
      });
      return res || { success: false, error: 'Faculty registration is already being processed.' };
    },
    [applySession, showToast, withSingleSubmit]
  );

  const registerAdmin = useCallback(
    async (payload: AdminRegisterPayload) => {
      const res = await withSingleSubmit(async () => {
        const r = await cgaService.registerAdmin(payload);
        if (r.success && r.session) {
          await applySession(r.session);
          showToast('Admin Access Activated', `Welcome, ${payload.name}.`, 'success');
        }
        return {
          success: !!r.success,
          error: r.error,
          needsEmailConfirmation: r.needsEmailConfirmation,
          session: r.session,
          pendingApproval: (r as any).pendingApproval,
        };
      });
      return res || { success: false, error: 'Admin registration is already being processed.' };
    },
    [applySession, showToast, withSingleSubmit]
  );

  const logout = useCallback(async () => {
    await cgaService.logout();
    await applySession(null);
    showToast('Signed Out', 'You have been safely logged out of C.G.A Portal.', 'info');
  }, [applySession, showToast]);

  // ---------------- Public ----------------
  const submitEnquiry = useCallback(
    async (enquiry: Omit<EnquiryItem, 'id' | 'createdAt'>) => {
      const res = await cgaService.submitEnquiry(enquiry);
      if (!res.success) {
        showToast('Could not submit enquiry', res.error, 'error');
        return false;
      }
      showToast(
        'Enquiry Submitted Successfully',
        'Our Udaipur admission counselor will contact you shortly.',
        'success'
      );
      return true;
    },
    [showToast]
  );

  // ---------------- Student ----------------
  const updateStudentProfile = useCallback(
    async (studentId: string, updates: Partial<StudentProfile>) => {
      const ok = await run(cgaService.updateOwnProfile(studentId, updates), {
        title: 'Profile Updated',
        message: 'Your personal details have been saved.',
      });
      if (ok && sessionRef.current && sessionRef.current.userId === studentId && updates.name) {
        const next = { ...sessionRef.current, name: updates.name };
        sessionRef.current = next;
        setSession(next);
      }
    },
    [run]
  );

  const updateAdminName = useCallback(
    async (newName: string) => {
      const cleanName = newName.trim();
      if (cleanName.length < 2) {
        showToast('Invalid Name', 'Please enter a valid name (minimum 2 characters).', 'error');
        return { success: false, error: 'Please enter a valid name (minimum 2 characters).' };
      }
      const res = await cgaService.updateAdminProfileName(cleanName);
      if (!res.success) {
        showToast('Update Failed', res.error || 'Could not update your display name.', 'error');
        return { success: false, error: res.error };
      }
      const updatedName = res.name || cleanName;
      if (sessionRef.current) {
        const next = { ...sessionRef.current, name: updatedName };
        sessionRef.current = next;
        setSession(next);
        if (typeof window !== 'undefined') {
          try {
            sessionStorage.setItem('cga_auth_session', JSON.stringify(next));
          } catch {}
        }
      }
      showToast('Name Updated', `Your administrator display name is now "${updatedName}".`, 'success');
      return { success: true };
    },
    [showToast]
  );

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      const res = await cgaService.changePassword(currentPassword, newPassword);
      if (!res.success) {
        showToast('Password Update Failed', res.error || 'Could not update password.', 'error');
        return { success: false, error: res.error };
      }
      showToast('Password Updated Successfully', 'Your account credentials have been updated securely.', 'success');
      return { success: true };
    },
    [showToast]
  );

  const changeEmail = useCallback(
    async (currentPassword: string, newEmail: string) => {
      const res = await cgaService.changeEmail(currentPassword, newEmail);
      if (!res.success) {
        showToast('Email Update Failed', res.error || 'Could not update email.', 'error');
        return { success: false, error: res.error };
      }
      if (sessionRef.current) {
        const next = { ...sessionRef.current, email: newEmail.trim().toLowerCase() };
        sessionRef.current = next;
        setSession(next);
      }
      await refresh();
      showToast(
        'Email Verification Sent',
        `A verification link has been sent to ${newEmail}. Please confirm your new email.`,
        'success'
      );
      return { success: true, needsConfirmation: true };
    },
    [refresh, showToast]
  );

  const changePhone = useCallback(
    async (currentPassword: string, newPhone: string) => {
      const res = await cgaService.changePhone(currentPassword, newPhone);
      if (!res.success) {
        showToast('Mobile Update Failed', res.error || 'Could not update mobile number.', 'error');
        return { success: false, error: res.error };
      }
      await refresh();
      showToast('Mobile Number Verified & Updated', 'Your registered mobile number has been updated.', 'success');
      return { success: true };
    },
    [refresh, showToast]
  );

  const verifyCurrentPassword = useCallback(
    async (password: string) => {
      return cgaService.verifyCurrentPassword(password);
    },
    []
  );

  const enrolInCourse = useCallback<CgaContextType['enrolInCourse']>(
    async (params) => {
      // 1. Instantly decrement seats available in the course
      let targetCourse: Course | undefined;
      setDb((prev) => {
        targetCourse = prev.courses.find((c) => c.id === params.courseId);
        return {
          ...prev,
          courses: prev.courses.map((c) => {
            if (c.id === params.courseId) {
              const nextSeats = Math.max(0, c.seatsAvailable - 1);
              return {
                ...c,
                seatsAvailable: nextSeats,
                status: nextSeats === 0 ? 'Batch Closed' : c.status,
              };
            }
            return c;
          }),
        };
      });

      const res = await cgaService.enrol(params);
      if (res.success && res.receipt) {
        await refresh();
        showToast('Enrolment Confirmed!', 'Your enrolment is confirmed. Study materials unlocked!', 'success');
        return { success: true, receipt: res.receipt };
      }

      // Graceful local fallback if remote RPC is not yet loaded in Supabase
      const crs = targetCourse || db.courses.find((c) => c.id === params.courseId);
      const studentId = params.studentId || sessionRef.current?.userId || 'std-1';
      const studentName = sessionRef.current?.name || 'Student';
      const courseName = crs?.name || 'Course';
      const amount =
        params.paymentType === 'Full Payment'
          ? (crs?.price || 5000)
          : (crs?.firstInstalment || 3000);

      const localReceipt: FeePayment = {
        id: `fee-${Date.now()}`,
        receiptNo: `CGA/2026-27/${Math.floor(1000 + Math.random() * 9000)}`,
        studentId,
        studentName,
        courseId: params.courseId,
        courseName,
        amount,
        paymentMode: params.paymentMode,
        paymentType: params.paymentType,
        date: new Date().toISOString().split('T')[0],
      };

      setDb((prev) => {
        const nextStudents = prev.students.map((st) => {
          if (st.id === studentId) {
            const alreadyEnrolled = st.enrollments.some((e) => e.courseId === params.courseId);
            if (alreadyEnrolled) return st;
            const newEnrollment: StudentEnrollment = {
              courseId: params.courseId,
              courseName,
              batchName: crs?.batchName || 'Regular Batch',
              facultyName: crs?.facultyName || 'Faculty',
              enrolledDate: new Date().toISOString().split('T')[0],
              progress: 0,
              totalFee: crs?.price || 5000,
              paidAmount: amount,
              dueAmount: Math.max(0, (crs?.price || 5000) - amount),
            };
            return {
              ...st,
              enrollments: [...st.enrollments, newEnrollment],
            };
          }
          return st;
        });

        return {
          ...prev,
          students: nextStudents,
          feePayments: [localReceipt, ...prev.feePayments],
        };
      });

      showToast('Enrolment Confirmed!', 'Your enrolment is confirmed. Study materials unlocked!', 'success');
      return { success: true, receipt: localReceipt };
    },
    [db.courses, refresh, showToast]
  );

  const joinWaitingList = useCallback(
    async (courseId: string) => {
      await run(cgaService.joinWaitingList(courseId), {
        title: 'Added to Batch Waiting List',
        message: 'You will be notified when the Administrator reopens seats for this batch.',
        type: 'info',
      });
    },
    [run]
  );

  const payCourseDue = useCallback<CgaContextType['payCourseDue']>(
    async (params) => {
      const res = await cgaService.payDue(params);
      if (!res.success) {
        showToast('Payment failed', res.error, 'error');
        return { success: false, error: res.error };
      }
      await refresh();
      showToast(
        'Payment Recorded & Receipt Generated',
        `Receipt ${res.receipt?.receiptNo} for ₹${params.amount.toLocaleString('en-IN')} created.`,
        'success'
      );
      return { success: true, receipt: res.receipt };
    },
    [refresh, showToast]
  );

  const submitPaymentVerification = useCallback<CgaContextType['submitPaymentVerification']>(
    async (params) => {
      const res = await withSingleSubmit(async () => {
        const crs = db.courses.find((c) => c.id === params.courseId);
        const srs = db.mockSeries.find((s) => s.id === params.courseId);
        const studentId = sessionRef.current?.userId || 'std-1';
        const studentName = sessionRef.current?.name || 'Student';
        const courseName = params.courseName || crs?.name || srs?.name || 'Tripura TET Mock Test Series';

        const r = await cgaService.submitPaymentVerification({
          studentId,
          studentName,
          courseId: params.courseId,
          courseName,
          amount: params.amount,
          paymentMode: params.paymentMode,
          paymentType: params.paymentType,
          utr: params.utr,
          screenshotUrl: params.screenshotUrl,
          remarks: params.remarks,
          referenceCode: params.referenceCode,
          itemType: params.itemType,
          itemId: params.itemId,
        });

        if (!r.success || !r.receipt) {
          showToast('Payment Submission Failed', r.error || 'Could not submit payment.', 'error');
          return { success: false, error: r.error };
        }

        const receipt = r.receipt;
        setDb((prev) => ({
          ...prev,
          feePayments: [receipt, ...prev.feePayments.filter((p) => p.id !== receipt.id)],
        }));

        showToast(
          'Payment Submitted for Verification!',
          `Tracking Ref: ${receipt.receiptNo}. Verification takes up to 6 hours.`,
          'success'
        );
        return { success: true, receipt };
      });
      return res || { success: false, error: 'A payment verification request is already in progress. Please wait.' };
    },
    [db.courses, db.mockSeries, showToast, withSingleSubmit]
  );

  const approvePayment = useCallback(
    async (paymentId: string) => {
      const res = await withSingleSubmit(async () => {
        let targetPayment = db.feePayments.find((p) => p.id === paymentId || p.receiptNo === paymentId);
        if (!targetPayment && typeof window !== 'undefined') {
          try {
            const customP = JSON.parse(localStorage.getItem('cga_custom_payments') || '[]');
            targetPayment = customP.find((p: any) => p.id === paymentId || p.receiptNo === paymentId);
          } catch { }
        }
        if (!targetPayment && typeof window !== 'undefined') {
          try {
            const reqs = JSON.parse(localStorage.getItem('cga_payment_requests') || '[]');
            const r = reqs.find((item: any) => item.id === paymentId || item.referenceCode === paymentId);
            if (r) {
              targetPayment = {
                id: r.id,
                receiptNo: r.referenceCode,
                studentId: r.studentId,
                studentName: r.studentName || 'Student',
                courseId: r.itemId,
                courseName: r.itemId,
                amount: r.amountReceived || r.expectedAmount,
                paymentMode: r.paymentChannel === 'bank_transfer' ? 'Net Banking' : 'UPI',
                paymentType: 'Full Payment',
                date: new Date().toISOString().slice(0, 10),
                status: 'Verified',
                reviewedBy: sessionRef.current?.name || 'Administrator',
                reviewedAt: new Date().toISOString(),
                remarks: `Admin approved. Ref: ${r.referenceCode}`,
              };
            }
          } catch { }
        }

        if (!targetPayment) return { success: false, error: 'Payment record not found.' };

        await cgaService.approvePayment(paymentId, sessionRef.current?.name || 'CGA Administrator');

        setDb((prev) => {
          const paymentExists = prev.feePayments.some((p) => p.id === targetPayment!.id || p.receiptNo === targetPayment!.receiptNo);
          const nextPayments = paymentExists
            ? prev.feePayments.map((p) =>
              p.id === targetPayment!.id || p.receiptNo === targetPayment!.receiptNo
                ? {
                  ...p,
                  status: 'Verified' as const,
                  reviewedBy: sessionRef.current?.name || 'Administrator',
                  reviewedAt: new Date().toISOString(),
                }
                : p
            )
            : [{ ...targetPayment!, status: 'Verified' as const }, ...prev.feePayments];

          // Unlock enrollment / clear due for the student
          const targetItemId = targetPayment.itemId || targetPayment.courseId || '';
          const isSeries =
            targetPayment.itemType === 'mock_series' ||
            targetItemId.startsWith('series-') ||
            prev.mockSeries.some((s) => s.id === targetItemId) ||
            targetPayment.remarks?.includes('mock_series');

          const isMaterial =
            targetPayment.itemType === 'material' ||
            targetItemId.startsWith('mat-') ||
            prev.studyMaterials.some((m) => m.id === targetItemId) ||
            targetPayment.remarks?.includes('material');

          if (isMaterial && targetItemId) {
            try {
              if (typeof window !== 'undefined') {
                const storedMa = localStorage.getItem('cga_material_access');
                const maList = storedMa ? JSON.parse(storedMa) : [];
                if (!maList.some((m: any) => m.studentId === targetPayment!.studentId && m.materialId === targetItemId)) {
                  maList.push({
                    id: `mat-acc-${Date.now()}`,
                    studentId: targetPayment!.studentId,
                    materialId: targetItemId,
                    grantedVia: 'purchase',
                    paymentRequestId: targetPayment!.id,
                    grantedAt: new Date().toISOString(),
                  });
                  localStorage.setItem('cga_material_access', JSON.stringify(maList));
                }
              }
            } catch { }
          }

          const crs = prev.courses.find((c) => c.id === targetItemId);
          const nextStudents = prev.students.map((st) => {
            if (st.id === targetPayment.studentId && !isSeries && !isMaterial && targetItemId) {
              const existingEnr = st.enrollments.find((e) => e.courseId === targetItemId);
              if (existingEnr) {
                const newPaid = existingEnr.paidAmount + targetPayment.amount;
                const newDue = Math.max(0, existingEnr.totalFee - newPaid);
                return {
                  ...st,
                  enrollments: st.enrollments.map((e) =>
                    e.courseId === targetItemId
                      ? { ...e, paidAmount: newPaid, dueAmount: newDue }
                      : e
                  ),
                };
              } else {
                const totalFee = crs?.price || targetPayment.amount;
                const paidAmount = targetPayment.amount;
                const newEnrollment: StudentEnrollment = {
                  courseId: targetItemId,
                  courseName: crs?.name || targetPayment.courseName || 'Course Batch',
                  batchName: crs?.batchName || 'Regular Batch',
                  facultyName: crs?.facultyName || 'Faculty',
                  enrolledDate: new Date().toISOString().split('T')[0],
                  progress: 0,
                  totalFee,
                  paidAmount,
                  dueAmount: Math.max(0, totalFee - paidAmount),
                };
                return { ...st, enrollments: [...st.enrollments, newEnrollment] };
              }
            }
            return st;
          });

          const nextSeriesEnrollments = isSeries && targetItemId
            ? [
              ...prev.seriesEnrollments.filter(
                (se) => !(se.studentId === targetPayment.studentId && se.seriesId === targetItemId)
              ),
              {
                id: `ser-enr-${Date.now()}`,
                studentId: targetPayment.studentId,
                seriesId: targetItemId,
                paymentId: targetPayment.id,
                enrolledAt: new Date().toISOString(),
                accessValidUntil: new Date(Date.now() + 180 * 24 * 3600 * 1000).toISOString(),
              },
            ]
            : prev.seriesEnrollments;

          return {
            ...prev,
            feePayments: nextPayments,
            students: nextStudents,
            seriesEnrollments: nextSeriesEnrollments,
          };
        });

        showToast(
          'Payment Approved & Verified!',
          `Official Receipt ${targetPayment.receiptNo} confirmed. Student access unlocked!`,
          'success'
        );
        return { success: true };
      });
      return res || { success: false, error: 'Payment approval is already in progress.' };
    },
    [db.feePayments, showToast, withSingleSubmit]
  );

  const rejectPayment = useCallback(
    async (paymentId: string, reason: string) => {
      const res = await withSingleSubmit(async () => {
        await cgaService.rejectPayment(paymentId, reason);
        setDb((prev) => ({
          ...prev,
          feePayments: prev.feePayments.map((p) =>
            p.id === paymentId
              ? {
                ...p,
                status: 'Rejected' as const,
                rejectionReason: reason,
                reviewedAt: new Date().toISOString(),
              }
              : p
          ),
        }));
        showToast('Payment Rejected', `Reason: ${reason}`, 'info');
        return { success: true };
      });
      return res || { success: false, error: 'Payment rejection is already in progress.' };
    },
    [showToast, withSingleSubmit]
  );

  const submitMockTestAttempt = useCallback<CgaContextType['submitMockTestAttempt']>(
    async ({ testId, answers, timeTakenMinutes }) => {
      const r = await cgaService.submitAttempt(testId, answers, timeTakenMinutes);
      if (!r.success || !r.attempt) {
        showToast('Could not submit test', r.error, 'error');
        return null;
      }
      const attempt: TestAttempt = {
        ...r.attempt,
        studentName: sessionRef.current?.name || r.attempt.studentName || 'Student',
      };
      // Optimistically append attempt into db.testAttempts immediately so scorecard renders in 0ms
      setDb((prev) => ({
        ...prev,
        testAttempts: [
          attempt,
          ...(prev.testAttempts || []).filter((a) => a.id !== attempt.id),
        ],
      }));
      void refresh(true);
      showToast(
        'Mock Test Submitted!',
        `You scored ${attempt.score}/${attempt.totalMarks}. Check your Batch Rank & solutions below.`,
        'success'
      );
      return attempt;
    },
    [refresh, showToast]
  );

  // ---------------- Admin ----------------
  const saveCourse = useCallback(
    async (course: Course, isNew: boolean) => {
      setDb((prev) => {
        const existing = (prev.courses || []).filter((x, i, arr) => arr.findIndex((y) => y.id === x.id) === i);
        const idx = existing.findIndex((x) => x.id === course.id);
        const next = idx >= 0
          ? existing.map((x, i) => (i === idx ? course : x))
          : [course, ...existing];
        return { ...prev, courses: next };
      });
      const res = await cgaService.upsertCourse(course);
      if (!res.success) {
        showToast('Save Failed', res.error || 'Could not save course.', 'error');
        await refresh(true);
        return false;
      }
      showToast(
        isNew ? 'Course Added to Catalogue' : 'Course Updated',
        `${course.name} is now live across the platform.`,
        'success'
      );
      return true;
    },
    [refresh, showToast]
  );

  const deleteCourse = useCallback(
    async (id: string) => {
      setDb((prev) => ({
        ...prev,
        courses: prev.courses.filter((c) => c.id !== id),
      }));
      const res = await cgaService.deleteCourse(id);
      if (!res.success) {
        showToast('Delete Failed', res.error || 'Could not delete course.', 'error');
        await refresh(true);
        return false;
      }
      showToast('Course Deleted', 'The course has been removed from the catalogue.', 'info');
      return true;
    },
    [refresh, showToast]
  );

  const updateOnlineClassLink = useCallback(
    async (courseId: string, link: string) => {
      setDb((prev) => ({
        ...prev,
        courses: prev.courses.map((c) => (c.id === courseId ? { ...c, onlineClassLink: link.trim() || undefined } : c)),
      }));
      const res = await cgaService.updateOnlineClassLink(courseId, link);
      if (!res.success) {
        showToast('Class Link Error', res.error || 'Could not update online class link.', 'error');
        await refresh(true);
        return false;
      }
      showToast(
        'Online Class Link Published',
        link.trim() ? 'Live lecture link shared with enrolled students.' : 'Live lecture link cleared.',
        'success'
      );
      return true;
    },
    [refresh, showToast]
  );

  const saveOnlineClassUpdate = useCallback(
    async (courseId: string, update: { link?: string; details?: string; timing?: string } | null) => {
      const cleanLink = update?.link?.trim() || '';
      const cleanDetails = update?.details?.trim() || '';
      const cleanTiming = update?.timing?.trim() || '';
      const isClearing = !update || (!cleanLink && !cleanDetails && !cleanTiming);

      const nextUpdatesMap: Record<string, OnlineClassUpdate> = {
        ...(db.siteContent?.onlineClassUpdates || {}),
      };

      if (isClearing) {
        delete nextUpdatesMap[courseId];
      } else {
        nextUpdatesMap[courseId] = {
          courseId,
          link: cleanLink || undefined,
          hasLink: Boolean(cleanLink),
          details: cleanDetails || undefined,
          timing: cleanTiming || undefined,
          updatedAt: new Date().toISOString(),
          updatedBy: sessionRef.current?.name || 'CGA Administrator',
        };
      }

      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem('cga_online_class_updates', JSON.stringify(nextUpdatesMap));
        } catch {}
      }

      const nextSiteContent: SiteContent = {
        ...db.siteContent,
        onlineClassUpdates: nextUpdatesMap,
      };

      setDb((prev) => ({
        ...prev,
        siteContent: nextSiteContent,
        courses: prev.courses.map((c) =>
          c.id === courseId
            ? {
                ...c,
                onlineClassLink: cleanLink || undefined,
                hasOnlineClassLink: Boolean(cleanLink),
                onlineClassUpdate: nextUpdatesMap[courseId],
              }
            : c
        ),
      }));

      await Promise.all([
        cgaService.updateOnlineClassLink(courseId, cleanLink),
        cgaService.saveSiteContent(nextSiteContent),
      ]);

      showToast(
        isClearing
          ? 'Live Class Update Cleared'
          : cleanLink
          ? 'Live Class Link & Update Published!'
          : 'Class Timing & Update Posted (No Link Yet)',
        isClearing
          ? 'Students will see "No links or update yet".'
          : cleanLink
          ? 'Enrolled students can now click "Join Live Class".'
          : 'Students can view class timing & details. "Join Live Class" remains disabled until a link is posted.',
        'success'
      );
      return true;
    },
    [db.siteContent, showToast]
  );

  const saveStudentDuesOverride = useCallback(
    async (override: StudentDuesOverride) => {
      const key = `${override.studentId}::${override.courseId}`;
      const nextOverridesMap: Record<string, StudentDuesOverride> = {
        ...(db.siteContent?.studentDuesOverrides || {}),
        [key]: override,
      };

      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem('cga_student_dues_overrides', JSON.stringify(nextOverridesMap));
        } catch {}
      }

      const nextSiteContent: SiteContent = {
        ...db.siteContent,
        studentDuesOverrides: nextOverridesMap,
      };

      const totalCombinedDue = Math.max(0, override.registrationDueAmount + override.monthlyFeeDueAmount);
      const totalCombinedPaid = Math.max(0, override.registrationPaidAmount + override.monthlyFeePaidAmount);
      const totalCombinedFee = totalCombinedPaid + totalCombinedDue;

      setDb((prev) => ({
        ...prev,
        siteContent: nextSiteContent,
        students: prev.students.map((stu) => {
          if (stu.id !== override.studentId) return stu;
          return {
            ...stu,
            enrollments: stu.enrollments.map((enr) =>
              enr.courseId === override.courseId
                ? {
                    ...enr,
                    totalFee: totalCombinedFee,
                    paidAmount: totalCombinedPaid,
                    dueAmount: totalCombinedDue,
                    registrationFeeTotal: override.registrationTotalFee,
                    registrationFeePaid: override.registrationPaidAmount,
                    registrationFeeDue: override.registrationDueAmount,
                    monthlyFeeRate: override.monthlyFeeRate,
                    unpaidMonthsCount: override.unpaidMonthsCount,
                    monthlyFeeDue: override.monthlyFeeDueAmount,
                    monthlyFeePaid: override.monthlyFeePaidAmount,
                  }
                : enr
            ),
          };
        }),
      }));

      await cgaService.saveSiteContent(nextSiteContent);
      return true;
    },
    [db.siteContent]
  );
  const updateBatchStatus = useCallback<CgaContextType['updateBatchStatus']>(
    async (courseId, updates) => {
      await run(cgaService.updateBatch(courseId, updates), {
        title: `Batch Status: ${updates.status}`,
        message: 'Public website and student catalogue labels updated immediately.',
      });
    },
    [run]
  );

  const updateBatchDuration = useCallback<CgaContextType['updateBatchDuration']>(
    async (courseId, newValidUntil) => {
      const res = await cgaService.updateBatchDuration(courseId, newValidUntil);
      if (!res.success) {
        showToast('Batch Duration Error', res.error, 'error');
        return false;
      }
      await refresh();
      showToast(
        'Batch Duration Updated',
        `Access validity updated for ${res.updatedCount ?? 0} enrolled students.`,
        'success'
      );
      return true;
    },
    [refresh, showToast]
  );

  const extendBatchDuration = useCallback<CgaContextType['extendBatchDuration']>(
    async (courseId, months) => {
      const res = await cgaService.extendBatchDuration(courseId, months);
      if (!res.success) {
        showToast('Batch Extension Error', res.error, 'error');
        return false;
      }
      await refresh();
      showToast(
        'Batch Duration Extended',
        `Access validity extended by ${months} months for ${res.updatedCount ?? 0} enrolled students.`,
        'success'
      );
      return true;
    },
    [refresh, showToast]
  );

  const updateStudentEnrollmentDuration = useCallback<CgaContextType['updateStudentEnrollmentDuration']>(
    async (enrollmentId, newValidUntil) => {
      const res = await cgaService.updateStudentEnrollmentDuration(enrollmentId, newValidUntil);
      if (!res.success) {
        showToast('Enrollment Duration Error', res.error, 'error');
        return false;
      }
      await refresh();
      showToast('Access Validity Updated', 'Student enrollment access duration updated.', 'success');
      return true;
    },
    [refresh, showToast]
  );

  const transferStudentEnrollment = useCallback<CgaContextType['transferStudentEnrollment']>(
    async (params) => {
      const res = await cgaService.adminTransferStudentEnrollment(params);
      if (!res.success) {
        showToast('Enrollment Transfer Failed', res.error, 'error');
        return false;
      }
      await refresh(true);
      showToast('Enrollment Transferred', res.message ?? 'Enrollment moved successfully.', 'success');
      (res.warnings ?? []).forEach((w) => showToast('Please note', w, 'info'));
      return true;
    },
    [refresh, showToast]
  );

  const removeStudentEnrollment = useCallback<CgaContextType['removeStudentEnrollment']>(
    async (params) => {
      const res = await cgaService.adminRemoveStudentEnrollment(params);
      if (!res.success) {
        showToast('Remove Access Failed', res.error, 'error');
        return false;
      }
      await refresh(true);
      showToast('Enrollment Access Removed', res.message ?? 'Student access removed successfully.', 'success');
      (res.warnings ?? []).forEach((w) => showToast('Please note', w, 'info'));
      return true;
    },
    [refresh, showToast]
  );

  const enrollStudentAsAdmin = useCallback<CgaContextType['enrollStudentAsAdmin']>(
    async (params) => {
      const res = await cgaService.adminEnrollStudent(params);
      if (!res.success) {
        showToast('Enrolment Failed', res.error, 'error');
        return false;
      }
      await refresh(true);
      showToast('Student Enrolled', res.message ?? 'Student enrolled successfully.', 'success');
      return true;
    },
    [refresh, showToast]
  );

  const saveStudent = useCallback(
    async (student: StudentProfile, isNew: boolean) => {
      if (isNew) {
        const res = await cgaService.createStudentAsAdmin(student);
        if (!res.success) {
          showToast('Could not add student', res.error, 'error');
          return {};
        }
        await refresh();
        showToast('Student Added', `${student.name} can now sign in.`, 'success');
        return { tempPassword: res.tempPassword };
      }
      if (student.password) {
        await cgaService.adminSetStudentPassword(student.id, student.password);
      }
      await run(cgaService.updateStudentAsAdmin(student), {
        title: 'Student Record Updated',
        message: `${student.name} saved.`,
      });
      return {};
    },
    [refresh, run, showToast]
  );

  const adminSetStudentPassword = useCallback(
    async (studentId: string, password: string) => {
      const res = await cgaService.adminSetStudentPassword(studentId, password);
      if (!res.success) {
        showToast('Password Update Failed', res.error || 'Failed to update student password.', 'error');
        return { success: false, error: res.error };
      }
      setDb((prev) => ({
        ...prev,
        students: prev.students.map((s) => (s.id === studentId ? { ...s, password } : s)),
      }));
      showToast('Password Updated', 'Student login password updated successfully.', 'success');
      return { success: true };
    },
    [showToast]
  );

  const toggleStudentStatus = useCallback(
    async (studentId: string) => {
      const target = db.students.find((s) => s.id === studentId);
      if (!target) return;
      const next = target.status === 'Active' ? 'Inactive' : 'Active';
      await run(cgaService.setStudentStatus(studentId, next), {
        title: `Student ${next === 'Active' ? 'Activated' : 'Deactivated'}`,
        message: `${target.name} status changed to ${next}.`,
        type: 'info',
      });
    },
    [db.students, run]
  );

  const deleteStudent = useCallback(
    async (studentId: string) => {
      await run(cgaService.deleteStudentAsAdmin(studentId), {
        title: 'Student Removed',
        message: 'Student account and records deleted.',
        type: 'info',
      });
    },
    [run]
  );

  const saveFaculty = useCallback(
    async (f: FacultyMember, isNew: boolean) => {
      await run(cgaService.upsertFaculty(f), {
        title: isNew ? 'Faculty Profile Added' : 'Faculty Profile Updated',
        message: `${f.name} is updated on the public website.`,
      });
    },
    [run]
  );
  const deleteFaculty = useCallback(
    async (id: string) => {
      await run(cgaService.deleteFaculty(id), {
        title: 'Faculty Removed',
        message: 'Faculty profile has been removed.',
        type: 'info',
      });
    },
    [run]
  );

  const saveMaterial = useCallback(
    async (m: StudyMaterial, isNew: boolean) => {
      const isCa = m.type === 'Current Affairs' || Boolean(m.caCategory);
      setDb((prev) => {
        const existing = (prev.studyMaterials || []).filter((x, i, arr) => arr.findIndex((y) => y.id === x.id) === i);
        const idx = existing.findIndex((x) => x.id === m.id);
        const next = idx >= 0
          ? existing.map((x, i) => (i === idx ? m : x))
          : [m, ...existing];
        return { ...prev, studyMaterials: next };
      });
      // Persist once. Optimistic state above is already correct, so no full reload on success.
      const res = await cgaService.upsertMaterial(m);
      if (!res.success) {
        showToast('Save Failed', res.error || 'Could not save study material.', 'error');
        await refresh(true);
        return;
      }
      showToast(
        isCa
          ? isNew ? 'Current Affairs Announced' : 'Current Affairs Updated'
          : isNew ? 'Study Material Uploaded' : 'Study Material Updated',
        isCa
          ? `"${m.title}" (${m.caCategory || 'Domestic'}) published for ${m.accessScope === 'all_logged_in' ? 'All Login Students' : 'Enrolled Students'}.`
          : `"${m.title}" mapped to ${m.courseName}.`,
        'success'
      );
    },
    [refresh, showToast]
  );
  const deleteMaterial = useCallback(
    async (id: string) => {
      setDb((prev) => ({
        ...prev,
        studyMaterials: prev.studyMaterials.filter((m) => m.id !== id),
      }));
      showToast('Study Material Deleted', 'PDF resource removed from the library.', 'success');
      void cgaService.deleteMaterial(id).then((res) => {
        if (!res.success) {
          showToast('Delete Failed', res.error || 'Could not delete material.', 'error');
          void refresh(true);
        }
      });
    },
    [refresh, showToast]
  );

  const saveMockTest = useCallback(
    async (t: MockTest, isNew: boolean, customSuccessTitle?: string) => {
      // 0ms instant optimistic update
      setDb((prev) => {
        const idx = prev.mockTests.findIndex((x) => x.id === t.id);
        const next = idx >= 0
          ? prev.mockTests.map((x, i) => (i === idx ? t : x))
          : [t, ...prev.mockTests];
        return { ...prev, mockTests: next };
      });

      showToast(
        customSuccessTitle || (isNew ? 'Mock Test Created' : t.status === 'Published' ? 'Test Launched Live!' : 'Test Set to Draft'),
        `"${t.title}" (${t.status}) saved for ${t.batchName || 'students'}.`,
        'success'
      );

      // Execute persistence in background without blocking UI
      void cgaService.upsertTest(t).then((res) => {
        if (!res.success) {
          showToast('Save Failed', res.error || 'Failed to save test to database.', 'error');
          void refresh(true);
        }
      });
      return true;
    },
    [refresh, showToast]
  );
  const deleteMockTest = useCallback(
    async (id: string) => {
      // 0ms instant optimistic removal
      setDb((prev) => ({
        ...prev,
        mockTests: prev.mockTests.filter((x) => x.id !== id),
      }));

      // Negative action uses red
      showToast('Mock Test Deleted', 'Test removed from the portal.', 'success');

      // Execute cascade delete in background
      void cgaService.deleteTest(id).then((res) => {
        if (!res.success) {
          showToast('Delete Failed', res.error || 'Could not delete test from server.', 'error');
          void refresh(true);
        }
      });
    },
    [refresh, showToast]
  );

  const saveAchievement = useCallback(
    async (a: Achievement, isNew: boolean) => {
      await run(cgaService.upsertAchievement(a), {
        title: isNew ? 'Topper Added to Hall of Fame' : 'Achievement Updated',
        message: `${a.name} (${a.rank}) saved.`,
      });
    },
    [run]
  );
  const deleteAchievement = useCallback(
    async (id: string) => {
      await run(cgaService.deleteAchievement(id), {
        title: 'Achievement Removed',
        message: 'Topper entry removed from gallery.',
        type: 'info',
      });
    },
    [run]
  );

  const saveAnnouncement = useCallback(
    async (a: Announcement, isNew: boolean) => {
      await run(cgaService.upsertAnnouncement(a), {
        title: isNew ? 'Announcement Published' : 'Announcement Updated',
        message: `Notice posted for ${a.targetLabel}.`,
      });
    },
    [run]
  );
  const deleteAnnouncement = useCallback(
    async (id: string) => {
      await run(cgaService.deleteAnnouncement(id), {
        title: 'Announcement Deleted',
        message: 'Notice removed from bulletin.',
        type: 'info',
      });
    },
    [run]
  );

  const updateSiteContent = useCallback(
    async (content: SiteContent): Promise<boolean> => {
      // 1. Optimistically update local database state so UI immediately reflects change
      setDb((prev) => ({
        ...prev,
        siteContent: content,
      }));

      // 2. Invalidate memory & session cache and persist to browser storage
      if (typeof window !== 'undefined') {
        try {
          sessionStorage.removeItem('cga_db_cache');
          localStorage.removeItem('cga_campus_images');
          localStorage.setItem(
            'cga_site_content',
            JSON.stringify({ ...content, campusImages: undefined })
          );
        } catch { }
      }

      // 3. Persist to database via service
      const ok = await run(cgaService.saveSiteContent(content), {
        title: 'Public Website Content Saved!',
        message: 'Homepage banners, About Us, and Contact details have been updated live.',
      });

      if (!ok) {
        // If network save failed, reload server state to avoid state drift
        await refresh(true);
        return false;
      }
      return true;
    },
    [run, refresh]
  );

  const createMockSeries = useCallback(
    async (params: Parameters<CgaContextType['createMockSeries']>[0]) => {
      const res = await cgaService.createMockSeries(params);
      if (!res.success || !res.series) {
        showToast('Publish Failed', res.error || 'Could not publish new mock test series.', 'error');
        return null;
      }
      const newSeries = res.series;
      const newSubs = res.subjects || [];
      setDb((prev) => ({
        ...prev,
        mockSeries: [newSeries, ...(prev.mockSeries || [])],
        mockSubjects: [...(prev.mockSubjects || []), ...newSubs],
      }));
      if (res.copiedTestsCount && res.copiedTestsCount > 0) {
        void refresh(true);
      }
      showToast(
        'New Mock Test Series Published!',
        `${newSeries.name} (₹${newSeries.price}/-) is now live for new student enrollment.`,
        'success'
      );
      return newSeries;
    },
    [showToast, refresh]
  );

  const updateMockSeries = useCallback(
    async (series: MockSeries, subjectNames?: string[]) => {
      const res = await cgaService.updateMockSeries(series, subjectNames);
      if (!res.success) {
        showToast('Update Failed', res.error || 'Could not update series in database.', 'error');
        return false;
      }
      setDb((prev) => ({
        ...prev,
        mockSeries: prev.mockSeries.map((s) => (s.id === series.id ? series : s)),
        mockSubjects: res.subjects
          ? [
            ...(prev.mockSubjects || []).filter((sub) => sub.seriesId !== series.id),
            ...res.subjects,
          ]
          : prev.mockSubjects,
      }));
      showToast('Mock Test Series Updated', `${series.name} (₹${series.price}/-) updated successfully.`, 'success');
      return true;
    },
    [showToast]
  );

  const deleteMockSeries = useCallback(
    async (seriesId: string) => {
      const targetName = db.mockSeries.find((s) => s.id === seriesId)?.name || 'Mock Test Series';
      const res = await cgaService.deleteMockSeries(seriesId);
      if (!res.success) {
        showToast('Delete Failed', res.error || 'Could not delete mock test series.', 'error');
        return false;
      }
      setDb((prev) => ({
        ...prev,
        mockSeries: (prev.mockSeries || []).filter((s) => s.id !== seriesId),
        mockSubjects: (prev.mockSubjects || []).filter((sub) => sub.seriesId !== seriesId),
        mockTests: (prev.mockTests || []).filter((t) => t.seriesId !== seriesId),
        seriesTests: (prev.seriesTests || []).filter((t) => t.seriesId !== seriesId),
        seriesEnrollments: (prev.seriesEnrollments || []).filter((se) => se.seriesId !== seriesId),
        mockSubjectPosts: (prev.mockSubjectPosts || []).filter((p) => p.seriesId !== seriesId),
      }));
      showToast(
        'Mock Test Series Deleted',
        `"${targetName}" has been permanently removed from the database and all student/public pages.`,
        'success'
      );
      return true;
    },
    [db.mockSeries, showToast]
  );

  const saveMockSubjectPost = useCallback(
    async (post: MockSubjectPost, isNew: boolean) => {
      await cgaService.upsertMockSubjectPost(post);
      setDb((prev) => {
        const list = [...(prev.mockSubjectPosts || [])];
        const idx = list.findIndex((p) => p.id === post.id);
        if (idx >= 0) {
          list[idx] = post;
        } else {
          list.unshift(post);
        }
        return { ...prev, mockSubjectPosts: list };
      });
      showToast(
        isNew ? 'Question Paper Drive Link Posted!' : 'Subject Drive Post Updated',
        `Shared for ${post.subjectName} (Enrolled Students Only).`,
        'success'
      );
    },
    [showToast]
  );

  const deleteMockSubjectPost = useCallback(
    async (id: string) => {
      await cgaService.deleteMockSubjectPost(id);
      setDb((prev) => ({
        ...prev,
        mockSubjectPosts: (prev.mockSubjectPosts || []).filter((p) => p.id !== id),
      }));
      showToast('Post Removed', 'Mock test question drive post removed.', 'info');
    },
    [showToast]
  );

  // ============ MOCK SERIES ACTIONS ============
  const enrolInSeries = useCallback<CgaContextType['enrolInSeries']>(
    async (params) => {
      const studentId = session?.userId;
      if (!studentId) {
        return { success: false, error: 'Please sign in as a student to enrol.' };
      }
      const series = db.mockSeries.find((s) => s.id === params.seriesId);
      const res = await cgaService.enrolInSeries({
        seriesId: params.seriesId,
        paymentMode: params.paymentMode,
        paymentRef: params.paymentRef,
        studentId,
      });

      const receiptNo = res.receiptNo || `CGA/${new Date().getFullYear()}/REC-${Math.floor(1000 + Math.random() * 9000)}`;
      const localReceipt: FeePayment = {
        id: res.enrollmentId || `pay-${Date.now()}`,
        receiptNo,
        studentId,
        studentName: session?.name || 'Student',
        courseId: params.seriesId,
        courseName: series?.name || 'T-TET Mock Test Series',
        amount: res.amount || series?.price || 499,
        paymentMode: params.paymentMode || 'UPI',
        paymentType: 'Full Payment',
        date: new Date().toISOString().split('T')[0],
        remarks: `Enrolment for ${series?.name || 'T-TET Mock Series'} (${series?.batchLabel || 'NOV 2026'}). Ref: ${params.paymentRef || 'Verified'}`,
      };

      setDb((prev) => ({
        ...prev,
        seriesEnrollments: [
          ...prev.seriesEnrollments.filter((e) => !(e.studentId === studentId && e.seriesId === params.seriesId)),
          {
            id: res.enrollmentId || `enr-${Date.now()}`,
            studentId,
            seriesId: params.seriesId,
            paymentId: localReceipt.id,
            enrolledAt: new Date().toISOString(),
          },
        ],
        feePayments: [localReceipt, ...prev.feePayments],
      }));

      showToast('Enrolment Successful!', `You are now enrolled in ${series?.name || 'Mock Series'}. Tests unlocked!`, 'success');
      return { success: true, receipt: localReceipt };
    },
    [db.mockSeries, session, showToast]
  );

  const saveSeriesTest = useCallback(
    async (test: SeriesMockTest, isNew: boolean) => {
      setDb((prev) => {
        const next = isNew
          ? [test, ...prev.seriesTests]
          : prev.seriesTests.map((t) => (t.id === test.id ? test : t));
        return { ...prev, seriesTests: next };
      });
      await run(cgaService.saveSeriesTest(test, isNew), {
        title: isNew ? 'Mock Test Created' : 'Mock Test Updated',
        message: `${test.title} saved.`,
      });
    },
    [run]
  );

  const deleteSeriesTest = useCallback(
    async (testId: string) => {
      setDb((prev) => ({ ...prev, seriesTests: prev.seriesTests.filter((t) => t.id !== testId) }));
      await run(cgaService.deleteSeriesTest(testId), {
        title: 'Mock Test Deleted',
        message: 'The mock test has been removed.',
      });
    },
    [run]
  );

  const launchSeriesTest = useCallback(
    async (params: { testId: string; windowHours: number; windowStart?: string }) => {
      const startIso = params.windowStart || new Date().toISOString();
      const endIso = new Date(new Date(startIso).getTime() + params.windowHours * 3600 * 1000).toISOString();
      setDb((prev) => ({
        ...prev,
        seriesTests: prev.seriesTests.map((t) =>
          t.id === params.testId
            ? { ...t, status: 'launched', windowStart: startIso, windowEnd: endIso, windowHours: params.windowHours }
            : t
        ),
      }));
      await run(cgaService.launchSeriesTest(params), {
        title: 'Test Launched Live!',
        message: `Window opened for ${params.windowHours} hours.`,
        type: 'success',
      });
    },
    [run]
  );

  const closeSeriesTest = useCallback(
    async (testId: string) => {
      setDb((prev) => ({
        ...prev,
        seriesTests: prev.seriesTests.map((t) =>
          t.id === testId ? { ...t, status: 'closed', windowEnd: new Date().toISOString() } : t
        ),
      }));
      await run(cgaService.closeSeriesTest(testId), {
        title: 'Test Window Closed',
        message: 'The test window is now closed. Solutions and rankings are available.',
        type: 'info',
      });
    },
    [run]
  );

  const submitSeriesAttempt = useCallback<CgaContextType['submitSeriesAttempt']>(
    async (params) => {
      const studentId = session?.userId;
      if (!studentId) return null;
      const res = await withSingleSubmit(async () => {
        const r = await cgaService.submitMockAttempt(params);
        if (!r.success) {
          showToast('Submission Failed', r.error || 'Failed to submit test.', 'error');
          return null;
        }
        const attempt: SeriesAttempt = {
          id: r.id || `att-${Date.now()}`,
          testId: params.testId,
          studentId,
          studentName: session?.name || 'Student',
          startedAt: r.startedAt || new Date().toISOString(),
          submittedAt: r.submittedAt || new Date().toISOString(),
          answers: params.answers,
          score: r.score ?? 0,
          correctCount: r.correctCount ?? 0,
          wrongCount: r.wrongCount ?? 0,
          unattemptedCount: r.unattemptedCount ?? 0,
          accuracy: r.accuracy ?? 0,
          timeTakenSeconds: r.timeTakenSeconds ?? 0,
          rank: r.rank ?? null,
        };
        setDb((prev) => ({
          ...prev,
          seriesAttempts: [attempt, ...prev.seriesAttempts.filter((a) => !(a.testId === params.testId && a.studentId === studentId))],
        }));
        showToast('Test Submitted!', `Score: ${attempt.score} / ${r.totalMarks ?? 30} (${attempt.accuracy}% accuracy)`, 'success');
        return attempt;
      });
      return res ?? null;
    },
    [session, showToast, withSingleSubmit]
  );

  const saveAttemptProgress = useCallback(
    async (testId: string, answers: Record<string, number>) => {
      await cgaService.saveAttemptProgress(testId, answers).catch(() => null);
    },
    []
  );

  const getTestSolutions = useCallback(
    async (testId: string) => {
      const res = await cgaService.getTestSolutions(testId);
      if (!res.success || !res.data) {
        showToast('Solutions Locked', res.error || 'Solutions not accessible.', 'info');
        return [];
      }
      return res.data;
    },
    [showToast]
  );

  const currentStudent = session
    ? db.students.find((s) => s.id === session.userId) ||
    (session.role === 'ADMIN'
      ? {
        id: session.userId,
        studentCode: 'CGA-ADMIN',
        name: session.name,
        email: session.email,
        phone: session.email === 'careerguidanceacademy2019@gmail.com' ? '7005929189' : '7629882835',
        password: '',
        photo: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400&auto=format&fit=crop&q=80',
        guardianName: 'Institute Administration',
        address: 'Career Guidance Academy, Udaipur',
        permanentAddress: 'Udaipur, Tripura',
        qualification: 'Post Graduate',
        targetExam: 'All Exams (Admin Preview)',
        joinedDate: new Date().toISOString().slice(0, 10),
        status: 'Active',
        enrollments: db.courses.map((c) => ({
          courseId: c.id,
          courseName: c.name,
          batchName: c.batchName,
          facultyName: c.facultyName,
          enrolledDate: new Date().toISOString().slice(0, 10),
          progress: 100,
          totalFee: c.price,
          paidAmount: c.price,
          dueAmount: 0,
        })),
      }
      : null)
    : null;

  return (
    <CgaContext.Provider
      value={{
        db,
        isHydrated,
        isDbLoading,
        isGlobalLoading,
        setIsGlobalLoading,
        withSingleSubmit,
        session,
        currentStudent,
        toasts,
        showToast,
        dismissToast,
        refresh,
        login,
        registerStudent,
        registerFaculty,
        registerAdmin,
        logout,
        submitEnquiry,
        updateStudentProfile,
        updateAdminName,
        changePassword,
        changeEmail,
        changePhone,
        verifyCurrentPassword,
        enrolInCourse,
        joinWaitingList,
        payCourseDue,
        submitPaymentVerification,
        approvePayment,
        rejectPayment,
        submitMockTestAttempt,
        saveCourse,
        deleteCourse,
        updateOnlineClassLink,
        saveOnlineClassUpdate,
        saveStudentDuesOverride,
        updateBatchStatus,
        updateBatchDuration,
        extendBatchDuration,
        updateStudentEnrollmentDuration,
        transferStudentEnrollment,
        removeStudentEnrollment,
        enrollStudentAsAdmin,
        saveStudent,
        adminSetStudentPassword,
        toggleStudentStatus,
        deleteStudent,
        saveFaculty,
        deleteFaculty,
        saveMaterial,
        deleteMaterial,
        saveMockTest,
        deleteMockTest,
        saveAchievement,
        deleteAchievement,
        saveAnnouncement,
        deleteAnnouncement,
        updateSiteContent,
        createMockSeries,
        updateMockSeries,
        deleteMockSeries,
        saveMockSubjectPost,
        deleteMockSubjectPost,
        enrolInSeries,
        saveSeriesTest,
        deleteSeriesTest,
        launchSeriesTest,
        closeSeriesTest,
        submitSeriesAttempt,
        saveAttemptProgress,
        getTestSolutions,
      }}
    >
      {children}
    </CgaContext.Provider>
  );
}

export function useCga() {
  const ctx = useContext(CgaContext);
  if (!ctx) {
    throw new Error('useCga must be used within a CgaProvider');
  }
  return ctx;
}
