import type { SupabaseClient } from '@supabase/supabase-js';
import {
  CgaDatabase,
  INITIAL_SEED_DATA,
  Course,
  FacultyMember,
  Achievement,
  StudyMaterial,
  MockTest,
  MCQQuestion,
  TestAttempt,
  FeePayment,
  StudentProfile,
  StudentEnrollment,
  Announcement,
  SiteContent,
  EnquiryItem,
  MockSeries,
  MockSubject,
  SeriesMockTest,
  SeriesQuestion,
  SeriesAttempt,
  MockSubjectPost,
  OnlineClassUpdate,
  StudentDuesOverride,
} from '@/data/initialSeedData';
import { getSupabase } from '@/lib/supabase/client';
import { parseIdentifier, getFacultyAvatarUrl, normalizePhone, isEmail } from '@/lib/names';
import { PAYMENT_SETTINGS } from '@/config/paymentSettings';
import {
  deviceCacheGet,
  deviceCacheSet,
  deviceCacheRemove,
  deviceCacheClearByPrefix,
} from '@/lib/deviceCache';

export type PortalRole = 'STUDENT' | 'FACULTY' | 'ADMIN';

export interface AuthSession {
  role: PortalRole;
  userId: string;
  name: string;
  email: string;
}

export interface RegisterPayload {
  name: string;
  email: string;
  phone: string;
  password: string;
  guardianName: string;
  address: string;
  permanentAddress?: string;
  qualification: string;
  targetExam: string;
}

export interface FacultyRegisterPayload {
  name: string;
  designation: string;
  qualification: string;
  experience: string;
  achievements: string;
  workAbility: boolean;
  email: string;
  phone: string;
  password: string;
}

export interface AdminRegisterPayload {
  name: string;
  email: string;
  phone: string;
  password: string;
}

export interface AllowlistEntry {
  id: string;
  identifier: string;
  role: 'admin' | 'faculty';
  note: string;
  createdAt: string;
}

export interface AdminAccessEntry {
  id: string;
  profileId: string | null;
  allowlistId: string | null;
  name: string;
  email: string;
  position: 'Director' | 'Office Help';
  isDirector: boolean;
  emailVerified: boolean;
  status: 'Active' | 'Pending Email Verification';
  createdAt: string;
}

export interface PendingAdminApplication {
  id: string;
  name: string;
  email: string;
  phone: string;
  status: string;
  createdAt: string;
}

export interface FacultyAccount {
  profileId: string;
  facultyId: string | null;
  name: string;
  email: string;
  phone: string;
  designation: string;
  qualification: string;
  experience: string;
  achievements: string;
  workAbility: string;
  subject?: string;
  status: 'Active' | 'Inactive' | 'Pending';
  approvalStatus: 'Pending' | 'Approved' | 'Rejected';
  createdAt: string;
}

const ROLE_MAP: Record<string, PortalRole> = { admin: 'ADMIN', faculty: 'FACULTY', student: 'STUDENT' };
export const PORTAL_HOME: Record<PortalRole, string> = {
  ADMIN: '/admin/dashboard',
  FACULTY: '/faculty-portal',
  STUDENT: '/student/dashboard',
};

export type ServiceResult<T = unknown> = {
  success: boolean;
  error?: string;
  data?: T;
} & (T extends unknown[] ? { items?: T } : Partial<T>);

export interface EnrolSeriesData {
  receiptNo: string;
  amount: number;
  enrollmentId: string;
}

export interface QuestionsData {
  testId: string;
  title: string;
  durationMinutes: number;
  totalMarks: number;
  negativeMarking: number;
  windowEnd?: string;
  serverNow: string;
  startedAt: string;
  savedAnswers: Record<string, number>;
  questions: SeriesQuestion[];
}

/** Database shown before data finishes loading (no demo records). */
export const EMPTY_DATABASE: CgaDatabase = {
  siteContent: INITIAL_SEED_DATA.siteContent,
  courses: [],
  faculty: [],
  achievements: [],
  studyMaterials: [],
  mockTests: [],
  testAttempts: [],
  students: [],
  feePayments: [],
  announcements: [],
  enquiries: [],
  mockSeries: [],
  mockSubjects: [],
  seriesTests: [],
  seriesEnrollments: [],
  seriesAttempts: [],
  mockSubjectPosts: [],
};

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

const formatStamp = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

const msg = (e: { message?: string } | null | undefined, fallback: string) => {
  const m = e?.message || fallback;
  // Postgres "raise exception" text is already user-friendly.
  return m;
};

// ---------------------------------------------------------------- mappers
const toFaculty = (r: Row): FacultyMember => ({
  id: r.id,
  name: r.name,
  designation: r.designation || undefined,
  subject: r.subject,
  qualification: r.qualification ?? '',
  experience: r.experience ?? '',
  photo: r.photo || getFacultyAvatarUrl(r.name),
  bio: r.bio ?? '',
  specializationTags: r.specialization_tags ?? [],
  achievements: r.achievements ?? '',
  workAbility: r.work_ability ?? '',
});

const toCourse = (r: Row, facultyName: string, materialIds: string[]): Course => ({
  id: r.id,
  name: r.name,
  mode: (r.mode as Course['mode']) ?? 'Offline',
  category: r.category,
  subCategory: r.sub_category,
  board: r.board ?? undefined,
  classLevel: r.class_level ?? undefined,
  description: r.description,
  syllabusHighlights: r.syllabus_highlights ?? [],
  price: Number(r.price),
  monthlyFee: r.monthly_fee != null ? Number(r.monthly_fee) : undefined,
  instalmentAvailable: r.instalment_available,
  firstInstalment: Number(r.first_instalment),
  facultyId: r.faculty_id ?? '',
  facultyName: r.faculty_name || facultyName,
  batchName: r.batch_name,
  batchSize: r.batch_size,
  seatsAvailable: r.seats_available,
  waitingListCount: r.waiting_list_count,
  duration: r.duration,
  startDate: r.start_date,
  schedule: r.schedule,
  status: r.status,
  featured: r.featured,
  linkedMaterialIds: materialIds,
  materialDelivery: r.material_delivery ?? (r.mode === 'Online' ? 'View-Only Softcopy' : 'Printed Physical Copies + View-Only Softcopy'),
  onlineClassLink: r.online_class_link ?? undefined,
  hasOnlineClassLink: Boolean(r.has_online_class_link || (r.online_class_link && String(r.online_class_link).trim().length > 0)),
  bundledMaterialIds: r.bundled_material_ids ?? [],
  bundledTestIds: r.bundled_test_ids ?? [],
  isPackageBundle: Boolean(r.is_package_bundle),
});

const fromCourse = (c: Course): Row => ({
  id: c.id,
  name: c.name,
  mode: c.mode ?? 'Offline',
  category: c.category,
  sub_category: c.subCategory,
  board: c.board ?? null,
  class_level: c.classLevel ?? null,
  description: c.description,
  syllabus_highlights: c.syllabusHighlights,
  price: c.price,
  monthly_fee: c.monthlyFee ?? null,
  instalment_available: c.instalmentAvailable,
  first_instalment: c.firstInstalment,
  faculty_id: c.facultyId || null,
  faculty_name: c.facultyName || null,
  batch_name: c.batchName,
  batch_size: c.batchSize,
  seats_available: c.seatsAvailable,
  waiting_list_count: c.waitingListCount,
  duration: c.duration,
  start_date: c.startDate,
  schedule: c.schedule,
  status: c.status,
  featured: !!c.featured,
  material_delivery: c.materialDelivery ?? null,
  online_class_link: c.onlineClassLink ?? null,
  bundled_material_ids: c.bundledMaterialIds ?? [],
  bundled_test_ids: c.bundledTestIds ?? [],
  is_package_bundle: Boolean(c.isPackageBundle),
});

const toMaterial = (r: Row, courseName: string, seriesName?: string): StudyMaterial => {
  const isMockTestPdf = r.type === 'Mock Test PDF' || Boolean(r.series_id || r.seriesId);
  const isCurrentAffairs =
    !isMockTestPdf && Boolean(r.ca_category || r.caCategory || r.type === 'Current Affairs');
  return {
    id: r.id,
    title: r.title,
    courseId: r.course_id,
    courseName,
    seriesId: r.series_id || r.seriesId || undefined,
    seriesName: seriesName || (isMockTestPdf ? courseName : undefined),
    type: isMockTestPdf ? 'Mock Test PDF' : isCurrentAffairs ? 'Current Affairs' : r.type,
    caCategory: isCurrentAffairs ? (r.ca_category || r.caCategory || undefined) : undefined,
    driveLink: r.drive_link || r.driveLink || undefined,
    accessScope: r.access_scope || r.accessScope || 'enrolled',
    subject: r.subject || undefined,
    price: r.price !== undefined && r.price !== null ? Number(r.price) : 0,
    author: r.author,
    pages: r.pages,
    fileSize: r.file_size,
    uploadedDate: r.uploaded_date,
    description: r.description,
    previewSections: r.preview_sections ?? [],
  };
};

const toTest = (r: Row, courseName: string, isStudent = false, hasSubmitted = false): MockTest => {
  const allQs: MCQQuestion[] = r.questions ?? [];
  const groupMap = new Map<string, any>();

  if (Array.isArray(r.question_groups || r.questionGroups)) {
    for (const g of r.question_groups || r.questionGroups) {
      if (g && g.id) {
        groupMap.set(g.id, {
          id: g.id,
          testId: r.id,
          position: g.position || groupMap.size + 1,
          passageText: g.passageText || g.passage_text || '',
          imagePath: g.imagePath || g.image_path || null,
          imageAlt: g.imageAlt || g.image_alt || null,
        });
      }
    }
  }

  for (const q of allQs) {
    if (q && q.groupId && q.passageText && !groupMap.has(q.groupId)) {
      groupMap.set(q.groupId, {
        id: q.groupId,
        testId: r.id,
        position: groupMap.size + 1,
        passageText: q.passageText,
        imagePath: q.passageImagePath || null,
        imageAlt: q.passageTitle || 'Comprehension Passage',
      });
    }
  }

  const questions: MCQQuestion[] =
    isStudent && !hasSubmitted
      ? allQs.map((q) => ({
          id: q.id,
          question: q.question,
          questionBn: q.questionBn,
          options: q.options,
          optionsBn: q.optionsBn,
          groupId: q.groupId ?? null,
          passageText: q.passageText ?? null,
          passageTitle: q.passageTitle ?? null,
          passageImagePath: q.passageImagePath ?? null,
          imagePath: q.imagePath ?? null,
          imageAlt: q.imageAlt ?? null,
          correctOptionIndex: -1, // Hidden prior to test submission
          explanation: '', // Hidden prior to test submission
        }))
      : allQs;

  const rawStatus = (r.status || '').toString().toLowerCase();
  const normalizedStatus: 'Draft' | 'Published' =
    rawStatus === 'published' || rawStatus === 'ready' || rawStatus === 'launched' || rawStatus === 'live'
      ? 'Published'
      : 'Draft';

  const qCount = Number(r.question_count || questions.length || 0);

  return {
    id: r.id,
    title: r.title,
    seriesId: r.series_id ?? undefined,
    subjectId: r.subject_id ?? undefined,
    languageMode: r.language_mode ?? undefined,
    windowStart: r.window_start ?? undefined,
    windowEnd: r.window_end ?? undefined,
    courseId: r.course_id || '',
    courseName: courseName || r.course_name || (r.series_id ? 'Tripura TET Mock Test Series' : ''),
    batchName: r.batch_name || (r.series_id ? 'CGA Mock Test Series' : 'TET Target Batch'),
    durationMinutes: r.duration_minutes || 30,
    totalMarks: Number(r.total_marks || (qCount ? qCount * Number(r.marks_per_question || 1) : 30)),
    marksPerQuestion: Number(r.marks_per_question || 1),
    negativeMarking: Number(r.negative_marking || 0),
    scheduledDate: r.scheduled_date || (r.window_start ? new Date(r.window_start).toISOString().split('T')[0] : new Date().toISOString().split('T')[0]),
    status: normalizedStatus,
    attemptsAllowed: Number(r.attempts_allowed || 1),
    questionCount: qCount,
    subject: r.subject || r.subject_id || undefined,
    driveLink: r.drive_link ?? undefined,
    contentStatus: r.content_status ?? 'draft',
    purgeAfter: r.purge_after ?? undefined,
    retentionDays: r.retention_days ?? 7,
    archiveDownloadedAt: r.archive_downloaded_at ?? undefined,
    createdAt: r.created_at ?? undefined,
    questions,
    questionGroups: Array.from(groupMap.values()),
  };
};

const toPayment = (r: Row, studentName: string, courseName: string): FeePayment => ({
  id: r.id,
  receiptNo: r.receipt_no,
  studentId: r.student_id,
  studentName,
  courseId: r.course_id || r.item_id || '',
  courseName: courseName || (r.item_type === 'mock_series' ? 'Tripura TET Mock Test Series' : 'Course'),
  amount: Number(r.amount),
  paymentMode: r.payment_mode,
  paymentType: r.payment_type,
  date: r.date,
  remarks: r.remarks ?? undefined,
  status: r.status ?? 'Verified',
  utr: r.utr ?? undefined,
  screenshot: r.screenshot_url ?? undefined,
  reviewedBy: r.reviewed_by ?? undefined,
  reviewedAt: r.reviewed_at ?? undefined,
  rejectionReason: r.rejection_reason ?? undefined,
  itemType: r.item_type ?? (r.course_id?.startsWith('series-') ? 'mock_series' : 'course'),
  itemId: r.item_id ?? r.course_id ?? undefined,
});

const toAttempt = (r: Row, testTitle: string, courseId: string, studentName: string): TestAttempt => ({
  id: r.id,
  testId: r.test_id,
  testTitle,
  courseId,
  studentId: r.student_id,
  studentName,
  score: Number(r.score),
  totalMarks: Number(r.total_marks),
  correctCount: r.correct_count,
  wrongCount: r.wrong_count,
  unattemptedCount: r.unattempted_count,
  accuracy: Number(r.accuracy),
  timeTakenMinutes: r.time_taken_minutes,
  submittedAt: formatStamp(r.submitted_at),
  answers: r.answers ?? {},
});

const toMockSeries = (r: Row): MockSeries => ({
  id: r.id,
  slug: r.slug,
  name: r.name,
  classRange: r.class_range,
  stream: r.stream ?? '',
  price: Number(r.price),
  batchLabel: r.batch_label,
  description: r.description ?? '',
  highlights: r.highlights ?? [],
  status: r.status,
  startsOn: r.starts_on,
  createdAt: r.created_at ?? undefined,
});

const toMockSubject = (r: Row): MockSubject => ({
  id: r.id,
  seriesId: r.series_id,
  name: r.name,
  sortOrder: r.sort_order,
});

const toSeriesMockTest = (r: Row): SeriesMockTest => ({
  id: r.id,
  seriesId: r.series_id,
  subjectId: r.subject_id ?? null,
  testType: r.test_type ?? 'sectional',
  title: r.title,
  testNo: r.test_no ?? 1,
  questionCount: r.question_count ?? 30,
  totalMarks: Number(r.total_marks ?? 30),
  marksPerQuestion: Number(r.marks_per_question ?? 1),
  negativeMarking: Number(r.negative_marking ?? 0),
  durationMinutes: r.duration_minutes ?? 30,
  status: r.status,
  attemptsAllowed: Number(r.attempts_allowed ?? 1),
  scheduledDate: r.scheduled_date ?? undefined,
  windowStart: r.window_start ?? null,
  windowEnd: r.window_end ?? null,
  windowHours: r.window_hours ? Number(r.window_hours) : null,
  showSolutions: r.show_solutions ?? 'after_window',
  shuffle: !!r.shuffle,
  createdAt: r.created_at ?? undefined,
  driveLink: r.drive_link ?? undefined,
  contentStatus: r.content_status ?? 'draft',
  purgeAfter: r.purge_after ?? null,
  retentionDays: r.retention_days ? Number(r.retention_days) : 7,
  archiveDownloadedAt: r.archive_downloaded_at ?? null,
  purgeRequiresArchive: r.purge_requires_archive ?? true,
  questions: r.questions ?? [],
});

const toSeriesAttempt = (r: Row, studentName: string, studentCode: string, studentPhone: string): SeriesAttempt => ({
  id: r.id,
  testId: r.test_id,
  studentId: r.student_id,
  studentName,
  studentCode,
  studentPhone,
  startedAt: r.started_at,
  submittedAt: r.submitted_at ? formatStamp(r.submitted_at) : null,
  answers: r.answers ?? {},
  score: Number(r.score),
  correctCount: r.correct_count ?? 0,
  wrongCount: r.wrong_count ?? 0,
  unattemptedCount: r.unattempted_count ?? 0,
  accuracy: Number(r.accuracy ?? 0),
  timeTakenSeconds: r.time_taken_seconds ?? 0,
  rank: r.rank ?? null,
});

// High-capacity On-Device Cache TTLs (15 min for user data, 30 min for public catalog)
// so returning/navigating users load from IndexedDB with 0 Supabase egress,
// while Admin edits and student mutations still call invalidateDbCache() + refresh(true) immediately.
const CACHE_TTL_MS = 15 * 60 * 1000;
const PUBLIC_BOOTSTRAP_CACHE_KEY = 'cga_public_bootstrap_v6';
const PUBLIC_BOOTSTRAP_IDB_KEY = 'public_bootstrap_v6';
const PUBLIC_BOOTSTRAP_TTL_MS = 30 * 60 * 1000;
let dbCache: { data: CgaDatabase; timestamp: number; sessionKey: string; catalogVersion?: string } | null = null;
let pendingLoadPromise: Promise<CgaDatabase> | null = null;
let lastVersionCheckAt = 0;
let latestKnownCatalogVersion = '';
const VERSION_CHECK_THROTTLE_MS = 60_000;

async function fetchCatalogVersionStamp(): Promise<string> {
  if (typeof window === 'undefined') return '';
  const now = Date.now();
  if (now - lastVersionCheckAt < VERSION_CHECK_THROTTLE_MS && latestKnownCatalogVersion) {
    return latestKnownCatalogVersion;
  }
  lastVersionCheckAt = now;
  try {
    const res = await fetch('/api/public/version');
    if (res.ok) {
      const json = await res.json();
      if (json && typeof json.v === 'string') {
        latestKnownCatalogVersion = json.v;
        return json.v;
      }
    }
  } catch {}
  return latestKnownCatalogVersion;
}

let _lastSessionCheckTime = 0;
let _lastSessionCheckResult = true;

export function invalidateDbCache(): void {
  dbCache = null;
  if (typeof window !== 'undefined') {
    try {
      sessionStorage.removeItem('cga_db_cache');
    } catch {}
    try {
      localStorage.removeItem('cga_db_cache_v2');
      localStorage.removeItem(PUBLIC_BOOTSTRAP_CACHE_KEY);
    } catch {}
    void deviceCacheClearByPrefix('db_');
    void deviceCacheRemove(PUBLIC_BOOTSTRAP_IDB_KEY);
  }
}

// ---------------------------------------------------------------- service
/** Removes a material id from the local "deleted" tombstone list. */
function forgetLocalDeletedMaterial(id: string) {
  if (typeof window === 'undefined') return;
  try {
    const raw = localStorage.getItem('cga_deleted_materials');
    if (!raw) return;
    const next = (JSON.parse(raw) as string[]).filter((x) => x !== id);
    localStorage.setItem('cga_deleted_materials', JSON.stringify(next));
  } catch {}
}

export const cgaService = {
  client(): SupabaseClient {
    return getSupabase();
  },

  // ============ AUTH ============
  async getSession(): Promise<AuthSession | null> {
    const sb = this.client();
    let user: any = null;
    try {
      // Fast 0ms local session read first to avoid GoTrue network bottleneck during rush hour
      const { data: localSession } = await sb.auth.getSession();
      user = localSession?.session?.user ?? null;
      if (!user) {
        const { data } = await sb.auth.getUser();
        user = data?.user ?? null;
      }
    } catch {
      // If a transient network error occurs during rush hour, preserve cached session if available
      if (typeof window !== 'undefined') {
        try {
          const cached = sessionStorage.getItem('cga_auth_session');
          if (cached) {
            const parsed = JSON.parse(cached);
            if (parsed && parsed.userId) return parsed as AuthSession;
          }
        } catch {}
      }
      return null;
    }
    if (!user) return null;

    let p: Row | null = null;
    try {
      const res = await sb
        .from('profiles')
        .select('id,role,name,email,status')
        .eq('id', user.id)
        .maybeSingle();
      p = res.data;
    } catch {
      p = null;
    }

    if (p) {
      if (p.status !== 'Active') {
        await sb.auth.signOut();
        return null;
      }
      return {
        role: ROLE_MAP[p.role] ?? 'STUDENT',
        userId: p.id,
        name: p.name,
        email: p.email,
      };
    }

    // Fallback if profile row is temporarily unavailable:
    // Only verified institute director and administrator emails can assume administrative role
    // Enforce single active session and record last_login_at
    try {
      await sb.auth.signOut({ scope: 'others' });
    } catch {}
    try {
      await sb.rpc('enforce_single_session');
    } catch {}

    const isKnownAdmin =
      user.email === 'angatsaha825@gmail.com' ||
      user.email === 'careerguidanceacademy2019@gmail.com';
    const role: PortalRole = isKnownAdmin ? 'ADMIN' : 'STUDENT';
    const meta = user.user_metadata || {};
    const name =
      meta.name ||
      (user.email === 'careerguidanceacademy2019@gmail.com'
        ? 'S.Banik'
        : user.email === 'angatsaha825@gmail.com'
        ? 'Angat Saha'
        : user.email?.split('@')[0] || 'User');
    const email = user.email || '';

    return {
      role,
      userId: user.id,
      name,
      email,
    };
  },

  /** Sign in with registered email address and password strictly. Optimized for 100+ concurrent logins. */
  async login(identifier: string, password: string): Promise<ServiceResult<{ session: AuthSession; isUnconfirmed?: boolean; email?: string }>> {
    const sb = this.client();
    const cleanEmail = identifier.trim().toLowerCase();
    if (!isEmail(cleanEmail) || !password) {
      return { success: false, error: 'Invalid email address or password. Please check your credentials.' };
    }

    // Retry signInWithPassword up to 2 times if a transient network/503 blip happens during rush hour
    let signInData: any = null;
    let error: any = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await sb.auth.signInWithPassword({ email: cleanEmail, password });
      signInData = res.data;
      error = res.error;
      if (!error) break;
      const isInvalidCreds = /invalid login credentials|email not confirmed|not confirmed/i.test(error.message || '');
      if (isInvalidCreds) break;
      await new Promise((r) => setTimeout(r, 250));
    }

    if (error) {
      const isUnconfirmed =
        error.message === 'Email not confirmed' ||
        /not confirmed/i.test(error.message) ||
        /confirmation/i.test(error.message);

      return {
        success: false,
        error: isUnconfirmed
          ? 'Email Verification Required: Please confirm your email address using the confirmation code sent to your email, then sign in.'
          : 'Invalid email address or password. Please check your credentials.',
        isUnconfirmed,
        email: cleanEmail,
      };
    }

    const authUser = signInData?.user ?? (await sb.auth.getUser().catch(() => ({ data: { user: null } }))).data?.user;
    if (!authUser) {
      return {
        success: false,
        error: 'Authentication failed. Please verify your credentials or contact the C.G.A office.',
      };
    }

    // Single fast indexed profile lookup (replaces 5 redundant sequential RPC/Auth roundtrips)
    let p: Row | null = null;
    try {
      const { data: prof } = await sb
        .from('profiles')
        .select('id,role,name,email,status')
        .eq('id', authUser.id)
        .maybeSingle();
      p = prof;
    } catch {}

    if (p) {
      if (p.status === 'Pending') {
        await sb.auth.signOut();
        const pendingMsg =
          p.role === 'admin'
            ? 'Your administrator registration is awaiting verification and approval from an existing C.G.A administrator. You will be able to log in and use the site in the admin portal once approved.'
            : 'Your faculty registration is awaiting approval from the C.G.A administrator. You can sign in once it is approved.';
        return {
          success: false,
          error: pendingMsg,
        };
      }
      if (p.status && p.status !== 'Active') {
        await sb.auth.signOut();
        return {
          success: false,
          error: 'Your account is currently inactive. Please contact the C.G.A office.',
        };
      }
    }

    // Enforce single active session and record last_login_at
    try {
      await sb.auth.signOut({ scope: 'others' });
    } catch {}
    try {
      await sb.rpc('enforce_single_session');
    } catch {}

    const isKnownAdmin =
      authUser.email === 'angatsaha825@gmail.com' ||
      authUser.email === 'careerguidanceacademy2019@gmail.com';
    const meta = authUser.user_metadata || {};
    const session: AuthSession = p
      ? {
          role: ROLE_MAP[p.role] ?? 'STUDENT',
          userId: p.id,
          name: p.name,
          email: p.email,
        }
      : {
          role: isKnownAdmin ? 'ADMIN' : 'STUDENT',
          userId: authUser.id,
          name:
            meta.name ||
            (authUser.email === 'careerguidanceacademy2019@gmail.com'
              ? 'S.Banik'
              : authUser.email === 'angatsaha825@gmail.com'
              ? 'Angat Saha'
              : authUser.email?.split('@')[0] || 'User'),
          email: authUser.email || cleanEmail,
        };

    return { success: true, session };
  },

  async isPhoneAvailable(phone: string): Promise<boolean> {
    try {
      const cleanPhone = normalizePhone(phone);
      if (!cleanPhone) return true;
      const { data, error } = await this.client().rpc('phone_available', { p_phone: cleanPhone });
      return error ? true : data !== false;
    } catch {
      return true;
    }
  },

  async isEmailAvailable(email: string): Promise<boolean> {
    try {
      const cleanEmail = email.trim().toLowerCase();
      if (!cleanEmail) return true;
      const { data, error } = await this.client().rpc('email_available', { p_email: cleanEmail });
      return error ? true : data !== false;
    } catch {
      return true;
    }
  },

  async signUpWithMeta(
    email: string,
    password: string,
    meta: Record<string, string>
  ): Promise<ServiceResult<{ session: AuthSession; needsEmailConfirmation: boolean }>> {
    const sb = this.client();
    const cleanEmail = email.trim().toLowerCase();
    const userMeta = {
      ...meta,
    };
    const { data, error } = await sb.auth.signUp({
      email: cleanEmail,
      password,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback`, data: userMeta },
    });
    if (error) {
      const msg = error.message || '';
      if (/user already registered/i.test(msg) || /already exists/i.test(msg) || /identity/i.test(msg)) {
        return { success: false, error: 'An account with this email address already exists. Please sign in.' };
      }
      if (/rate limit/i.test(msg)) {
        return {
          success: false,
          error: 'Verification email limit reached for this hour. Please wait a few minutes before trying again.',
        };
      }
      if (/confirmation (mail|email)/i.test(msg) || /error sending/i.test(msg)) {
        return {
          success: false,
          error:
            'Could not dispatch confirmation email due to an SMTP mailer issue. Please contact academy support or try again shortly.',
        };
      }
      if (/database error/i.test(msg)) {
        const phone = meta.phone ? normalizePhone(meta.phone) : '';
        const phoneTaken = phone ? !(await this.isPhoneAvailable(phone)) : false;
        const emailTaken = !(await this.isEmailAvailable(cleanEmail));
        if (emailTaken) {
          return { success: false, error: 'An account with this email address already exists. Please sign in.' };
        }
        if (phoneTaken) {
          return { success: false, error: 'An account with this phone number already exists. Please sign in or use another number.' };
        }
        return {
          success: false,
          error: meta.account_type === 'admin'
            ? 'Could not register administrator account. Please verify that all required fields are filled.'
            : 'Could not create account. Please ensure all mandatory fields are provided and your mobile number is correct.',
        };
      }
      return { success: false, error: msg };
    }
    // Supabase returns an obfuscated user with no identities when the email already exists.
    if (data.user && data.user.identities?.length === 0) {
      return { success: false, error: 'An account with this email address already exists. Please sign in.' };
    }
    if (!data.session) return { success: true, needsEmailConfirmation: true };
    try {
      await sb.auth.signOut({ scope: 'others' });
    } catch {}
    try {
      await sb.rpc('enforce_single_session');
    } catch {}
    const session = await this.getSession();
    return { success: true, session: session ?? undefined, needsEmailConfirmation: false };
  },

  async registerStudent(
    payload: RegisterPayload
  ): Promise<ServiceResult<{ session: AuthSession; needsEmailConfirmation: boolean }>> {
    if (!payload.name?.trim() || payload.name.trim().length < 3) {
      return { success: false, error: 'Full candidate name (minimum 3 characters) is required.' };
    }
    const cleanPhone = normalizePhone(payload.phone);
    if (!cleanPhone || !/^[6-9]\d{9}$/.test(cleanPhone)) {
      return { success: false, error: 'A valid 10-digit mobile number is required.' };
    }
    if (!payload.guardianName?.trim() || payload.guardianName.trim().length < 3) {
      return { success: false, error: "Parent's / Guardian's name is required for registration." };
    }
    if (!payload.address?.trim() || payload.address.trim().length < 5) {
      return { success: false, error: 'Present residential address is required.' };
    }
    if (!payload.qualification?.trim() || payload.qualification.trim().length < 2) {
      return { success: false, error: 'Educational qualification or standard is required.' };
    }
    if (!payload.targetExam?.trim() || payload.targetExam.trim().length < 2) {
      return { success: false, error: 'Target competitive examination is required.' };
    }
    const emailAvailable = await this.isEmailAvailable(payload.email);
    if (!emailAvailable) {
      return { success: false, error: 'An account with this email address already exists. Please sign in.' };
    }
    const phoneAvailable = await this.isPhoneAvailable(cleanPhone);
    if (!phoneAvailable) {
      return { success: false, error: 'An account with this phone number already exists. Please sign in or use another number.' };
    }
    return this.signUpWithMeta(payload.email, payload.password, {
      account_type: 'student',
      name: payload.name.trim(),
      phone: cleanPhone,
      guardian_name: payload.guardianName.trim(),
      address: payload.address.trim(),
      permanent_address: (payload.permanentAddress ?? payload.address).trim(),
      qualification: payload.qualification.trim(),
      target_exam: payload.targetExam.trim(),
    });
  },

  async registerFaculty(
    payload: FacultyRegisterPayload
  ): Promise<ServiceResult<{ session: AuthSession; needsEmailConfirmation: boolean }>> {
    if (!payload.workAbility) {
      return { success: false, error: 'Faculty must be able to work both Online and Offline.' };
    }
    if (!(await this.isPhoneAvailable(payload.phone))) {
      return { success: false, error: 'An account with this phone number already exists. Please sign in.' };
    }
    const res = await this.signUpWithMeta(payload.email, payload.password, {
      account_type: 'faculty',
      name: payload.name.trim(),
      phone: payload.phone.trim(),
      designation: payload.designation.trim(),
      qualification: payload.qualification.trim(),
      experience: payload.experience.trim(),
      achievements: payload.achievements.trim(),
      work_ability: 'Online & Offline',
    });
    // Pending faculty get a Supabase session but must not stay signed in.
    if (res.success && !res.session) await this.client().auth.signOut();
    return res;
  },

  async registerAdmin(
    payload: AdminRegisterPayload
  ): Promise<ServiceResult<{ session: AuthSession; needsEmailConfirmation: boolean; pendingApproval?: boolean }>> {
    if (!(await this.isPhoneAvailable(payload.phone))) {
      return { success: false, error: 'An account with this phone number already exists. Please sign in instead.' };
    }
    const res = await this.signUpWithMeta(payload.email, payload.password, {
      account_type: 'admin',
      name: payload.name.trim(),
      phone: payload.phone.trim(),
    });
    if (res.success) {
      const sb = this.client();
      try {
        const { data: state } = await sb.rpc('my_account_state');
        const row = (Array.isArray(state) ? state[0] : state) as { role?: string; status?: string } | null;
        if (row?.status === 'Pending') {
          await sb.auth.signOut();
          return {
            success: true,
            needsEmailConfirmation: false,
            pendingApproval: true,
          };
        }
      } catch {}
    }
    return res;
  },

  // ============ ADMIN: ACCESS LIST & FACULTY APPROVAL ============
  async listAllowlist(): Promise<AllowlistEntry[]> {
    const { data } = await this.client()
      .from('access_allowlist')
      .select('*')
      .order('role')
      .order('created_at');
    return ((data as Row[]) ?? []).map((r) => ({
      id: r.id,
      identifier: r.identifier,
      role: r.role,
      note: r.note ?? '',
      createdAt: formatStamp(r.created_at),
    }));
  },

  async addAllowlist(identifier: string, role: 'admin' | 'faculty', note: string): Promise<ServiceResult> {
    const parsed = parseIdentifier(identifier);
    if (!parsed) return { success: false, error: 'Enter a valid email or 10-digit mobile number.' };
    const sb = this.client();
    const { data: u } = await sb.auth.getUser();
    const { error } = await sb
      .from('access_allowlist')
      .insert({ identifier: parsed.value, role, note: note.trim(), added_by: u.user?.id ?? null });
    if (error) {
      return {
        success: false,
        error: error.code === '23505' ? 'This email / phone is already on the access list.' : msg(error, 'Could not add entry.'),
      };
    }
    return { success: true };
  },

  async removeAllowlist(id: string): Promise<ServiceResult> {
    const { error } = await this.client().from('access_allowlist').delete().eq('id', id);
    return error ? { success: false, error: msg(error, 'Could not remove entry.') } : { success: true };
  },

  async listAdminAccess(): Promise<{
    callerIsDirector: boolean;
    admins: AdminAccessEntry[];
    facultyAllowlist: AllowlistEntry[];
  }> {
    try {
      const sb = this.client();
      const { data: sessionData } = await sb.auth.getSession();
      const token = sessionData?.session?.access_token;
      const res = await fetch('/api/admin/access', {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success) {
        return {
          callerIsDirector: Boolean(data.callerIsDirector),
          admins: Array.isArray(data.admins) ? data.admins : [],
          facultyAllowlist: Array.isArray(data.facultyAllowlist) ? data.facultyAllowlist : [],
        };
      }
    } catch {}
    return { callerIsDirector: false, admins: [], facultyAllowlist: [] };
  },

  async createAdminAccess(payload: {
    name: string;
    email: string;
    password: string;
  }): Promise<ServiceResult<{ message?: string; needsOtpVerification?: boolean }>> {
    try {
      const sb = this.client();
      const { data: sessionData } = await sb.auth.getSession();
      const token = sessionData?.session?.access_token;
      const res = await fetch('/api/admin/access', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        return { success: false, error: data?.error || 'Could not add administrator.' };
      }
      return {
        success: true,
        message: data.message,
        needsOtpVerification: Boolean(data.needsOtpVerification),
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Network error adding administrator.' };
    }
  },

  async removeAdminAccess(params: {
    profileId?: string | null;
    allowlistId?: string | null;
    email?: string;
  }): Promise<ServiceResult<{ message?: string }>> {
    try {
      const sb = this.client();
      const { data: sessionData } = await sb.auth.getSession();
      const token = sessionData?.session?.access_token;
      const q = new URLSearchParams();
      if (params.profileId) q.set('profileId', params.profileId);
      if (params.allowlistId) q.set('allowlistId', params.allowlistId);
      if (params.email) q.set('email', params.email);
      const res = await fetch(`/api/admin/access?${q.toString()}`, {
        method: 'DELETE',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        return { success: false, error: data?.error || 'Could not disable administrator access.' };
      }
      return { success: true, message: data.message };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Network error removing administrator.' };
    }
  },

  async updateAdminProfileName(name: string): Promise<ServiceResult<{ name: string; message?: string }>> {
    try {
      const sb = this.client();
      const { data: sessionData } = await sb.auth.getSession();
      const token = sessionData?.session?.access_token;
      const res = await fetch('/api/admin/profile', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ name: name.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        return { success: false, error: data?.error || 'Could not update administrator display name.' };
      }
      return { success: true, name: data.name || name.trim(), message: data.message };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Network error updating administrator name.' };
    }
  },

  async listFacultyAccounts(): Promise<FacultyAccount[]> {
    const { data } = await this.client().rpc('list_faculty_accounts');
    return ((data as Row[]) ?? []).map((r) => ({
      profileId: r.profile_id,
      facultyId: r.faculty_id ?? null,
      name: r.name,
      email: r.email,
      phone: r.phone ?? '',
      designation: r.designation ?? '',
      qualification: r.qualification ?? '',
      experience: r.experience ?? '',
      achievements: r.achievements ?? '',
      workAbility: r.work_ability ?? '',
      subject: r.subject ?? '',
      status: r.status,
      approvalStatus: r.approval_status ?? 'Pending',
      createdAt: formatStamp(r.created_at),
    }));
  },

  async setFacultyApproval(profileId: string, approve: boolean): Promise<ServiceResult> {
    const { error } = await this.client().rpc('set_faculty_approval', {
      p_profile_id: profileId,
      p_approve: approve,
    });
    return error ? { success: false, error: msg(error, 'Could not update faculty.') } : { success: true };
  },

  async updateFacultyAccount(payload: {
    profileId: string;
    name: string;
    phone: string;
    designation: string;
    qualification: string;
    experience: string;
    workAbility: string;
    achievements: string;
    subject?: string;
    status?: 'Active' | 'Pending' | 'Inactive';
  }): Promise<ServiceResult> {
    const { error } = await this.client().rpc('cga_admin_update_faculty_account', {
      p_profile_id: payload.profileId,
      p_name: payload.name.trim(),
      p_phone: payload.phone.trim(),
      p_designation: payload.designation.trim(),
      p_qualification: payload.qualification.trim(),
      p_experience: payload.experience.trim(),
      p_work_ability: payload.workAbility.trim() || 'Online & Offline',
      p_achievements: payload.achievements.trim(),
      p_subject: (payload.subject || '').trim(),
      p_status: payload.status || null,
    });
    return error ? { success: false, error: msg(error, 'Could not update faculty details.') } : { success: true };
  },

  // ============ ADMIN: PENDING ADMINISTRATOR VERIFICATION ============
  async listPendingAdmins(): Promise<PendingAdminApplication[]> {
    const { data, error } = await this.client().rpc('cga_list_pending_admins');
    if (error || !data) return [];
    return ((data as Row[]) ?? []).map((r) => ({
      id: r.id,
      name: r.name,
      email: r.email,
      phone: r.phone ?? '',
      status: r.status,
      createdAt: formatStamp(r.created_at),
    }));
  },

  async setAdminApproval(profileId: string, approve: boolean): Promise<ServiceResult> {
    const rpcName = approve ? 'cga_approve_admin' : 'cga_reject_admin';
    const { error } = await this.client().rpc(rpcName, { p_profile_id: profileId });
    return error ? { success: false, error: msg(error, 'Could not process administrator application.') } : { success: true };
  },

  // ============ ADMIN: BATCH & ENROLLMENT ACCESS DURATION CONTROLS ============
  async updateBatchDuration(courseId: string, newValidUntil: string): Promise<ServiceResult<{ updatedCount: number }>> {
    const { data, error } = await this.client().rpc('cga_update_batch_duration', {
      p_course_id: courseId,
      p_new_valid_until: newValidUntil,
    });
    return error
      ? { success: false, error: msg(error, 'Could not update batch access duration.') }
      : { success: true, updatedCount: Number(data ?? 0) };
  },

  async extendBatchDuration(courseId: string, additionalMonths: number): Promise<ServiceResult<{ updatedCount: number }>> {
    const { data, error } = await this.client().rpc('cga_extend_batch_duration_months', {
      p_course_id: courseId,
      p_months: additionalMonths,
    });
    return error
      ? { success: false, error: msg(error, 'Could not extend batch access duration.') }
      : { success: true, updatedCount: Number(data ?? 0) };
  },

  async updateStudentEnrollmentDuration(enrollmentId: string, newValidUntil: string): Promise<ServiceResult> {
    const { error } = await this.client().rpc('cga_update_student_enrollment_duration', {
      p_enrollment_id: enrollmentId,
      p_new_valid_until: newValidUntil,
    });
    if (!error) invalidateDbCache();
    return error ? { success: false, error: msg(error, 'Could not update student access duration.') } : { success: true };
  },

  async updateSeriesEnrollmentDuration(seriesEnrollmentId: string, newValidUntil: string): Promise<ServiceResult> {
    const { error } = await this.client().rpc('cga_update_series_enrollment_duration', {
      p_series_enrollment_id: seriesEnrollmentId,
      p_new_valid_until: newValidUntil,
    });
    return error ? { success: false, error: msg(error, 'Could not update series access duration.') } : { success: true };
  },

  /** The signed-in faculty member's own profile + public card. */
  async getMyFacultyProfile(): Promise<{ profile: Row | null; faculty: Row | null }> {
    const sb = this.client();
    const { data: u } = await sb.auth.getUser();
    if (!u.user) return { profile: null, faculty: null };
    const [{ data: profile }, { data: faculty }] = await Promise.all([
      sb
        .from('profiles')
        .select('id,role,name,email,phone,photo,student_code,guardian_name,address,permanent_address,qualification,target_exam,joined_date,last_login_at,status,created_at')
        .eq('id', u.user.id)
        .maybeSingle(),
      sb.from('faculty').select('*').eq('profile_id', u.user.id).maybeSingle(),
    ]);
    return { profile: profile as Row | null, faculty: faculty as Row | null };
  },

  async requestPasswordReset(email: string): Promise<ServiceResult> {
    const origin =
      typeof window !== 'undefined'
        ? window.location.origin
        : process.env.NEXT_PUBLIC_SITE_URL || 'https://careerguidanceacademy.vercel.app';
    const { error } = await this.client().auth.resetPasswordForEmail(email.trim().toLowerCase(), {
      redirectTo: `${origin}/auth/callback?next=/reset-password`,
    });
    // Do not reveal whether the email exists.
    if (error && error.status === 429) {
      return { success: false, error: 'Too many requests. Please wait a minute and try again.' };
    }
    return { success: true };
  },

  /** Verifies email recovery OTP code and updates user password in database */
  async verifyRecoveryOtp(
    email: string,
    otp: string,
    newPassword?: string
  ): Promise<ServiceResult<{ message?: string }>> {
    try {
      const res = await fetch('/api/auth/verify-recovery-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          otp: otp.trim(),
          newPassword,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        return { success: false, error: data.error || 'Invalid or expired OTP code. Please check your email.' };
      }
      return { success: true, message: data.message };
    } catch {
      return { success: false, error: 'Network error verifying recovery OTP. Please try again.' };
    }
  },

  /** Verifies student signup confirmation OTP code to activate account */
  async verifySignupOtp(email: string, otp: string): Promise<ServiceResult<{ message?: string }>> {
    try {
      const res = await fetch('/api/auth/verify-signup-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          otp: otp.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        return { success: false, error: data.error || 'Invalid or expired confirmation code. Please check your email.' };
      }
      return { success: true, message: data.message };
    } catch {
      return { success: false, error: 'Network error verifying confirmation code. Please try again.' };
    }
  },

  /** Requests resending signup confirmation email code */
  async resendSignupOtp(email: string): Promise<ServiceResult<{ message?: string }>> {
    try {
      const res = await fetch('/api/auth/resend-signup-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        return { success: false, error: data.error || 'Could not resend confirmation code.' };
      }
      return { success: true, message: data.message };
    } catch {
      return { success: false, error: 'Network error resending confirmation code. Please try again.' };
    }
  },

  async updatePassword(newPassword: string): Promise<ServiceResult> {
    const sb = this.client();
    const { error } = await sb.auth.updateUser({ password: newPassword });
    if (error) return { success: false, error: error.message };
    // Password reset/updated: invalidate older sessions on other devices
    try {
      await sb.auth.signOut({ scope: 'others' });
    } catch {}
    try {
      await sb.rpc('enforce_single_session');
    } catch {}
    return { success: true };
  },

  async logout(): Promise<void> {
    invalidateDbCache();
    if (typeof window !== 'undefined') {
      void deviceCacheClearByPrefix('db_');
      void deviceCacheClearByPrefix('solutions_');
      try {
        sessionStorage.removeItem('cga_auth_session');
        sessionStorage.removeItem('cga_db_cache');
      } catch {}
      const keysToClear = [
        'cga_db_cache_v2',
        'cga_custom_payments',
        'cga_payment_requests',
        'cga_series_enrollments',
        'cga_material_access',
        'cga_custom_tests',
        'cga_test_attempts',
      ];
      for (const k of keysToClear) {
        try {
          localStorage.removeItem(k);
        } catch {}
      }
    }
    await this.client().auth.signOut();
  },

  /** Check if current session ID is still valid in auth.sessions (throttled to avoid log flooding) */
  async isSessionActive(force = false): Promise<boolean> {
    const now = Date.now();
    if (!force && now - _lastSessionCheckTime < 15000) {
      return _lastSessionCheckResult;
    }
    try {
      const { data, error } = await this.client().rpc('is_current_session_active');
      if (error) return true; // Fail-open on transient network/RPC error
      _lastSessionCheckResult = data !== false;
      _lastSessionCheckTime = now;
      return _lastSessionCheckResult;
    } catch {
      return true;
    }
  },

  /** Log out all active sessions across all devices for current student */
  async signoutAllDevices(): Promise<void> {
    try {
      await this.client().rpc('signout_all_devices');
    } catch {}
    await this.logout();
  },

  /** Administrator force sign out of a target student */
  async adminForceSignoutStudent(studentId: string): Promise<ServiceResult> {
    try {
      const res = await fetch('/api/admin/students/force-signout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { success: false, error: data?.error || 'Failed to force sign out student.' };
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Network error executing force sign out.' };
    }
  },

  /**
   * Admin: move a student's enrollment (course or mock series) to another one.
   * The student loses access to the old item and gains access to the new one.
   */
  async adminTransferStudentEnrollment(params: {
    studentId: string;
    kind: 'course' | 'mock_series';
    fromId: string;
    toId: string;
    reason: string;
    resetAttempts: boolean;
  }): Promise<ServiceResult<{ message: string; warnings: string[]; removedAttempts: number }>> {
    try {
      const res = await fetch('/api/admin/students/transfer-enrollment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        return { success: false, error: data?.error || 'Could not transfer the enrollment.' };
      }

      invalidateDbCache();

      // Drop any locally cached copy of the old series enrollment so the old access can not re-appear in the UI.
      if (typeof window !== 'undefined' && params.kind === 'mock_series') {
        try {
          const stored = localStorage.getItem('cga_series_enrollments');
          if (stored) {
            const list = JSON.parse(stored);
            if (Array.isArray(list)) {
              localStorage.setItem(
                'cga_series_enrollments',
                JSON.stringify(
                  list.filter((e: any) => !(e.studentId === params.studentId && e.seriesId === params.fromId))
                )
              );
            }
          }
        } catch {}
      }

      return {
        success: true,
        message: data.message ?? 'Enrollment transferred.',
        warnings: Array.isArray(data.warnings) ? data.warnings : [],
        removedAttempts: Number(data.removedAttempts ?? 0),
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Network error while transferring the enrollment.' };
    }
  },

  /**
   * Admin: remove / revoke a student's access to a specific course (batch) or mock test series.
   */
  async adminRemoveStudentEnrollment(params: {
    studentId: string;
    kind: 'course' | 'mock_series';
    itemId: string;
    reason: string;
    resetAttempts: boolean;
  }): Promise<ServiceResult<{ message: string; warnings: string[]; removedAttempts: number }>> {
    try {
      const res = await fetch('/api/admin/students/remove-enrollment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        return { success: false, error: data?.error || 'Could not remove the enrollment.' };
      }

      invalidateDbCache();

      if (typeof window !== 'undefined') {
        try {
          if (params.kind === 'mock_series') {
            const stored = localStorage.getItem('cga_series_enrollments');
            if (stored) {
              const list = JSON.parse(stored);
              if (Array.isArray(list)) {
                localStorage.setItem(
                  'cga_series_enrollments',
                  JSON.stringify(
                    list.filter((e: any) => !(e.studentId === params.studentId && e.seriesId === params.itemId))
                  )
                );
              }
            }
          }
          const customPay = localStorage.getItem('cga_custom_payments');
          if (customPay) {
            const pList = JSON.parse(customPay);
            if (Array.isArray(pList)) {
              localStorage.setItem(
                'cga_custom_payments',
                JSON.stringify(
                  pList.filter(
                    (p: any) =>
                      !(
                        p.studentId === params.studentId &&
                        (p.courseId === params.itemId || p.itemId === params.itemId)
                      )
                  )
                )
              );
            }
          }
        } catch {}
      }

      return {
        success: true,
        message: data.message ?? 'Enrollment access removed.',
        warnings: Array.isArray(data.warnings) ? data.warnings : [],
        removedAttempts: Number(data.removedAttempts ?? 0),
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Network error while removing the enrollment.' };
    }
  },

  /**
   * Admin: directly enroll an existing student in a specific course or mock test series.
   */
  async adminEnrollStudent(params: {
    studentId: string;
    kind: 'course' | 'mock_series';
    itemId: string;
    accessValidMonths?: number;
    reason?: string;
  }): Promise<ServiceResult<{ message: string; enrollmentId?: string }>> {
    try {
      const res = await fetch('/api/admin/students/enroll', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        return { success: false, error: data?.error || 'Could not enroll the student.' };
      }

      invalidateDbCache();

      return {
        success: true,
        message: data.message ?? 'Student enrolled successfully.',
        enrollmentId: data.enrollmentId,
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Network error while enrolling student.' };
    }
  },

  // ============ LOAD EVERYTHING THE CURRENT USER MAY SEE (RLS-filtered) ============
  async loadAttemptAnswers(attemptId: string): Promise<Record<string, number>> {
    if (!attemptId) return {};
    const cacheKey = `attempt_answers_v1_${attemptId}`;
    const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

    if (typeof window !== 'undefined') {
      try {
        const cached = await deviceCacheGet<Record<string, number>>(cacheKey, THIRTY_DAYS_MS);
        if (cached && typeof cached === 'object') return cached;
      } catch {}
    }

    const sb = this.client();
    let rawAnswers: unknown = null;

    try {
      const { data: ma } = await sb
        .from('mock_attempts')
        .select('answers')
        .eq('id', attemptId)
        .maybeSingle();
      if (ma?.answers && typeof ma.answers === 'object') {
        rawAnswers = ma.answers;
      }
    } catch {}

    if (!rawAnswers) {
      try {
        const { data: ta } = await sb
          .from('test_attempts')
          .select('answers')
          .eq('id', attemptId)
          .maybeSingle();
        if (ta?.answers && typeof ta.answers === 'object') {
          rawAnswers = ta.answers;
        }
      } catch {}
    }

    const normalized: Record<string, number> = {};
    if (rawAnswers && typeof rawAnswers === 'object') {
      for (const [k, v] of Object.entries(rawAnswers as Record<string, unknown>)) {
        const num = typeof v === 'number' ? v : Number(v);
        if (!Number.isNaN(num)) normalized[k] = num;
      }
    }

    if (typeof window !== 'undefined' && Object.keys(normalized).length > 0) {
      void deviceCacheSet(cacheKey, normalized);
    }
    return normalized;
  },

  async loadDatabase(session: AuthSession | null, forceRefresh = false, catalogVersionHint?: string): Promise<CgaDatabase> {
    const sessionKey = `${session?.role || 'anon'}_${session?.userId || 'none'}`;
    const now = Date.now();

    // 1. High-Speed Memory Cache: Return immediately if data is recent (< 15 mins) and catalog version matches
    if (!forceRefresh && dbCache && dbCache.sessionKey === sessionKey && (now - dbCache.timestamp < CACHE_TTL_MS)) {
      const serverV = await fetchCatalogVersionStamp();
      if (!serverV || !dbCache.catalogVersion || serverV === dbCache.catalogVersion) {
        return dbCache.data;
      }
      await deviceCacheRemove(PUBLIC_BOOTSTRAP_IDB_KEY);
      try {
        localStorage.removeItem(PUBLIC_BOOTSTRAP_CACHE_KEY);
      } catch {}
    }

    // 2. High-Speed IndexedDB Cache: Instant across page reloads & new tabs without blocking main thread
    if (!forceRefresh && typeof window !== 'undefined') {
      try {
        const idbEntry = await deviceCacheGet<{
          data: CgaDatabase;
          timestamp: number;
          sessionKey: string;
          catalogVersion?: string;
        }>(`db_v2_${sessionKey}`, CACHE_TTL_MS);
        if (idbEntry && idbEntry.sessionKey === sessionKey && now - idbEntry.timestamp < CACHE_TTL_MS) {
          const serverV = await fetchCatalogVersionStamp();
          if (!serverV || !idbEntry.catalogVersion || serverV === idbEntry.catalogVersion) {
            dbCache = idbEntry;
            return idbEntry.data;
          }
          await deviceCacheRemove(PUBLIC_BOOTSTRAP_IDB_KEY);
          try {
            localStorage.removeItem(PUBLIC_BOOTSTRAP_CACHE_KEY);
          } catch {}
        }
      } catch {}
    }

    // 3. Deduplicate concurrent in-flight fetches so multiple callers share 1 network request
    if (!forceRefresh && pendingLoadPromise) {
      return pendingLoadPromise;
    }

    const sb = this.client();
    const one = async (q: PromiseLike<{ data: Row[] | null; error: unknown }>): Promise<Row[]> => {
      try {
        return ((await q).data ?? []) as Row[];
      } catch {
        return [];
      }
    };

    const isStudentOnly = Boolean(session && session.role === 'STUDENT' && session.userId);
    const stuId = session?.userId ?? '';

    const MOCK_TEST_META_COLS =
      'id,title,course_id,series_id,subject_id,subject,batch_name,duration_minutes,total_marks,marks_per_question,negative_marking,status,content_status,test_type,test_no,scheduled_date,window_start,window_end,window_hours,shuffle,show_solutions,question_count,attempts_allowed,drive_link,purge_after,retention_days,archive_downloaded_at,purge_requires_archive';
    const TEST_ATTEMPT_SUMMARY_COLS =
      'id,test_id,student_id,score,total_marks,correct_count,wrong_count,unattempted_count,accuracy,time_taken_minutes,submitted_at';
    const MOCK_ATTEMPT_SUMMARY_COLS =
      'id,test_id,student_id,started_at,submitted_at,score,correct_count,wrong_count,unattempted_count,accuracy,time_taken_seconds,rank,attempt_number';

    const loadTask = (async () => {
      try {
        // Fetch public catalog via Vercel Edge CDN (/api/public/bootstrap) when running in browser
        // so public & student visits consume 0 bytes of direct Supabase catalog egress on CDN hits.
        const fetchPublicBootstrap = async (): Promise<{
          site: any;
          faculty: Row[];
          courses: Row[];
          achievements: Row[];
          seriesRaw: Row[];
          subjectsRaw: Row[];
          announcements: Row[];
          allMockTestsRaw: Row[];
          publicMaterialsRaw: Row[];
        }> => {
          if (typeof window !== 'undefined') {
            // 0ms On-Device Public Catalog Cache (30-min TTL) — eliminates repeat catalog requests
            // even across login/logout or when student-specific data refreshes
            if (!forceRefresh) {
              try {
                const idbPub = await deviceCacheGet<any>(PUBLIC_BOOTSTRAP_IDB_KEY, PUBLIC_BOOTSTRAP_TTL_MS);
                if (idbPub && idbPub.success) {
                  return {
                    site: { data: { content: idbPub.siteContent } },
                    faculty: idbPub.faculty ?? [],
                    courses: idbPub.courses ?? [],
                    achievements: idbPub.achievements ?? [],
                    seriesRaw: idbPub.mockSeries ?? [],
                    subjectsRaw: idbPub.mockSubjects ?? [],
                    announcements: idbPub.announcements ?? [],
                    allMockTestsRaw: idbPub.mockTestsMeta ?? [],
                    publicMaterialsRaw: idbPub.studyMaterialsMeta ?? [],
                  };
                }
              } catch {}
              try {
                const rawPub = localStorage.getItem(PUBLIC_BOOTSTRAP_CACHE_KEY);
                if (rawPub) {
                  const cachedPub = JSON.parse(rawPub);
                  if (cachedPub && cachedPub.payload && Date.now() - cachedPub.timestamp < PUBLIC_BOOTSTRAP_TTL_MS) {
                    const p = cachedPub.payload;
                    return {
                      site: { data: { content: p.siteContent } },
                      faculty: p.faculty ?? [],
                      courses: p.courses ?? [],
                      achievements: p.achievements ?? [],
                      seriesRaw: p.mockSeries ?? [],
                      subjectsRaw: p.mockSubjects ?? [],
                      announcements: p.announcements ?? [],
                      allMockTestsRaw: p.mockTestsMeta ?? [],
                      publicMaterialsRaw: p.studyMaterialsMeta ?? [],
                    };
                  }
                }
              } catch {}
            }

            try {
              const queryParam = catalogVersionHint
                ? `?v=${encodeURIComponent(catalogVersionHint)}`
                : forceRefresh && session?.role === 'ADMIN'
                  ? `?bust=${Date.now()}`
                  : '';
              const res = await fetch(`/api/public/bootstrap${queryParam}`);
              if (res.ok) {
                const json = await res.json();
                if (json && json.success) {
                  void deviceCacheSet(PUBLIC_BOOTSTRAP_IDB_KEY, json);
                  try {
                    localStorage.setItem(
                      PUBLIC_BOOTSTRAP_CACHE_KEY,
                      JSON.stringify({ timestamp: Date.now(), payload: json })
                    );
                  } catch {}
                  return {
                    site: { data: { content: json.siteContent } },
                    faculty: json.faculty ?? [],
                    courses: json.courses ?? [],
                    achievements: json.achievements ?? [],
                    seriesRaw: json.mockSeries ?? [],
                    subjectsRaw: json.mockSubjects ?? [],
                    announcements: json.announcements ?? [],
                    allMockTestsRaw: json.mockTestsMeta ?? [],
                    publicMaterialsRaw: json.studyMaterialsMeta ?? [],
                  };
                }
              }
            } catch {}
          }
          // Fallback to direct lightweight metadata queries (excluding 1.64 MB mock_tests.questions)
          const [site, faculty, courses, achievements, seriesRaw, subjectsRaw, announcements, allMockTestsRaw] =
            await Promise.all([
              Promise.resolve(sb.from('site_content').select('content').eq('id', 1).maybeSingle()).catch(() => ({
                data: null,
              })),
              one(sb.from('faculty').select('*').order('name')),
              one(
                sb
                  .from('courses')
                  .select(
                    'id,name,category,sub_category,board,class_level,description,syllabus_highlights,price,instalment_available,first_instalment,faculty_id,batch_name,batch_size,seats_available,waiting_list_count,duration,start_date,schedule,status,featured,mode,monthly_fee,material_delivery,faculty_name,bundled_material_ids,bundled_test_ids,is_package_bundle'
                  )
                  .order('name')
              ),
              one(sb.from('achievements').select('*')),
              one(sb.from('mock_series').select('*').order('created_at', { ascending: false })),
              one(sb.from('mock_subjects').select('*').order('sort_order')),
              one(sb.from('announcements').select('*').order('date', { ascending: false })),
              one(
                sb
                  .from('mock_tests')
                  .select(MOCK_TEST_META_COLS)
                  .order('scheduled_date', { ascending: false })
                  .order('id', { ascending: false })
              ),
            ]);
          return { site, faculty, courses, achievements, seriesRaw, subjectsRaw, announcements, allMockTestsRaw, publicMaterialsRaw: [] };
        };

        const PROFILE_STUDENT_SAFE_COLS =
          'id,role,name,email,phone,photo,student_code,guardian_name,address,permanent_address,qualification,target_exam,joined_date,last_login_at,status,created_at';

        const fetchAuthenticatedMaterials = async (): Promise<Row[]> => {
          if (!session) return [];
          if (typeof window !== 'undefined') {
            const matCacheKey = `materials_v1_${session.role}_${stuId}`;
            if (isStudentOnly && !forceRefresh) {
              try {
                const cachedMats = await deviceCacheGet<Row[]>(matCacheKey, CACHE_TTL_MS);
                if (Array.isArray(cachedMats)) {
                  return cachedMats;
                }
              } catch {}
            }
            try {
              const res = await fetch('/api/materials/list', { cache: 'no-store' });
              if (res.ok) {
                const json = await res.json();
                if (json && Array.isArray(json.materials)) {
                  if (isStudentOnly) {
                    void deviceCacheSet(matCacheKey, json.materials);
                  }
                  return json.materials;
                }
              }
            } catch {}
          }
          return one(
            sb
              .from('study_materials')
              .select('id,title,course_id,series_id,type,ca_category,access_scope,subject,author,pages,file_size,uploaded_date,description,price')
              .order('uploaded_date', { ascending: false })
          );
        };

        const [
          pub,
          materials,
          profiles,
          enrollments,
          payments,
          attempts,
          enquiries,
          seriesEnrRaw,
          seriesAttemptsRaw,
          peersRaw,
          adminAllMockTestsRaw,
        ] = await Promise.all([
          fetchPublicBootstrap(),
          fetchAuthenticatedMaterials(),
          session
            ? isStudentOnly
              ? one(sb.from('profiles').select(PROFILE_STUDENT_SAFE_COLS).eq('id', stuId))
              : one(sb.from('profiles').select(PROFILE_STUDENT_SAFE_COLS).order('created_at', { ascending: false }))
            : Promise.resolve([] as Row[]),
          session
            ? isStudentOnly
              ? one(sb.from('enrollments').select('*').eq('student_id', stuId))
              : one(sb.from('enrollments').select('*'))
            : Promise.resolve([] as Row[]),
          session
            ? isStudentOnly
              ? one(sb.from('fee_payments').select('*').eq('student_id', stuId).order('date', { ascending: false }))
              : one(sb.from('fee_payments').select('*').order('date', { ascending: false }))
            : Promise.resolve([] as Row[]),
          session
            ? isStudentOnly
              ? one(sb.from('test_attempts').select(TEST_ATTEMPT_SUMMARY_COLS).eq('student_id', stuId).order('submitted_at', { ascending: false }))
              : one(sb.from('test_attempts').select(TEST_ATTEMPT_SUMMARY_COLS).order('submitted_at', { ascending: false }))
            : Promise.resolve([] as Row[]),
          session && session.role === 'ADMIN'
            ? one(sb.from('enquiries').select('*').order('created_at', { ascending: false }))
            : Promise.resolve([] as Row[]),
          session
            ? isStudentOnly
              ? one(sb.from('series_enrollments').select('*').eq('student_id', stuId))
              : one(sb.from('series_enrollments').select('*'))
            : Promise.resolve([] as Row[]),
          session
            ? isStudentOnly
              ? one(sb.from('mock_attempts').select(MOCK_ATTEMPT_SUMMARY_COLS).eq('student_id', stuId).order('submitted_at', { ascending: false }))
              : one(sb.from('mock_attempts').select(MOCK_ATTEMPT_SUMMARY_COLS).order('submitted_at', { ascending: false }))
            : Promise.resolve([] as Row[]),
          session && session.role === 'STUDENT'
            ? (async (): Promise<Row[]> => {
                try {
                  const r = await sb.rpc('get_peer_attempts');
                  return (r.data as Row[]) ?? [];
                } catch {
                  return [] as Row[];
                }
              })()
            : Promise.resolve([] as Row[]),
          session && (session.role === 'ADMIN' || session.role === 'FACULTY')
            ? one(
                sb
                  .from('mock_tests')
                  .select(MOCK_TEST_META_COLS)
                  .order('scheduled_date', { ascending: false })
                  .order('id', { ascending: false })
              )
            : Promise.resolve([] as Row[]),
        ]);

        const {
          site,
          faculty,
          courses,
          achievements,
          seriesRaw,
          subjectsRaw,
          announcements,
          allMockTestsRaw: pubMockTestsRaw,
          publicMaterialsRaw,
        } = pub;

        const allMockTestsRaw =
          adminAllMockTestsRaw.length > 0 ? adminAllMockTestsRaw : pubMockTestsRaw;

        const effectiveMaterialsRaw = materials.length > 0 ? materials : (publicMaterialsRaw ?? []);
        const tests = allMockTestsRaw;
        const seriesTestsRaw = allMockTestsRaw.filter((t: Row) => Boolean(t.series_id));
        const peers = peersRaw;

    const facultyList = faculty.map(toFaculty);
    const facultyName = (id: string | null) => facultyList.find((f) => f.id === id)?.name ?? '';
    const courseName = (id: string) =>
      courses.find((c: Row) => c.id === id)?.name ??
      seriesRaw.find((s: Row) => s.id === id)?.name ??
      effectiveMaterialsRaw.find((m: Row) => m.id === id)?.title ??
      '';

    const materialList = effectiveMaterialsRaw.map((m) =>
      toMaterial(
        m,
        courseName(m.series_id || m.course_id),
        m.series_id ? courseName(m.series_id) : undefined
      )
    );
    let localTests: MockTest[] = [];
    let localDeletedIds: string[] = [];
    let localDeletedMaterialIds: string[] = [];
    let localAttempts: TestAttempt[] = [];
    if (typeof window !== 'undefined') {
      try {
        const ct = localStorage.getItem('cga_custom_tests');
        if (ct) {
          const parsed: MockTest[] = JSON.parse(ct);
          const legacyPurgeIds = new Set([
            'mock-2', 'mock-3', 'mock-4',
            'mock-ttet-p1-cdp-1', 'mock-ttet-p1-eng-1', 'mock-ttet-p1-ben-1',
            'mock-ttet-p1-math-1', 'mock-ttet-p1-evs-1', 'mock-ttet-p2-sci-1', 'mock-ttet-p2-soc-1',
          ]);
          localTests = parsed.filter((t) => !legacyPurgeIds.has(t.id));
          if (localTests.length !== parsed.length) {
            localStorage.setItem('cga_custom_tests', JSON.stringify(localTests));
          }
        }
        const dt = localStorage.getItem('cga_deleted_tests');
        if (dt) localDeletedIds = JSON.parse(dt);
        const dmat = localStorage.getItem('cga_deleted_materials');
        if (dmat) localDeletedMaterialIds = JSON.parse(dmat);
        const at = localStorage.getItem('cga_test_attempts');
        if (at) localAttempts = JSON.parse(at);
      } catch {}
    }

    const baseMaterials = materialList.length > 0 ? materialList : INITIAL_SEED_DATA.studyMaterials;
    const mergedMaterialsMap = new Map<string, StudyMaterial>();
    baseMaterials.forEach((m) => mergedMaterialsMap.set(m.id, m));
    localDeletedMaterialIds.forEach((id) => mergedMaterialsMap.delete(id));
    const finalStudyMaterials = Array.from(mergedMaterialsMap.values());

    const dbSiteContentObj = (site.data?.content as SiteContent) ?? {};
    let localClassUpdatesMap: Record<string, OnlineClassUpdate> = {};
    let localDuesOverridesMap: Record<string, StudentDuesOverride> = {};
    if (typeof window !== 'undefined') {
      try {
        const rawCu = localStorage.getItem('cga_online_class_updates');
        if (rawCu) localClassUpdatesMap = JSON.parse(rawCu);
      } catch {}
      try {
        const rawDo = localStorage.getItem('cga_student_dues_overrides');
        if (rawDo) localDuesOverridesMap = JSON.parse(rawDo);
      } catch {}
    }
    const mergedClassUpdates: Record<string, OnlineClassUpdate> = {
      ...(dbSiteContentObj.onlineClassUpdates || {}),
      ...localClassUpdatesMap,
    };
    const mergedDuesOverrides: Record<string, StudentDuesOverride> = {
      ...(dbSiteContentObj.studentDuesOverrides || {}),
      ...localDuesOverridesMap,
    };

    const courseList = courses.map((c: Row) => {
      const mapped = toCourse(
        c,
        facultyName(c.faculty_id),
        finalStudyMaterials.filter((m) => m.courseId === c.id).map((m) => m.id)
      );
      const cu = mergedClassUpdates[mapped.id];
      if (cu) {
        mapped.onlineClassUpdate = cu;
        if (cu.hasLink || (cu.link && cu.link.trim().length > 0)) {
          mapped.hasOnlineClassLink = true;
        }
        if (session?.role === 'ADMIN' && cu.link !== undefined) {
          mapped.onlineClassLink = cu.link || undefined;
        }
      }
      if (session?.role !== 'ADMIN') {
        mapped.onlineClassLink = undefined;
      }
      return mapped;
    });

    const testListMaster = tests.map((t) => toTest(t, courseName(t.course_id || t.series_id), false, true));
    const baseMasterTests = testListMaster.length > 0 ? testListMaster : INITIAL_SEED_DATA.mockTests;

    const mergedTestsMap = new Map<string, MockTest>();
    baseMasterTests.forEach((t) => mergedTestsMap.set(t.id, t));
    localTests.forEach((lt) => {
      const serverTest = mergedTestsMap.get(lt.id);
      if (!serverTest) {
        mergedTestsMap.set(lt.id, lt);
      } else {
        // Reconcile serverTest and localTest so passage questions saved in Studio are never overwritten by stale localStorage
        const seenIds = new Set<string>();
        const seenStems = new Set<string>();
        const combinedQs: MCQQuestion[] = [];

        for (const sq of serverTest.questions || []) {
          const stem = (sq.question || '').trim().toLowerCase();
          if (sq.id) seenIds.add(sq.id);
          if (stem) seenStems.add(stem);
          combinedQs.push(sq);
        }
        for (const lq of lt.questions || []) {
          const stem = (lq.question || '').trim().toLowerCase();
          if ((lq.id && seenIds.has(lq.id)) || (stem && seenStems.has(stem))) {
            continue;
          }
          if (lq.id) seenIds.add(lq.id);
          if (stem) seenStems.add(stem);
          combinedQs.push(lq);
        }

        const grpMap = new Map<string, any>();
        for (const g of serverTest.questionGroups || []) {
          if (g && g.id) grpMap.set(g.id, g);
        }
        for (const g of lt.questionGroups || []) {
          if (g && g.id && !grpMap.has(g.id)) grpMap.set(g.id, g);
        }
        for (const q of combinedQs) {
          if (q.groupId && q.passageText && !grpMap.has(q.groupId)) {
            grpMap.set(q.groupId, {
              id: q.groupId,
              testId: serverTest.id,
              position: grpMap.size + 1,
              passageText: q.passageText,
              imagePath: q.passageImagePath || null,
              imageAlt: q.passageTitle || 'Comprehension Passage',
            });
          }
        }

        const marksPerQ = serverTest.marksPerQuestion || lt.marksPerQuestion || 1;
        mergedTestsMap.set(lt.id, {
          ...lt,
          ...serverTest,
          questions: combinedQs,
          questionGroups: Array.from(grpMap.values()),
          totalMarks: combinedQs.length > 0 ? combinedQs.length * marksPerQ : serverTest.totalMarks,
        });
      }
    });
    localDeletedIds.forEach((id) => mergedTestsMap.delete(id));
    const allMasterTests = Array.from(mergedTestsMap.values());

    // Keep localStorage in sync with reconciled server tests
    if (typeof window !== 'undefined' && localTests.length > 0) {
      try {
        const syncedLocal = localTests
          .filter((lt) => !localDeletedIds.includes(lt.id))
          .map((lt) => mergedTestsMap.get(lt.id) || lt);
        localStorage.setItem('cga_custom_tests', JSON.stringify(syncedLocal));
      } catch {}
    }

    // Only authentic students who have registered and possess phone, email, and required details
    // angatsaha825@gmail.com is granted multi-role access across Admin, Student, and Faculty
    const studentRows = profiles.filter(
      (p) =>
        (p.role === 'student' || p.email === 'angatsaha825@gmail.com') &&
        Boolean(p.name?.trim() && p.name.trim().length >= 3) &&
        Boolean(p.email?.trim()) &&
        Boolean(p.phone?.trim())
    );
    const students: StudentProfile[] = studentRows.map((p) => {
      let enr: StudentEnrollment[] = enrollments
        .filter((e) => e.student_id === p.id)
        .map((e) => {
          const c = courseList.find((x) => x.id === e.course_id);
          return {
            id: e.id,
            courseId: e.course_id,
            courseName: c?.name ?? '',
            batchName: c?.batchName ?? '',
            facultyName: c?.facultyName ?? '',
            enrolledDate: e.enrolled_date,
            progress: e.progress,
            totalFee: Number(e.total_fee),
            paidAmount: Number(e.paid_amount),
            dueAmount: Number(e.due_amount),
            nextDueDate: e.next_due_date ?? undefined,
            accessValidUntil: e.access_valid_until ?? undefined,
          };
        });

      // Also synthesize from verified course payments in fee_payments
      payments.forEach((pay: Row) => {
        if (pay.student_id === p.id && pay.status === 'Verified') {
          const cId = pay.course_id || pay.item_id;
          if (cId && !String(cId).startsWith('series-') && !enr.some((x) => x.courseId === cId)) {
            const c = courseList.find((x) => x.id === cId);
            const totalFee = Number(c?.price || pay.amount || 0);
            const paidAmount = Number(pay.amount || 0);
            enr.push({
              id: `enr-pay-${pay.id}`,
              courseId: cId,
              courseName: c?.name ?? cId,
              batchName: c?.batchName ?? 'Regular Batch',
              facultyName: c?.facultyName ?? 'Faculty',
              enrolledDate: pay.date || new Date().toISOString().slice(0, 10),
              progress: 0,
              totalFee,
              paidAmount,
              dueAmount: Math.max(0, totalFee - paidAmount),
              accessValidUntil: new Date(Date.now() + 180 * 24 * 3600 * 1000).toISOString(),
            });
          }
        }
      });

      // Apply any registration vs. monthly fee breakdown overrides
      enr = enr.map((eItem) => {
        const c = courseList.find((x) => x.id === eItem.courseId);
        const overrideKey = `${p.id}::${eItem.courseId}`;
        const ov = mergedDuesOverrides[overrideKey];
        if (ov) {
          const totalDue = Math.max(0, ov.registrationDueAmount + ov.monthlyFeeDueAmount);
          const totalPaid = Math.max(0, ov.registrationPaidAmount + ov.monthlyFeePaidAmount);
          return {
            ...eItem,
            totalFee: totalPaid + totalDue,
            paidAmount: totalPaid,
            dueAmount: totalDue,
            registrationFeeTotal: ov.registrationTotalFee,
            registrationFeePaid: ov.registrationPaidAmount,
            registrationFeeDue: ov.registrationDueAmount,
            monthlyFeeRate: ov.monthlyFeeRate,
            unpaidMonthsCount: ov.unpaidMonthsCount,
            monthlyFeeDue: ov.monthlyFeeDueAmount,
            monthlyFeePaid: ov.monthlyFeePaidAmount,
          };
        }
        const regTotal = c?.price || eItem.totalFee || 0;
        const regPaid = Math.min(regTotal, eItem.paidAmount || 0);
        const regDue = Math.max(0, regTotal - regPaid);
        const moRate = c?.monthlyFee || 0;
        const extraDue = Math.max(0, (eItem.dueAmount || 0) - regDue);
        const moDue = extraDue;
        const unpaidMoCount = moRate > 0 && moDue > 0 ? Math.max(1, Math.round(moDue / moRate)) : 0;
        return {
          ...eItem,
          registrationFeeTotal: regTotal,
          registrationFeePaid: regPaid,
          registrationFeeDue: regDue,
          monthlyFeeRate: moRate,
          unpaidMonthsCount: unpaidMoCount,
          monthlyFeeDue: moDue,
          monthlyFeePaid: Math.max(0, (eItem.paidAmount || 0) - regPaid),
        };
      });

      if (p.email === 'angatsaha825@gmail.com' && enr.length === 0) {
        enr = courseList.map((c) => ({
          id: `enr-angat-${c.id}`,
          courseId: c.id,
          courseName: c.name,
          batchName: c.batchName,
          facultyName: c.facultyName,
          enrolledDate: new Date().toISOString().slice(0, 10),
          progress: 100,
          totalFee: c.price,
          paidAmount: c.price,
          dueAmount: 0,
        }));
      }

      return {
        id: p.id,
        studentCode: p.student_code ?? '',
        name: p.name,
        email: p.email,
        phone: p.phone ?? '',
        photo: p.photo ?? '',
        guardianName: p.guardian_name ?? '',
        address: p.address ?? '',
        permanentAddress: p.permanent_address ?? '',
        qualification: p.qualification ?? '',
        targetExam: p.target_exam ?? '',
        joinedDate: p.joined_date,
        lastLoginAt: p.last_login_at ?? undefined,
        status: p.status,
        enrollments: enr,
      };
    });
    const studentName = (id: string) =>
      profiles.find((p: Row) => p.id === id)?.name ??
      students.find((s) => s.id === id)?.name ??
      (session?.userId === id ? session.name : '') ??
      'Student';
    const studentCode = (id: string) => students.find((s) => s.id === id)?.studentCode ?? '';
    const studentPhone = (id: string) => students.find((s) => s.id === id)?.phone ?? '';
    let localPayments: FeePayment[] = [];
    if (typeof window !== 'undefined') {
      try {
        const cp = localStorage.getItem('cga_custom_payments');
        if (cp) localPayments = JSON.parse(cp);
      } catch {}
    }

    const serverPayments = payments.map((p) =>
      toPayment(p, studentName(p.student_id), courseName(p.course_id || p.item_id))
    );

    // Reconcile and purge local custom payments that have been verified on server
    const verifiedSeriesIds = new Set(seriesEnrRaw.map((se) => se.series_id));
    const verifiedCourseIds = new Set(enrollments.map((e) => e.course_id));
    localPayments = localPayments.filter((lp) => {
      const isAlreadyOnServer = serverPayments.some(
        (sp) =>
          sp.id === lp.id ||
          (sp.receiptNo && sp.receiptNo === lp.receiptNo) ||
          (sp.utr && lp.utr && sp.utr.trim().toUpperCase() === lp.utr.trim().toUpperCase()) ||
          (sp.status === 'Verified' && sp.studentId === lp.studentId && (sp.courseId === lp.courseId || sp.itemId === lp.itemId))
      );
      const isEnrolledOnServer =
        (lp.courseId && (verifiedSeriesIds.has(lp.courseId) || verifiedCourseIds.has(lp.courseId))) ||
        (lp.itemId && (verifiedSeriesIds.has(lp.itemId) || verifiedCourseIds.has(lp.itemId)));
      return !isAlreadyOnServer && !isEnrolledOnServer;
    });
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('cga_custom_payments', JSON.stringify(localPayments));
      } catch {}
    }

    const feePayments: FeePayment[] = [
      ...localPayments.filter((lp) => !serverPayments.some((sp) => sp.id === lp.id)),
      ...serverPayments,
    ];

    const testTitle = (id: string) => allMasterTests.find((t) => t.id === id)?.title ?? '';
    const testCourse = (id: string) => allMasterTests.find((t) => t.id === id)?.courseId ?? '';

    // Authoritative attempt aggregation across mock_attempts (primary) and test_attempts (legacy)
    const seenAttemptIds = new Set<string>();
    const serverAttempts: TestAttempt[] = [];

    // 1. Ingest submitted mock_attempts (used by submit_mock_attempt RPC)
    for (const m of seriesAttemptsRaw) {
      if (!m.submitted_at) continue;
      const strId = String(m.id);
      seenAttemptIds.add(strId);
      const targetTest = allMasterTests.find((t) => t.id === m.test_id);
      const secs = Number(m.time_taken_seconds ?? 0);
      serverAttempts.push({
        id: strId,
        testId: m.test_id,
        testTitle: targetTest?.title || testTitle(m.test_id) || 'Mock Test',
        courseId: targetTest?.courseId || testCourse(m.test_id) || '',
        studentId: m.student_id,
        studentName: studentName(m.student_id),
        score: Number(m.score ?? 0),
        totalMarks: Number(m.total_marks ?? targetTest?.totalMarks ?? 30),
        correctCount: Number(m.correct_count ?? 0),
        wrongCount: Number(m.wrong_count ?? 0),
        unattemptedCount: Number(m.unattempted_count ?? 0),
        accuracy: Number(m.accuracy ?? 0),
        timeTakenMinutes: m.time_taken_minutes ?? Math.max(1, Math.round(secs / 60)),
        timeTakenSeconds: secs > 0 ? secs : undefined,
        submittedAt: formatStamp(m.submitted_at),
        answers: (m.answers as Record<string, number>) ?? {},
      });
    }

    // 2. Ingest legacy test_attempts without duplication
    for (const a of attempts) {
      const strId = String(a.id);
      if (seenAttemptIds.has(strId)) continue;
      seenAttemptIds.add(strId);
      const targetTest = allMasterTests.find((t) => t.id === a.test_id);
      serverAttempts.push(
        toAttempt(a, targetTest?.title || testTitle(a.test_id), targetTest?.courseId || testCourse(a.test_id), studentName(a.student_id))
      );
    }

    const testAttempts: TestAttempt[] = [
      ...serverAttempts,
      ...localAttempts.filter((la) => !serverAttempts.some((sa) => sa.id === la.id)),
      // anonymised peer scores (students only) so batch rank works
      ...peers.map((p) =>
        toAttempt(
          {
            id: p.id,
            test_id: p.test_id,
            student_id: 'peer',
            score: p.score,
            total_marks: 0,
            correct_count: 0,
            wrong_count: 0,
            unattempted_count: 0,
            accuracy: 0,
            time_taken_minutes: p.time_taken_minutes,
            submitted_at: new Date(0).toISOString(),
            answers: {},
          },
          testTitle(p.test_id),
          testCourse(p.test_id),
          'Classmate'
        )
      ),
    ];

    const isStudent = !session || session.role === 'STUDENT';
    const currentStudentId = session?.userId;
    const currentStudentName = session?.name;

    // Distribute questions separately:
    // If student has not submitted, only questions and options are sent (answer keys & explanations masked).
    // Once submitted (or for admin/faculty), full questions with solutions are available.
    const finalMockTests: MockTest[] = allMasterTests.map((t) => {
      const hasSubmitted = testAttempts.some(
        (a) =>
          a.testId === t.id &&
          (a.studentId === currentStudentId ||
            a.studentId === 'me' ||
            (currentStudentName && a.studentName === currentStudentName))
      );

      if (isStudent && !hasSubmitted) {
        return {
          ...t,
          questions: (t.questions || []).map((q) => ({
            ...q,
            correctOptionIndex: -1,
            explanation: '',
            explanationBn: '',
          })),
        };
      }

      return t;
    });

    const enquiryList: EnquiryItem[] = enquiries.map((e) => ({
      id: e.id,
      name: e.name,
      phone: e.phone,
      email: e.email,
      courseInterest: e.course_interest,
      message: e.message,
      createdAt: formatStamp(e.created_at),
    }));

    const resultDb: CgaDatabase = {
      siteContent: {
        ...INITIAL_SEED_DATA.siteContent,
        ...((site.data?.content as SiteContent) ?? {}),
        standalonePackages:
          ((site.data?.content as SiteContent)?.standalonePackages) ??
          INITIAL_SEED_DATA.siteContent.standalonePackages,
        campusImages: (() => {
          const dbContent = site.data?.content as SiteContent | undefined;
          if (dbContent && Array.isArray(dbContent.campusImages)) {
            return dbContent.campusImages.slice(0, 20);
          }
          return INITIAL_SEED_DATA.siteContent.campusImages || [];
        })(),
        urgentPopupAnnouncements: (() => {
          const dbContent = site.data?.content as SiteContent | undefined;
          if (dbContent && Array.isArray(dbContent.urgentPopupAnnouncements)) {
            return dbContent.urgentPopupAnnouncements;
          }
          return INITIAL_SEED_DATA.siteContent.urgentPopupAnnouncements || [];
        })(),
        dailyCaMcqBanners: (() => {
          const dbContent = site.data?.content as SiteContent | undefined;
          if (dbContent && Array.isArray(dbContent.dailyCaMcqBanners)) {
            return dbContent.dailyCaMcqBanners;
          }
          return INITIAL_SEED_DATA.siteContent.dailyCaMcqBanners || [];
        })(),
        onlineClassUpdates: (() => {
          const dbContent = site.data?.content as SiteContent | undefined;
          let localUpdates: Record<string, OnlineClassUpdate> = {};
          if (typeof window !== 'undefined') {
            try {
              const raw = localStorage.getItem('cga_online_class_updates');
              if (raw) localUpdates = JSON.parse(raw);
            } catch {}
          }
          return {
            ...(dbContent?.onlineClassUpdates || {}),
            ...localUpdates,
          };
        })(),
        studentDuesOverrides: (() => {
          const dbContent = site.data?.content as SiteContent | undefined;
          let localOverrides: Record<string, StudentDuesOverride> = {};
          if (typeof window !== 'undefined') {
            try {
              const raw = localStorage.getItem('cga_student_dues_overrides');
              if (raw) localOverrides = JSON.parse(raw);
            } catch {}
          }
          return {
            ...(dbContent?.studentDuesOverrides || {}),
            ...localOverrides,
          };
        })(),
        whatsappGroupUrl:
          (site.data?.content as SiteContent | undefined)?.whatsappGroupUrl ||
          INITIAL_SEED_DATA.siteContent.whatsappGroupUrl ||
          'https://chat.whatsapp.com/',
        facebookProfileUrl:
          (site.data?.content as SiteContent | undefined)?.facebookProfileUrl ||
          INITIAL_SEED_DATA.siteContent.facebookProfileUrl ||
          'https://www.facebook.com/',
        eServicesItems: (() => {
          const dbContent = site.data?.content as SiteContent | undefined;
          if (dbContent && Array.isArray(dbContent.eServicesItems)) {
            return dbContent.eServicesItems;
          }
          return INITIAL_SEED_DATA.siteContent.eServicesItems || [];
        })(),
      },
      courses: courseList.length > 0 ? courseList : INITIAL_SEED_DATA.courses,
      faculty: facultyList.length > 0 ? facultyList : INITIAL_SEED_DATA.faculty,
      achievements:
        achievements.length > 0
          ? (achievements.map((a: Row) => ({ ...a, photo: a.photo ?? '' })) as Achievement[])
          : INITIAL_SEED_DATA.achievements,
      studyMaterials: finalStudyMaterials,
      mockTests: finalMockTests,
      testAttempts,
      students,
      feePayments,
      announcements:
        announcements.length > 0
          ? (announcements.map((a) => ({
              id: a.id,
              title: a.title,
              content: a.content,
              targetBatch: a.target_batch,
              targetLabel: a.target_label,
              priority: a.priority,
              date: a.date,
              author: a.author,
            })) as Announcement[])
          : INITIAL_SEED_DATA.announcements,
      enquiries: enquiryList,
      mockSeries: seriesRaw.length > 0 ? seriesRaw.map(toMockSeries) : INITIAL_SEED_DATA.mockSeries,
      mockSubjects: subjectsRaw.length > 0 ? subjectsRaw.map(toMockSubject) : INITIAL_SEED_DATA.mockSubjects,
      seriesTests: seriesTestsRaw.length > 0 ? seriesTestsRaw.map(toSeriesMockTest) : INITIAL_SEED_DATA.seriesTests,
      seriesEnrollments: (() => {
        const fromSb = seriesEnrRaw.map((e: Row) => ({
          id: e.id,
          studentId: e.student_id,
          seriesId: e.series_id,
          paymentId: e.payment_id ?? undefined,
          enrolledAt: e.enrolled_at,
          accessValidUntil: e.access_valid_until ?? undefined,
        }));
        const existingKeys = new Set(fromSb.map((x) => `${x.studentId}::${x.seriesId}`));

        // Synthesize any series enrollment from verified payments
        payments.forEach((p: Row) => {
          if (p.status === 'Verified') {
            const targetSeriesId = p.item_id || p.course_id;
            const isSeries =
              p.item_type === 'mock_series' ||
              (targetSeriesId && String(targetSeriesId).startsWith('series-')) ||
              (p.remarks && String(p.remarks).includes('mock_series'));
            if (isSeries && p.student_id && targetSeriesId) {
              const key = `${p.student_id}::${targetSeriesId}`;
              if (!existingKeys.has(key)) {
                existingKeys.add(key);
                fromSb.push({
                  id: `pay-enr-${p.id}`,
                  studentId: p.student_id,
                  seriesId: targetSeriesId,
                  paymentId: p.id,
                  enrolledAt: p.reviewed_at || p.date || new Date().toISOString(),
                  accessValidUntil: new Date(Date.now() + 180 * 24 * 3600 * 1000).toISOString(),
                });
              }
            }
          }
        });

        if (typeof window !== 'undefined') {
          try {
            const storedSe = localStorage.getItem('cga_series_enrollments');
            if (storedSe) {
              const localList = JSON.parse(storedSe);
              localList.forEach((item: any) => {
                const key = `${item.studentId}::${item.seriesId}`;
                if (!existingKeys.has(key)) {
                  existingKeys.add(key);
                  fromSb.push(item);
                }
              });
            }
          } catch {}
        }
        return fromSb;
      })(),
      seriesAttempts: seriesAttemptsRaw.map((a: Row) =>
        toSeriesAttempt(a, studentName(a.student_id), studentCode(a.student_id), studentPhone(a.student_id))
      ),
      mockSubjectPosts: (() => {
        if (typeof window !== 'undefined') {
          try {
            const stored = localStorage.getItem('cga_mock_subject_posts');
            if (stored) return JSON.parse(stored);
          } catch {}
        }
        return INITIAL_SEED_DATA.mockSubjectPosts || [];
      })(),
    };

    const catalogVersion = latestKnownCatalogVersion || (await fetchCatalogVersionStamp());

    dbCache = {
      data: resultDb,
      timestamp: Date.now(),
      sessionKey,
      catalogVersion,
    };

    if (typeof window !== 'undefined') {
      // High-capacity asynchronous IndexedDB cache (50–500 MB) — avoids main-thread JSON.stringify lag
      void deviceCacheSet(`db_v2_${sessionKey}`, {
        data: resultDb,
        timestamp: Date.now(),
        sessionKey,
        catalogVersion,
      });
    }

    return resultDb;
      } finally {
        pendingLoadPromise = null;
      }
    })();

    pendingLoadPromise = loadTask;
    return loadTask;
  },

  // ============ PUBLIC ============
  async submitEnquiry(e: Omit<EnquiryItem, 'id' | 'createdAt'>): Promise<ServiceResult> {
    const sb = this.client();
    const cleanPhone = e.phone.replace(/\D/g, '');
    const { data: rl } = await sb.rpc('check_rate_limit', {
      p_key: `enquiry_${cleanPhone || 'anon'}`,
      p_limit: 5,
      p_window_seconds: 3600,
    });
    if (rl && !rl.allowed) {
      return {
        success: false,
        error: `Enquiry submission limit reached. Please wait ${rl.retryAfter || 60} seconds before submitting another enquiry.`,
      };
    }

    const { error } = await sb.from('enquiries').insert({
      name: e.name,
      phone: e.phone,
      email: e.email,
      course_interest: e.courseInterest,
      message: e.message,
    });
    return error ? { success: false, error: msg(error, 'Could not submit enquiry.') } : { success: true };
  },

  // ============ STUDENT ACTIONS (server-validated RPCs) ============
  async updateOwnProfile(id: string, u: Partial<StudentProfile>): Promise<ServiceResult> {
    const { error } = await this.client()
      .from('profiles')
      .update({
        name: u.name,
        phone: u.phone,
        photo: u.photo,
        guardian_name: u.guardianName,
        address: u.address,
        qualification: u.qualification,
        target_exam: u.targetExam,
      })
      .eq('id', id);
    return error ? { success: false, error: msg(error, 'Update failed.') } : { success: true };
  },

  /** Security verification: verify current password for critical credential changes */
  async verifyCurrentPassword(password: string): Promise<boolean> {
    const sb = this.client();
    const { data: userRes } = await sb.auth.getUser();
    if (!userRes.user?.email) return false;
    const { error } = await sb.auth.signInWithPassword({
      email: userRes.user.email,
      password,
    });
    return !error;
  },

  /** Change user password with strict current password verification */
  async changePassword(currentPassword: string, newPassword: string): Promise<ServiceResult> {
    const sb = this.client();
    const { data: userRes } = await sb.auth.getUser();
    if (!userRes.user?.email) return { success: false, error: 'User session not found. Please log in again.' };

    if (!newPassword || newPassword.length < 8) {
      return { success: false, error: 'New password must be at least 8 characters long.' };
    }

    // 1. Verify current password
    const { error: verifyErr } = await sb.auth.signInWithPassword({
      email: userRes.user.email,
      password: currentPassword,
    });
    if (verifyErr) {
      return { success: false, error: 'Current password verification failed. Please enter your correct current password.' };
    }

    // 2. Update password in Supabase Auth
    const { error: updateErr } = await sb.auth.updateUser({ password: newPassword });
    if (updateErr) {
      return { success: false, error: msg(updateErr, 'Could not update password.') };
    }

    await this.logSecurityEvent('PASSWORD_CHANGED', { email: userRes.user.email });
    return { success: true };
  },

  /** Change user email address with current password verification and confirmation flow */
  async changeEmail(currentPassword: string, newEmail: string): Promise<ServiceResult<{ needsConfirmation: boolean }>> {
    const sb = this.client();
    const { data: userRes } = await sb.auth.getUser();
    if (!userRes.user?.email) return { success: false, error: 'User session not found. Please log in again.' };

    const cleanEmail = newEmail.trim().toLowerCase();
    if (!isEmail(cleanEmail)) {
      return { success: false, error: 'Please enter a valid email address.' };
    }
    if (cleanEmail === userRes.user.email.toLowerCase()) {
      return { success: false, error: 'New email address must be different from your current email.' };
    }

    // 1. Verify current password
    const { error: verifyErr } = await sb.auth.signInWithPassword({
      email: userRes.user.email,
      password: currentPassword,
    });
    if (verifyErr) {
      return { success: false, error: 'Current password verification failed. Please enter your correct current password.' };
    }

    // 2. Dispatch email change in Supabase Auth
    const redirectUrl = typeof window !== 'undefined' ? `${window.location.origin}/login` : 'http://localhost:3000/login';
    const { error: updateErr } = await sb.auth.updateUser(
      { email: cleanEmail },
      { emailRedirectTo: redirectUrl }
    );
    if (updateErr) {
      return { success: false, error: msg(updateErr, 'Could not initiate email update.') };
    }

    // 3. Sync profile email and access_allowlist
    await sb.from('profiles').update({ email: cleanEmail }).eq('id', userRes.user.id);
    await sb.from('access_allowlist').update({ identifier: cleanEmail }).eq('identifier', userRes.user.email);

    await this.logSecurityEvent('EMAIL_CHANGE_REQUESTED', { oldEmail: userRes.user.email, newEmail: cleanEmail });
    return { success: true, needsConfirmation: true };
  },

  /** Change user mobile number with current password verification and duplicate check */
  async changePhone(currentPassword: string, newPhone: string): Promise<ServiceResult> {
    const sb = this.client();
    const { data: userRes } = await sb.auth.getUser();
    if (!userRes.user?.email) return { success: false, error: 'User session not found. Please log in again.' };

    const cleanPhone = normalizePhone(newPhone);
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      return { success: false, error: 'Please enter a valid 10-digit Indian mobile number.' };
    }

    // 1. Verify current password
    const { error: verifyErr } = await sb.auth.signInWithPassword({
      email: userRes.user.email,
      password: currentPassword,
    });
    if (verifyErr) {
      return { success: false, error: 'Current password verification failed. Please enter your correct current password.' };
    }

    // 2. Verify phone availability
    const available = await this.isPhoneAvailable(cleanPhone);
    if (!available) {
      return { success: false, error: 'This mobile number is already registered to another user account.' };
    }

    // 3. Update auth metadata and profile
    await sb.auth.updateUser({
      data: { phone: cleanPhone },
    });

    const { error: profErr } = await sb
      .from('profiles')
      .update({ phone: cleanPhone })
      .eq('id', userRes.user.id);

    if (profErr) {
      return { success: false, error: msg(profErr, 'Could not update mobile number in profile.') };
    }

    const oldPhone = userRes.user.user_metadata?.phone;
    if (oldPhone) {
      await sb.from('access_allowlist').update({ identifier: cleanPhone }).eq('identifier', oldPhone);
    }

    await this.logSecurityEvent('PHONE_CHANGED', { email: userRes.user.email, newPhone: cleanPhone });
    return { success: true };
  },

  async enrol(p: {
    courseId: string;
    paymentType: 'Full Payment' | 'Instalment 1';
    paymentMode: FeePayment['paymentMode'];
    studentId?: string;
  }): Promise<ServiceResult<{ receipt: FeePayment }>> {
    const { data, error } = await this.client().rpc('enroll_in_course', {
      p_course_id: p.courseId,
      p_payment_type: p.paymentType,
      p_payment_mode: p.paymentMode,
      p_student_id: p.studentId ?? null,
    });
    if (error) return { success: false, error: msg(error, 'Enrolment failed.') };
    return { success: true, receipt: data as FeePayment };
  },

  async payDue(p: {
    courseId: string;
    amount: number;
    paymentMode: FeePayment['paymentMode'];
    remarks?: string;
    studentId?: string;
  }): Promise<ServiceResult<{ receipt: FeePayment }>> {
    const { data, error } = await this.client().rpc('pay_course_due', {
      p_course_id: p.courseId,
      p_amount: p.amount,
      p_payment_mode: p.paymentMode,
      p_remarks: p.remarks ?? null,
      p_student_id: p.studentId ?? null,
    });
    if (error) return { success: false, error: msg(error, 'Payment failed.') };
    return { success: true, receipt: data as FeePayment };
  },

  /** Submits a student payment with UTR and screenshot for admin review */
  async submitPaymentVerification(p: {
    studentId: string;
    studentName?: string;
    courseId: string;
    courseName?: string;
    amount: number;
    paymentMode: FeePayment['paymentMode'];
    paymentType: FeePayment['paymentType'];
    utr: string;
    screenshotUrl?: string;
    remarks?: string;
    referenceCode?: string;
    itemType?: string;
    itemId?: string;
  }): Promise<ServiceResult<{ receipt: FeePayment }>> {
    const sb = this.client();

    let effectiveStudentId = p.studentId;
    const isStudentUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(effectiveStudentId);
    if (!isStudentUuid) {
      try {
        const { data: authData } = await sb.auth.getUser();
        if (authData?.user?.id) {
          effectiveStudentId = authData.user.id;
        }
      } catch {}
    }

    const isSeries =
      p.itemType === 'mock_series' ||
      p.courseId.startsWith('series-') ||
      p.courseId.includes('mock') ||
      p.courseId.includes('ttet-2026') ||
      p.remarks?.includes('mock_series');
    const isMaterial = p.itemType === 'material' || p.courseId.startsWith('mat-') || p.remarks?.includes('material');

    let courseIdForDb: string | null = null;
    let itemTypeForDb = p.itemType || (isSeries ? 'mock_series' : isMaterial ? 'material' : 'course');
    let itemIdForDb = p.itemId || p.courseId;

    if (isSeries) {
      itemTypeForDb = 'mock_series';
      courseIdForDb = null;
    } else if (isMaterial) {
      itemTypeForDb = 'material';
      courseIdForDb = null;
    } else {
      try {
        const { data: crs } = await sb.from('courses').select('id').eq('id', p.courseId).maybeSingle();
        if (crs) {
          courseIdForDb = crs.id;
        }
      } catch {}
    }

    // Strict Single Enrollment & Payment Acceptance Policy:
    // One student can enroll for any specific course or mock test only once.
    try {
      const { data: existingRecords } = await sb
        .from('fee_payments')
        .select('id, status, utr, course_id, item_id')
        .eq('student_id', effectiveStudentId);

      const existingActive = (existingRecords || []).find(
        (r: any) =>
          ((r.item_id === itemIdForDb) || (r.course_id === p.courseId)) &&
          (r.status === 'Pending' || r.status === 'Verified')
      );
      if (existingActive) {
        if (existingActive.status === 'Verified') {
          return {
            success: false,
            error: 'You are already enrolled in this course or mock test series. Multiple enrolments are not permitted.',
          };
        }
        return {
          success: false,
          error:
            'A payment verification request for this course or mock test series is already pending admin verification. Payment is accepted only once per enrollment.',
        };
      }
    } catch {}

    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('cga_custom_payments');
        const list: FeePayment[] = stored ? JSON.parse(stored) : [];
        const localActive = list.find(
          (r) =>
            (r.studentId === effectiveStudentId || r.studentId === p.studentId) &&
            (r.courseId === p.courseId || (r as any).itemId === itemIdForDb) &&
            (r.status === 'Pending' || r.status === 'Verified')
        );
        if (localActive) {
          if (localActive.status === 'Verified') {
            return {
              success: false,
              error: 'You are already enrolled in this course or mock test. Multiple enrolments are not permitted.',
            };
          }
          return {
            success: false,
            error:
              'A payment verification request for this course or mock test is already pending admin verification. Payment is accepted only once per enrollment.',
          };
        }
      } catch {}
    }

    const receiptNo = p.referenceCode || `${PAYMENT_SETTINGS.receiptPrefix}${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

    const newPayment: FeePayment = {
      id: `pay-${Date.now()}`,
      receiptNo,
      studentId: effectiveStudentId,
      studentName: p.studentName || 'Student',
      courseId: p.courseId,
      courseName: p.courseName || (isSeries ? 'Tripura TET Mock Test Series' : 'Course'),
      amount: p.amount,
      paymentMode: p.paymentMode,
      paymentType: p.paymentType,
      date: new Date().toISOString().split('T')[0],
      remarks: p.remarks || `UPI Payment (UTR: ${p.utr})`,
      status: 'Pending',
      utr: p.utr,
      screenshot: p.screenshotUrl,
      itemType: itemTypeForDb,
      itemId: itemIdForDb,
    };

    let paymentRequestId: string | null = null;
    const isUuidStudent = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(effectiveStudentId);

    // 1. Insert into payment_requests table
    let feePaymentPersisted = false;
    let lastDbError: string | null = null;

    if (isUuidStudent) {
      try {
        const reqPayload: Record<string, unknown> = {
          student_id: effectiveStudentId,
          item_type: itemTypeForDb,
          item_id: itemIdForDb,
          payment_type: p.paymentType === 'Instalment 1' ? 'instalment_1' : 'full',
          expected_amount: p.amount,
          reference_code: receiptNo,
          payment_channel: p.paymentMode === 'Net Banking' ? 'bank_transfer' : 'upi',
          payment_method: p.paymentMode === 'Net Banking' ? 'bank_transfer' : 'upi_manual',
          utr: p.utr,
          utr_normalized: p.utr.trim().toUpperCase(),
          screenshot_path: p.screenshotUrl || null,
          status: 'pending_review',
          expires_at: new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
        };
        const { data: prData, error: prErr } = await sb
          .from('payment_requests')
          .insert(reqPayload)
          .select('id')
          .single();
        if (prData?.id) {
          paymentRequestId = prData.id;
        }
        if (prErr) {
          lastDbError = prErr.message || lastDbError;
          console.warn('[submitPaymentVerification] payment_requests insert warning:', prErr);
        }
      } catch (e) {
        lastDbError = e instanceof Error ? e.message : lastDbError;
        console.warn('[submitPaymentVerification] payment_requests insert exception:', e);
      }
    }

    // 2. Insert into fee_payments table
    if (isUuidStudent) {
      try {
        const insertPayload: Record<string, unknown> = {
          receipt_no: newPayment.receiptNo,
          student_id: effectiveStudentId,
          course_id: courseIdForDb,
          item_type: itemTypeForDb,
          item_id: itemIdForDb,
          amount: newPayment.amount,
          payment_mode: newPayment.paymentMode,
          payment_type: newPayment.paymentType,
          payment_method: newPayment.paymentMode === 'Net Banking' ? 'bank_transfer' : 'upi_manual',
          date: newPayment.date,
          remarks: newPayment.remarks,
          status: 'Pending',
          utr: p.utr,
          screenshot_url: p.screenshotUrl || null,
          payment_request_id: paymentRequestId,
        };
        const { data: inserted, error: insertError } = await sb
          .from('fee_payments')
          .insert(insertPayload)
          .select()
          .single();
        if (inserted && (inserted as { id?: string }).id) {
          newPayment.id = (inserted as { id: string }).id;
          feePaymentPersisted = true;
        }
        if (insertError) {
          lastDbError = insertError.message || lastDbError;
          console.error('[submitPaymentVerification] fee_payments insert error:', insertError);
        }
      } catch (e) {
        lastDbError = e instanceof Error ? e.message : lastDbError;
        console.error('[submitPaymentVerification] fee_payments exception:', e);
      }

      // Never report false success if the payment failed to persist in Supabase
      if (!feePaymentPersisted && !paymentRequestId) {
        return {
          success: false,
          error:
            lastDbError ||
            'Could not save your payment submission to the server. Please check your internet connection and try again.',
        };
      }
    }

    // 3. Fallback client-side state caching (deduplicated against existing local records)
    try {
      if (typeof window !== 'undefined') {
        const stored = localStorage.getItem('cga_custom_payments');
        const list: FeePayment[] = stored ? JSON.parse(stored) : [];
        const filteredList = list.filter(
          (item) => item.receiptNo !== receiptNo && item.id !== newPayment.id && !(item.studentId === effectiveStudentId && item.utr === p.utr)
        );
        filteredList.unshift(newPayment);
        localStorage.setItem('cga_custom_payments', JSON.stringify(filteredList));

        const storedRequests = JSON.parse(localStorage.getItem('cga_payment_requests') || '[]');
        const filteredRequests = storedRequests.filter(
          (r: any) => r.referenceCode !== receiptNo && r.reference_code !== receiptNo && !(r.studentId === effectiveStudentId && r.utr === p.utr)
        );
        filteredRequests.unshift({
          id: paymentRequestId || newPayment.id,
          studentId: effectiveStudentId,
          studentName: p.studentName || 'Student',
          itemType: itemTypeForDb,
          itemId: itemIdForDb,
          itemTitle: p.courseName || newPayment.courseName,
          paymentType: p.paymentType === 'Instalment 1' ? 'instalment_1' : 'full',
          expectedAmount: p.amount,
          referenceCode: receiptNo,
          paymentChannel: p.paymentMode === 'Net Banking' ? 'bank_transfer' : 'upi',
          paymentMethod: p.paymentMode === 'Net Banking' ? 'bank_transfer' : 'upi_manual',
          utr: p.utr,
          utrNormalized: p.utr.trim().toUpperCase(),
          screenshotPath: p.screenshotUrl || null,
          status: 'pending_review',
          createdAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
        });
        localStorage.setItem('cga_payment_requests', JSON.stringify(filteredRequests));
      }
    } catch {}

    return { success: true, receipt: newPayment };
  },

  async approvePayment(paymentId: string, reviewedBy = 'CGA Administrator'): Promise<ServiceResult> {
    invalidateDbCache();
    const sb = this.client();
    let approvedPayment: FeePayment | null = null;

    // 1. Try atomic database approval RPC first — if it succeeds, return immediately to avoid double-crediting paid_amount
    try {
      const { data: rpcData, error: rpcErr } = await sb.rpc('cga_direct_approve_fee_payment', {
        p_payment_id: paymentId,
        p_reviewed_by: reviewedBy,
      });
      if (!rpcErr && rpcData && (rpcData as any).success === true) {
        return { success: true };
      }
    } catch (e) {
      console.warn('[approvePayment] cga_direct_approve_fee_payment notice:', e);
    }

    try {
      const { data } = await sb
        .from('fee_payments')
        .update({
          status: 'Verified',
          reviewed_by: reviewedBy,
          reviewed_at: new Date().toISOString(),
        })
        .or(`id.eq.${paymentId},receipt_no.eq.${paymentId},payment_request_id.eq.${paymentId}`)
        .select()
        .maybeSingle();
      if (data) approvedPayment = data as any;
    } catch {}

    // Update payment_requests if present
    try {
      const { data: prData } = await sb
        .from('payment_requests')
        .update({
          status: 'approved',
          reviewed_at: new Date().toISOString(),
        })
        .or(`id.eq.${paymentId},reference_code.eq.${paymentId}`)
        .select()
        .maybeSingle();

      if (!approvedPayment && prData) {
        approvedPayment = {
          id: prData.id,
          receiptNo: prData.reference_code,
          studentId: prData.student_id,
          studentName: 'Student',
          courseId: prData.item_id,
          courseName: prData.item_id,
          amount: Number(prData.amount_received || prData.expected_amount || 0),
          paymentMode: prData.payment_channel === 'bank_transfer' ? 'Net Banking' : 'UPI',
          paymentType: 'Full Payment',
          date: new Date().toISOString().slice(0, 10),
          status: 'Verified',
          reviewedBy,
          reviewedAt: new Date().toISOString(),
          remarks: `Admin approved. Ref: ${prData.reference_code}`,
          itemType: prData.item_type,
          itemId: prData.item_id,
        };
      }
    } catch {}

    try {
      if (typeof window !== 'undefined') {
        const stored = localStorage.getItem('cga_custom_payments');
        if (stored) {
          const list: FeePayment[] = JSON.parse(stored);
          const found = list.find((p) => p.id === paymentId || p.receiptNo === paymentId);
          if (found) {
            found.status = 'Verified';
            found.reviewedBy = reviewedBy;
            found.reviewedAt = new Date().toISOString();
            localStorage.setItem('cga_custom_payments', JSON.stringify(list));
            approvedPayment = found;
          }
        }
      }
    } catch {}

    // Fallback: check cga_payment_requests if not found in fee_payments
    if (!approvedPayment && typeof window !== 'undefined') {
      try {
        const storedReqs = localStorage.getItem('cga_payment_requests');
        if (storedReqs) {
          const rList = JSON.parse(storedReqs);
          const req = rList.find((r: any) => r.id === paymentId || r.referenceCode === paymentId);
          if (req) {
            req.status = 'approved';
            localStorage.setItem('cga_payment_requests', JSON.stringify(rList));
            approvedPayment = {
              id: req.id,
              receiptNo: req.referenceCode,
              studentId: req.studentId,
              studentName: req.studentName || 'Student',
              courseId: req.itemId,
              courseName: req.itemId,
              amount: req.amountReceived || req.expectedAmount,
              paymentMode: req.paymentChannel === 'bank_transfer' ? 'Net Banking' : 'UPI',
              paymentType: req.paymentType === 'instalment_1' ? 'Instalment 1' : req.paymentType === 'instalment_2' ? 'Instalment 2' : 'Full Payment',
              date: new Date().toISOString().slice(0, 10),
              status: 'Verified',
              reviewedBy,
              reviewedAt: new Date().toISOString(),
              remarks: `Admin approved. Ref: ${req.referenceCode}`,
              itemType: req.itemType,
              itemId: req.itemId,
            };
          }
        }
      } catch {}
    }

    // Unlock mock series or course in permanent state upon admin verification
    if (approvedPayment) {
      const raw = approvedPayment as any;
      const targetSeriesId = raw.item_id || raw.itemId || raw.course_id || raw.courseId;
      const targetStudentId = raw.student_id || raw.studentId;
      const targetItemType = raw.item_type || raw.itemType;
      const isSeries =
        targetItemType === 'mock_series' ||
        targetSeriesId?.startsWith('series-') ||
        raw.remarks?.includes('mock_series');
      const isMaterial =
        targetItemType === 'material' ||
        targetSeriesId?.startsWith('mat-') ||
        raw.remarks?.includes('material');

      if (isSeries && targetStudentId && targetSeriesId) {
        const isCaSeries = targetSeriesId === 'series-current-affairs';
        const paidNum = Number(raw.amount || 0);
        const validityDays = isCaSeries
          ? paidNum >= 400
            ? 365
            : 30
          : 180;
        const validUntilIso = new Date(Date.now() + validityDays * 24 * 3600 * 1000).toISOString();

        try {
          const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw.id);
          await sb.from('series_enrollments').upsert(
            {
              student_id: targetStudentId,
              series_id: targetSeriesId,
              payment_id: isUuid ? raw.id : null,
              enrolled_at: new Date().toISOString(),
              access_valid_until: validUntilIso,
            },
            { onConflict: 'student_id, series_id' }
          );
        } catch (e) {
          console.error('[approvePayment] series_enrollments upsert error:', e);
        }

        try {
          if (typeof window !== 'undefined') {
            const storedSe = localStorage.getItem('cga_series_enrollments');
            const seList = storedSe ? JSON.parse(storedSe) : [];
            if (!seList.some((e: any) => e.studentId === targetStudentId && e.seriesId === targetSeriesId)) {
              seList.push({
                id: `ser-enr-${Date.now()}`,
                studentId: targetStudentId,
                seriesId: targetSeriesId,
                paymentId: raw.id,
                enrolledAt: new Date().toISOString(),
                accessValidUntil: validUntilIso,
              });
              localStorage.setItem('cga_series_enrollments', JSON.stringify(seList));
            }
          }
        } catch {}
      } else if (isMaterial && targetStudentId && targetSeriesId) {
        // Study Material direct purchase unlocking
        try {
          const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw.id);
          await sb.from('material_access').upsert(
            {
              student_id: targetStudentId,
              material_id: targetSeriesId,
              granted_via: 'purchase',
              payment_request_id: isUuid ? raw.id : null,
              granted_at: new Date().toISOString(),
            },
            { onConflict: 'student_id, material_id' }
          );
        } catch {}

        try {
          if (typeof window !== 'undefined') {
            const storedMa = localStorage.getItem('cga_material_access');
            const maList = storedMa ? JSON.parse(storedMa) : [];
            if (!maList.some((e: any) => e.studentId === targetStudentId && e.materialId === targetSeriesId)) {
              maList.push({
                id: `mat-acc-${Date.now()}`,
                studentId: targetStudentId,
                materialId: targetSeriesId,
                grantedVia: 'purchase',
                paymentRequestId: raw.id,
                grantedAt: new Date().toISOString(),
              });
              localStorage.setItem('cga_material_access', JSON.stringify(maList));
            }
          }
        } catch {}
      } else if (targetStudentId && targetSeriesId) {
        // Course enrolment unlocking with authoritative server course price & cumulative paid tracking
        try {
          const [{ data: courseRow }, { data: existingEnr }] = await Promise.all([
            sb.from('courses').select('price').eq('id', targetSeriesId).maybeSingle(),
            sb
              .from('enrollments')
              .select('paid_amount, total_fee, enrolled_date')
              .eq('student_id', targetStudentId)
              .eq('course_id', targetSeriesId)
              .maybeSingle(),
          ]);

          const thisAmount = Math.max(0, Number(raw.amount || 0));
          const authoritativeFee = Math.max(
            Number(courseRow?.price || 0),
            Number(existingEnr?.total_fee || 0),
            thisAmount
          );
          const cumulativePaid = Math.max(0, Number(existingEnr?.paid_amount || 0)) + thisAmount;
          const remainingDue = Math.max(0, authoritativeFee - cumulativePaid);

          await sb.from('enrollments').upsert(
            {
              student_id: targetStudentId,
              course_id: targetSeriesId,
              enrolled_date: existingEnr?.enrolled_date || new Date().toISOString().slice(0, 10),
              paid_amount: cumulativePaid,
              total_fee: authoritativeFee,
              due_amount: remainingDue,
              progress: 0,
              access_valid_until: new Date(Date.now() + 180 * 24 * 3600 * 1000).toISOString(),
            },
            { onConflict: 'student_id, course_id' }
          );
        } catch (e) {
          console.error('[approvePayment] enrollments upsert error:', e);
        }
      }
    }

    return { success: true };
  },

  async rejectPayment(paymentId: string, reason: string): Promise<ServiceResult> {
    invalidateDbCache();
    const sb = this.client();
    try {
      await sb
        .from('fee_payments')
        .update({
          status: 'Rejected',
          rejection_reason: reason,
          reviewed_at: new Date().toISOString(),
        })
        .or(`id.eq.${paymentId},receipt_no.eq.${paymentId}`);
    } catch {}

    try {
      await sb
        .from('payment_requests')
        .update({
          status: 'rejected',
          reject_reason: reason,
          reviewed_at: new Date().toISOString(),
        })
        .or(`id.eq.${paymentId},reference_code.eq.${paymentId}`);
    } catch {}

    try {
      if (typeof window !== 'undefined') {
        const stored = localStorage.getItem('cga_custom_payments');
        if (stored) {
          const list: FeePayment[] = JSON.parse(stored);
          const found = list.find((p) => p.id === paymentId || p.receiptNo === paymentId);
          if (found) {
            found.status = 'Rejected';
            found.rejectionReason = reason;
            found.reviewedAt = new Date().toISOString();
            localStorage.setItem('cga_custom_payments', JSON.stringify(list));
          }
        }

        const storedReqs = localStorage.getItem('cga_payment_requests');
        if (storedReqs) {
          const rList = JSON.parse(storedReqs);
          const foundR = rList.find((r: any) => r.id === paymentId || r.referenceCode === paymentId);
          if (foundR) {
            foundR.status = 'rejected';
            foundR.rejectReason = reason;
            localStorage.setItem('cga_payment_requests', JSON.stringify(rList));
          }
        }
      }
    } catch {}

    return { success: true };
  },

  async joinWaitingList(courseId: string): Promise<ServiceResult> {
    const { error } = await this.client().rpc('join_waiting_list', { p_course_id: courseId });
    return error ? { success: false, error: msg(error, 'Could not join waiting list.') } : { success: true };
  },

  async submitAttempt(
    testId: string,
    answers: Record<string, number>,
    timeTakenMinutes: number
  ): Promise<ServiceResult<{ attempt: TestAttempt }>> {
    const session = await this.getSession().catch(() => null);
    const stuId = session?.userId || 'me';
    const timeTakenSeconds = Math.max(1, Math.round(timeTakenMinutes * 60));

    // Authoritative server-side scoring via `submit_mock_attempt` RPC with automatic retry & API fallback
    let rpcData: Record<string, unknown> | null = null;
    let lastErrorMsg = '';

    for (let tryIdx = 0; tryIdx < 2; tryIdx++) {
      try {
        const sb = this.client();
        const { data, error } = await sb.rpc('submit_mock_attempt', {
          p_test_id: testId,
          p_answers: answers,
          p_time_taken_seconds: timeTakenSeconds,
        });
        if (!error && data) {
          rpcData = data as Record<string, unknown>;
          break;
        }
        if (error) {
          lastErrorMsg = error.message || '';
          if (/Maximum attempts reached/i.test(lastErrorMsg)) break;
        }
      } catch (e) {
        lastErrorMsg = e instanceof Error ? e.message : '';
      }
      await new Promise((r) => setTimeout(r, 300));
    }

    // Fallback to serverless API route (/api/mock-tests/submit) if client RPC failed during rush hour
    if (!rpcData && typeof window !== 'undefined') {
      try {
        const apiRes = await fetch('/api/mock-tests/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            testId,
            answers,
            timeTakenSeconds,
          }),
        });
        const apiJson = await apiRes.json().catch(() => ({}));
        if (apiRes.ok && apiJson && (apiJson.attemptId || apiJson.score !== undefined)) {
          rpcData = apiJson as Record<string, unknown>;
        } else if (apiJson?.error) {
          lastErrorMsg = String(apiJson.error);
        }
      } catch {}
    }

    if (!rpcData) {
      if (/Maximum attempts reached/i.test(lastErrorMsg) || /already been submitted/i.test(lastErrorMsg)) {
        return {
          success: false,
          error: lastErrorMsg.includes('Maximum attempts')
            ? lastErrorMsg
            : 'Attempt Limit Reached: Maximum allowed attempts completed for this mock test.',
        };
      }
      return {
        success: false,
        error: lastErrorMsg || 'Test submission failed due to network interruption. Your answers are auto-saved — please click Submit again.',
      };
    }

    let courseId = '';
    let testTitle = String(rpcData.testTitle ?? '');
    let totalMarks = Number(rpcData.totalMarks ?? 0);
    try {
      const { data: t } = await this.client()
        .from('mock_tests')
        .select('course_id, series_id, title, total_marks')
        .eq('id', testId)
        .maybeSingle();
      courseId = (t?.course_id as string) || (t?.series_id as string) || '';
      if (!testTitle && t?.title) testTitle = t.title;
      if (!totalMarks && t?.total_marks) totalMarks = Number(t.total_marks);
    } catch {}

    const secs = Number(rpcData.timeTakenSeconds ?? timeTakenSeconds);
    const attempt: TestAttempt = {
      id: String(rpcData.attemptId ?? `att-${Date.now()}`),
      testId,
      testTitle: testTitle || 'Mock Test',
      courseId,
      studentId: stuId,
      studentName: session?.name || 'Student',
      score: Number(rpcData.score ?? 0),
      totalMarks: totalMarks || Number(rpcData.totalMarks ?? 30),
      correctCount: Number(rpcData.correctCount ?? 0),
      wrongCount: Number(rpcData.wrongCount ?? 0),
      unattemptedCount: Number(rpcData.unattemptedCount ?? 0),
      accuracy: Number(rpcData.accuracy ?? 0),
      timeTakenMinutes: Math.max(1, Math.round(secs / 60)),
      timeTakenSeconds: secs > 0 ? secs : undefined,
      submittedAt: formatStamp(String(rpcData.submittedAt ?? new Date().toISOString())),
      answers,
    };

    invalidateDbCache();

    try {
      if (typeof window !== 'undefined') {
        const existing = localStorage.getItem('cga_test_attempts');
        const arr: TestAttempt[] = existing ? JSON.parse(existing) : [];
        const filtered = arr.filter((item) => item.id !== attempt.id);
        filtered.unshift(attempt);
        localStorage.setItem('cga_test_attempts', JSON.stringify(filtered));
      }
    } catch {}

    return { success: true, attempt };
  },

  // ============ ADMIN CRUD (RLS enforces admin-only) ============
  async upsertCourse(c: Course): Promise<ServiceResult> {
    invalidateDbCache();
    // 1. Try serverless admin route with service-role privileges
    try {
      if (typeof window !== 'undefined') {
        const resp = await fetch('/api/admin/courses', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(c),
        });
        if (resp.ok) {
          const json = await resp.json();
          if (json.success) return { success: true };
        }
      }
    } catch {}

    // 2. Direct client fallback
    const row = fromCourse(c);
    const { error } = await this.client().from('courses').upsert(row);
    return error ? { success: false, error: msg(error, 'Save failed.') } : { success: true };
  },

  async deleteCourse(id: string): Promise<ServiceResult> {
    invalidateDbCache();
    try {
      if (typeof window !== 'undefined') {
        const resp = await fetch(`/api/admin/courses?id=${encodeURIComponent(id)}`, {
          method: 'DELETE',
        });
        if (resp.ok) {
          const json = await resp.json();
          if (json.success) return { success: true };
        }
      }
    } catch {}

    const { error } = await this.client().from('courses').delete().eq('id', id);
    return error ? { success: false, error: msg(error, 'Delete failed.') } : { success: true };
  },

  async updateOnlineClassLink(id: string, onlineClassLink: string): Promise<ServiceResult> {
    invalidateDbCache();
    try {
      if (typeof window !== 'undefined') {
        const resp = await fetch('/api/admin/courses', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id, onlineClassLink }),
        });
        if (resp.ok) {
          const json = await resp.json();
          if (json.success) return { success: true };
        }
      }
    } catch {}

    const { error } = await this.client()
      .from('courses')
      .update({ online_class_link: onlineClassLink.trim() || null })
      .eq('id', id);
    return error ? { success: false, error: msg(error, 'Update class link failed.') } : { success: true };
  },
  async updateBatch(
    id: string,
    u: { status: string; batchSize: number; seatsAvailable: number; waitingListCount: number }
  ): Promise<ServiceResult> {
    const { error } = await this.client()
      .from('courses')
      .update({
        status: u.status,
        batch_size: u.batchSize,
        seats_available: u.seatsAvailable,
        waiting_list_count: u.waitingListCount,
      })
      .eq('id', id);
    return error ? { success: false, error: msg(error, 'Update failed.') } : { success: true };
  },

  async upsertFaculty(f: FacultyMember): Promise<ServiceResult> {
    invalidateDbCache();
    // Route through /api/admin/faculty so raster base64 photos are offloaded to Supabase `media` storage
    if (typeof window !== 'undefined') {
      try {
        const res = await fetch('/api/admin/faculty', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(f),
        });
        if (res.ok) return { success: true };
        const json = await res.json().catch(() => null);
        if (res.status === 400 || res.status === 403 || res.status === 429) {
          return { success: false, error: json?.error || 'Save failed.' };
        }
      } catch {}
    }

    const { error } = await this.client().from('faculty').upsert({
      id: f.id,
      name: f.name,
      designation: f.designation || null,
      subject: f.subject,
      qualification: f.qualification,
      experience: f.experience,
      photo: f.photo,
      bio: f.bio,
      specialization_tags: f.specializationTags || [],
      achievements: f.achievements || '',
      work_ability: f.workAbility || 'Online & Offline',
    });
    if (error) return { success: false, error: msg(error, 'Save failed.') };

    try {
      const { data: current } = await this.client().from('faculty').select('profile_id').eq('id', f.id).maybeSingle();
      if (current?.profile_id) {
        await this.client().from('profiles').update({
          name: f.name,
          qualification: f.qualification,
        }).eq('id', current.profile_id);
      }
    } catch {}

    return { success: true };
  },
  async deleteFaculty(id: string): Promise<ServiceResult> {
    try {
      const res = await fetch(`/api/admin/faculty?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (res.ok) return { success: true };
    } catch {}

    const { error } = await this.client().from('faculty').delete().eq('id', id);
    return error ? { success: false, error: msg(error, 'Delete failed.') } : { success: true };
  },

  async upsertMaterial(m: StudyMaterial): Promise<ServiceResult> {
    invalidateDbCache();
    if (typeof window !== 'undefined') {
      try {
        const dmat = localStorage.getItem('cga_deleted_materials');
        if (dmat) {
          const list: string[] = JSON.parse(dmat);
          const next = list.filter((x) => x !== m.id);
          localStorage.setItem('cga_deleted_materials', JSON.stringify(next));
        }
      } catch {}
    }

    try {
      let token: string | undefined;
      try {
        const s = (await this.client().auth.getSession()).data?.session;
        token = s?.access_token;
      } catch {}
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch('/api/admin/materials', {
        method: 'POST',
        headers,
        body: JSON.stringify(m),
      });
      if (res.ok) {
        invalidateDbCache();
        return { success: true };
      }
    } catch {}

    const isMockTestPdf = m.type === 'Mock Test PDF';
    const isCurrentAffairs = !isMockTestPdf && (m.type === 'Current Affairs' || Boolean(m.caCategory));
    const dbType = isMockTestPdf
      ? 'Mock Test PDF'
      : m.type === 'Book PDF'
        ? 'Book PDF'
        : 'Paid Notes';
    const { error } = await this.client().from('study_materials').upsert({
      id: m.id,
      title: m.title,
      course_id: m.courseId || 'crs-tet-1-online',
      series_id: isMockTestPdf ? (m.seriesId || null) : null,
      type: dbType,
      ca_category: isCurrentAffairs ? (m.caCategory || 'Domestic') : null,
      drive_link: m.driveLink || null,
      access_scope: isMockTestPdf ? 'enrolled' : (m.accessScope || 'enrolled'),
      subject: m.subject || null,
      price: isMockTestPdf ? 0 : (m.price !== undefined && m.price !== null ? Number(m.price) : 0),
      author: m.author,
      pages: m.pages,
      file_size: m.fileSize,
      uploaded_date: m.uploadedDate,
      description: m.description,
      preview_sections: m.previewSections,
    });
    return error ? { success: false, error: msg(error, 'Save failed.') } : { success: true };
  },
  async deleteMaterial(id: string): Promise<ServiceResult> {
    invalidateDbCache();
    // 1. Immediately track as deleted locally so it never resurrects
    if (typeof window !== 'undefined') {
      try {
        const dmat = localStorage.getItem('cga_deleted_materials');
        const list: string[] = dmat ? JSON.parse(dmat) : [];
        if (!list.includes(id)) {
          list.push(id);
          localStorage.setItem('cga_deleted_materials', JSON.stringify(list));
        }
      } catch {}
    }

    // 2. Cascade delete on the server via dedicated admin route
    try {
      let token: string | undefined;
      try {
        const s = (await this.client().auth.getSession()).data?.session;
        token = s?.access_token;
      } catch {}
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch(`/api/admin/materials?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers,
      });
      if (res.ok) {
        invalidateDbCache();
        forgetLocalDeletedMaterial(id);
        return { success: true };
      }
    } catch {}

    // 3. Fallback direct database delete
    const { error } = await this.client().from('study_materials').delete().eq('id', id);
    // Server is the source of truth: drop the local tombstone so the list can never
    // hide a row that still exists (failed delete) or grow forever (successful delete).
    forgetLocalDeletedMaterial(id);
    if (!error) invalidateDbCache();
    return error ? { success: false, error: msg(error, 'Delete failed.') } : { success: true };
  },

  async upsertTest(t: MockTest): Promise<ServiceResult> {
    invalidateDbCache();
    const validCourseId: string | null = t.courseId?.trim() || null;

    // Fast-path: persist immediately to local storage state
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('cga_custom_tests');
        const list: MockTest[] = stored ? JSON.parse(stored) : [];
        const idx = list.findIndex((item) => item.id === t.id);
        if (idx >= 0) {
          list[idx] = t;
        } else {
          list.push(t);
        }
        localStorage.setItem('cga_custom_tests', JSON.stringify(list));

        const delStored = localStorage.getItem('cga_deleted_tests');
        if (delStored) {
          const delList: string[] = JSON.parse(delStored);
          const nextDelList = delList.filter((id) => id !== t.id);
          localStorage.setItem('cga_deleted_tests', JSON.stringify(nextDelList));
        }
      } catch {}
    }

    let finalSeriesId: string = (t as any).seriesId ?? '';
    if (!finalSeriesId) {
      const normTitle = (t.title || '').toLowerCase();
      const normSubj = (t.subject || '').toLowerCase();
      const cId = (validCourseId || t.courseId || '').toLowerCase();

      if (normTitle.includes('bio') && (normTitle.includes('stgt') || normSubj.includes('botany') || normSubj.includes('zoology') || cId.includes('bio'))) {
        finalSeriesId = 'series-stgt-bio-sci';
      } else if (normTitle.includes('pure') && (normTitle.includes('stgt') || normSubj.includes('physics') || normSubj.includes('chemistry') || cId.includes('pure'))) {
        finalSeriesId = 'series-stgt-pure-sci';
      } else if (normTitle.includes('stgt') || cId.includes('stgt')) {
        finalSeriesId = 'series-stgt-soc';
      } else if (normTitle.includes('tcs') || normTitle.includes('tps') || cId.includes('tcs') || cId.includes('tps')) {
        finalSeriesId = 'series-tcs-tps';
      } else if (normTitle.includes('tpsc') || normTitle.includes('jrbt') || cId.includes('tpsc') || cId.includes('jrbt')) {
        finalSeriesId = 'series-tpsc-combined';
      } else if (normTitle.includes('banking') || normTitle.includes('ibps') || normTitle.includes('sbi') || cId.includes('banking')) {
        finalSeriesId = 'series-banking-ssc';
      } else if (normTitle.includes('tbse') || normTitle.includes('cbse') || normTitle.includes('school') || cId.includes('school')) {
        finalSeriesId = 'series-school-foundation';
      } else {
        const isP2 = normTitle.includes('paper-ii') || normTitle.includes('paper 2') || normTitle.includes('paper-2') || normTitle.includes('paper ii') || cId.includes('tet-2');
        const isSocial = normTitle.includes('social') || normTitle.includes('sst') || normTitle.includes('arts') || normTitle.includes('history') || normTitle.includes('geography') || normTitle.includes('civics') || normTitle.includes('political') || normSubj.includes('social') || normSubj.includes('history') || normSubj.includes('geography') || normSubj.includes('political') || cId.includes('sst') || cId.includes('arts');
        const isScience = normTitle.includes('science') || normTitle.includes('physics') || normTitle.includes('chemistry') || normTitle.includes('biology') || normSubj.includes('science') || cId.includes('sci');

        if (isP2 && isSocial) {
          finalSeriesId = 'series-ttet-paper2-soc';
        } else if (isP2 && isScience) {
          finalSeriesId = 'series-ttet-paper2-sci';
        } else if (isSocial) {
          finalSeriesId = 'series-ttet-paper2-soc';
        } else if (isScience) {
          finalSeriesId = 'series-ttet-paper2-sci';
        } else {
          finalSeriesId = 'series-ttet-paper1';
        }
      }
    }

    // 1. Authoritative server-side persistence via admin route
    try {
      let token: string | undefined;
      try {
        const s = (await this.client().auth.getSession()).data?.session;
        token = s?.access_token;
      } catch {}

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const res = await fetch('/api/admin/mock-tests', {
        method: 'POST',
        headers,
        body: JSON.stringify(t),
      });
      if (res.ok) {
        invalidateDbCache();
        if (typeof window !== 'undefined') {
          try {
            const stored = localStorage.getItem('cga_custom_tests');
            const list: MockTest[] = stored ? JSON.parse(stored) : [];
            const idx = list.findIndex((item) => item.id === t.id);
            if (idx >= 0) {
              list[idx] = t;
            } else {
              list.push(t);
            }
            localStorage.setItem('cga_custom_tests', JSON.stringify(list));

            const delStored = localStorage.getItem('cga_deleted_tests');
            if (delStored) {
              const delList: string[] = JSON.parse(delStored);
              const nextDelList = delList.filter((id) => id !== t.id);
              localStorage.setItem('cga_deleted_tests', JSON.stringify(nextDelList));
            }
          } catch {}
        }
        return { success: true };
      }
    } catch {}

    // Verify valid subject_id to avoid Postgres FK violation on direct fallback
    let validSubjId: string | null = (t as any).subjectId ?? null;
    if (validSubjId && !validSubjId.startsWith('subj-')) {
      validSubjId = null;
    }

    const fallbackPayload: Record<string, any> = {
      id: t.id,
      title: t.title,
      subject: t.subject ?? null,
      drive_link: t.driveLink ?? null,
      course_id: validCourseId,
      series_id: finalSeriesId,
      subject_id: validSubjId,
      test_type: (t as any).testType ?? 'sectional',
      test_no: (t as any).testNo ?? 1,
      batch_name: t.batchName || '',
      duration_minutes: t.durationMinutes || 60,
      total_marks: t.totalMarks || (t.questions?.length ? t.questions.length * (t.marksPerQuestion || 1) : 30),
      marks_per_question: t.marksPerQuestion || 1,
      negative_marking: t.negativeMarking || 0,
      scheduled_date: t.scheduledDate || '',
      status: t.status || 'Draft',
      attempts_allowed: Number(t.attemptsAllowed || (t as any).attempts_allowed || 1),
      window_start: (t as any).windowStart ?? null,
      window_end: (t as any).windowEnd ?? null,
    };
    if (Array.isArray(t.questions) && (t.questions.length > 0 || (t as any).syncQuestions)) {
      fallbackPayload.questions = t.questions;
      fallbackPayload.question_count = t.questions.length;
    }

    const { error } = await this.client().from('mock_tests').upsert(fallbackPayload);

    if (error) {
      return { success: false, error: msg(error, 'Could not save mock test to database.') };
    }

    try {
      if (typeof window !== 'undefined') {
        const stored = localStorage.getItem('cga_custom_tests');
        const list: MockTest[] = stored ? JSON.parse(stored) : [];
        const idx = list.findIndex((item) => item.id === t.id);
        if (idx >= 0) {
          list[idx] = t;
        } else {
          list.push(t);
        }
        localStorage.setItem('cga_custom_tests', JSON.stringify(list));

        // If it was previously marked deleted, un-delete it
        const delStored = localStorage.getItem('cga_deleted_tests');
        if (delStored) {
          const delList: string[] = JSON.parse(delStored);
          const nextDelList = delList.filter((id) => id !== t.id);
          localStorage.setItem('cga_deleted_tests', JSON.stringify(nextDelList));
        }
      }
    } catch {}

    return { success: true };
  },
  async deleteTest(id: string): Promise<ServiceResult> {
    invalidateDbCache();
    // 1. Instantly remove from local storage state so it disappears from UI immediately
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('cga_custom_tests');
        if (stored) {
          const list: MockTest[] = JSON.parse(stored);
          const filtered = list.filter((t) => t.id !== id);
          localStorage.setItem('cga_custom_tests', JSON.stringify(filtered));
        }
        const delStored = localStorage.getItem('cga_deleted_tests');
        const delList: string[] = delStored ? JSON.parse(delStored) : [];
        if (!delList.includes(id)) {
          delList.push(id);
          localStorage.setItem('cga_deleted_tests', JSON.stringify(delList));
        }
      } catch {}
    }

    // 2. Cascade delete on the server via dedicated admin route
    try {
      const res = await fetch(`/api/admin/mock-tests?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (res.ok) {
        return { success: true };
      }
    } catch {}

    // 3. Fallback direct database delete
    const { error } = await this.client().from('mock_tests').delete().eq('id', id);
    if (error && error.code !== 'PGRST116') {
      return { success: false, error: msg(error, 'Delete failed.') };
    }

    return { success: true };
  },

  async upsertAchievement(a: Achievement): Promise<ServiceResult> {
    invalidateDbCache();
    try {
      let token: string | undefined;
      try {
        const s = (await this.client().auth.getSession()).data?.session;
        token = s?.access_token;
      } catch {}
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch('/api/admin/achievements', {
        method: 'POST',
        headers,
        body: JSON.stringify(a),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        invalidateDbCache();
        return { success: true };
      }
      if (!res.ok && res.status === 400 && json.error) {
        return { success: false, error: json.error };
      }
    } catch {}

    const { error } = await this.client().from('achievements').upsert({
      id: a.id,
      name: a.name,
      exam: a.exam,
      rank: a.rank,
      year: a.year,
      photo: a.photo,
      quote: a.quote,
      category: a.category,
    });
    if (!error) invalidateDbCache();
    return error ? { success: false, error: msg(error, 'Save failed.') } : { success: true };
  },
  async deleteAchievement(id: string) {
    invalidateDbCache();
    try {
      let token: string | undefined;
      try {
        const s = (await this.client().auth.getSession()).data?.session;
        token = s?.access_token;
      } catch {}
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch(`/api/admin/achievements?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers,
      });
      if (res.ok) {
        invalidateDbCache();
        return { success: true };
      }
    } catch {}

    const { error } = await this.client().from('achievements').delete().eq('id', id);
    if (!error) invalidateDbCache();
    return error ? { success: false, error: msg(error, 'Delete failed.') } : { success: true };
  },

  async upsertAnnouncement(a: Announcement): Promise<ServiceResult> {
    const { error } = await this.client().from('announcements').upsert({
      id: a.id,
      title: a.title,
      content: a.content,
      target_batch: a.targetBatch,
      target_label: a.targetLabel,
      priority: a.priority,
      date: a.date,
      author: a.author,
    });
    return error ? { success: false, error: msg(error, 'Save failed.') } : { success: true };
  },
  async deleteAnnouncement(id: string) {
    const { error } = await this.client().from('announcements').delete().eq('id', id);
    return error ? { success: false, error: msg(error, 'Delete failed.') } : { success: true };
  },

  async upsertMockSubjectPost(post: MockSubjectPost): Promise<ServiceResult> {
    try {
      if (typeof window !== 'undefined') {
        const stored = localStorage.getItem('cga_mock_subject_posts');
        const list: MockSubjectPost[] = stored ? JSON.parse(stored) : [...(INITIAL_SEED_DATA.mockSubjectPosts || [])];
        const idx = list.findIndex((p) => p.id === post.id);
        if (idx >= 0) {
          list[idx] = post;
        } else {
          list.unshift(post);
        }
        localStorage.setItem('cga_mock_subject_posts', JSON.stringify(list));
      }
    } catch (err: any) {
      return { success: false, error: err?.message || 'Could not save mock subject question post' };
    }
    return { success: true };
  },

  async deleteMockSubjectPost(id: string): Promise<ServiceResult> {
    try {
      if (typeof window !== 'undefined') {
        const stored = localStorage.getItem('cga_mock_subject_posts');
        const list: MockSubjectPost[] = stored ? JSON.parse(stored) : [...(INITIAL_SEED_DATA.mockSubjectPosts || [])];
        const filtered = list.filter((p) => p.id !== id);
        localStorage.setItem('cga_mock_subject_posts', JSON.stringify(filtered));
      }
    } catch (err: any) {
      return { success: false, error: err?.message || 'Could not delete mock subject question post' };
    }
    return { success: true };
  },

  async createMockSeries(params: {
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
  }): Promise<ServiceResult<{ series?: MockSeries; subjects?: MockSubject[]; copiedTestsCount?: number }>> {
    invalidateDbCache();
    try {
      const res = await fetch('/api/admin/mock-tests/series', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      const data = await res.json();
      if (!res.ok || !data.series) {
        return { success: false, error: data?.error || 'Could not publish mock test series.' };
      }
      const r = data.series;
      const mappedSeries: MockSeries = {
        id: r.id,
        slug: r.slug,
        name: r.name,
        classRange: r.class_range,
        stream: r.stream ?? '',
        price: Number(r.price),
        batchLabel: r.batch_label,
        description: r.description ?? '',
        highlights: Array.isArray(r.highlights) ? r.highlights : [],
        status: r.status ?? 'Open',
        startsOn: r.starts_on ?? 'Enrollment Open Now',
      };
      const mappedSubjects: MockSubject[] = Array.isArray(data.subjects)
        ? data.subjects.map((sub: any) => ({
            id: sub.id,
            seriesId: sub.series_id,
            name: sub.name,
            sortOrder: Number(sub.sort_order ?? 1),
          }))
        : [];
      return {
        success: true,
        series: mappedSeries,
        subjects: mappedSubjects,
        copiedTestsCount: Number(data.copiedTestsCount || 0),
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Network error publishing mock test series.' };
    }
  },

  async updateMockSeries(
    series: MockSeries,
    subjectNames?: string[]
  ): Promise<ServiceResult<{ series?: MockSeries; subjects?: MockSubject[] }>> {
    invalidateDbCache();
    try {
      const res = await fetch('/api/admin/mock-tests/series', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: series.id,
          price: series.price,
          startsOn: series.startsOn,
          status: series.status,
          name: series.name,
          description: series.description,
          batchLabel: series.batchLabel,
          classRange: series.classRange,
          stream: series.stream,
          highlights: series.highlights,
          ...(Array.isArray(subjectNames) ? { subjectNames } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { success: false, error: data?.error || 'Failed to update mock test series.' };
      }
      const mappedSubjects: MockSubject[] | undefined = Array.isArray(data.subjects)
        ? data.subjects.map((sub: any) => ({
            id: sub.id,
            seriesId: sub.series_id,
            name: sub.name,
            sortOrder: Number(sub.sort_order ?? 1),
          }))
        : undefined;
      return { success: true, series, subjects: mappedSubjects };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to update mock test series.' };
    }
  },

  async deleteMockSeries(seriesId: string): Promise<ServiceResult<{ deletedTestsCount?: number }>> {
    invalidateDbCache();
    try {
      const res = await fetch(`/api/admin/mock-tests/series?id=${encodeURIComponent(seriesId)}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { success: false, error: data?.error || 'Could not delete mock test series.' };
      }

      if (typeof window !== 'undefined') {
        try {
          sessionStorage.removeItem('cga_db_cache');
          const storedSe = localStorage.getItem('cga_series_enrollments');
          if (storedSe) {
            const list = JSON.parse(storedSe);
            if (Array.isArray(list)) {
              localStorage.setItem(
                'cga_series_enrollments',
                JSON.stringify(list.filter((e: any) => e.seriesId !== seriesId))
              );
            }
          }
          const storedTests = localStorage.getItem('cga_custom_tests');
          if (storedTests) {
            const list = JSON.parse(storedTests);
            if (Array.isArray(list)) {
              localStorage.setItem(
                'cga_custom_tests',
                JSON.stringify(list.filter((t: any) => t.seriesId !== seriesId))
              );
            }
          }
          const storedPosts = localStorage.getItem('cga_mock_subject_posts');
          if (storedPosts) {
            const list = JSON.parse(storedPosts);
            if (Array.isArray(list)) {
              localStorage.setItem(
                'cga_mock_subject_posts',
                JSON.stringify(list.filter((p: any) => p.seriesId !== seriesId))
              );
            }
          }
        } catch {}
      }

      return { success: true, deletedTestsCount: Number(data?.deletedTestsCount || 0) };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Network error deleting mock test series.' };
    }
  },

  async saveSiteContent(content: SiteContent): Promise<ServiceResult<{ content?: SiteContent }>> {
    try {
      // 1. Immediately invalidate in-memory, session, and local cache
      invalidateDbCache();
      if (typeof window !== 'undefined') {
        try {
          localStorage.removeItem('cga_campus_images');
          localStorage.setItem(
            'cga_site_content',
            JSON.stringify({ ...content, campusImages: undefined })
          );
        } catch {}
      }

      // 2. Obtain current session access token
      const s = (await this.client().auth.getSession()).data?.session;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (s?.access_token) {
        headers['Authorization'] = `Bearer ${s.access_token}`;
      }

      // 3. Call dedicated Admin API route (service-role upsert)
      try {
        const res = await fetch('/api/admin/site-content', {
          method: 'POST',
          headers,
          credentials: 'include',
          body: JSON.stringify({ content }),
        });
        const json = await res.json().catch(() => ({}));
        if (res.ok && json.success) {
          return { success: true, content: json.content };
        }
        if (!res.ok && res.status === 403) {
          console.warn('[cgaService] Admin API returned 403, falling back to direct upsert.');
        } else if (!res.ok) {
          console.warn('[cgaService] Admin API error:', json.error);
        }
      } catch (fetchErr) {
        console.warn('[cgaService] Admin API route unreachable, trying direct upsert:', fetchErr);
      }

      // 4. Direct Supabase client upsert fallback
      const { error } = await this.client()
        .from('site_content')
        .upsert({ id: 1, content, updated_at: new Date().toISOString() }, { onConflict: 'id' });

      if (error) {
        console.error('[cgaService.saveSiteContent] Supabase upsert error:', error);
        return { success: false, error: msg(error, 'Could not save site content to database.') };
      }

      return { success: true, content };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to save site content' };
    }
  },

  // ---- student management (admin) ----
  async updateStudentAsAdmin(s: StudentProfile): Promise<ServiceResult> {
    const { error } = await this.client()
      .from('profiles')
      .update({
        name: s.name,
        phone: s.phone,
        photo: s.photo,
        guardian_name: s.guardianName,
        address: s.address,
        permanent_address: s.permanentAddress || s.address,
        qualification: s.qualification,
        target_exam: s.targetExam,
        status: s.status,
      })
      .eq('id', s.id);
    return error ? { success: false, error: msg(error, 'Save failed.') } : { success: true };
  },
  async setStudentStatus(id: string, status: 'Active' | 'Inactive'): Promise<ServiceResult> {
    const { error } = await this.client().from('profiles').update({ status }).eq('id', id);
    return error ? { success: false, error: msg(error, 'Update failed.') } : { success: true };
  },
  /** Creates a real auth account (server route, service role). Returns a temporary password. */
  async createStudentAsAdmin(s: StudentProfile): Promise<ServiceResult<{ tempPassword: string }>> {
    const res = await fetch('/api/admin/students', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: s.name,
        email: s.email,
        phone: s.phone,
        guardianName: s.guardianName,
        address: s.address,
        permanentAddress: s.permanentAddress || s.address,
        qualification: s.qualification,
        targetExam: s.targetExam,
      }),
    });
    const json = await res.json().catch(() => ({}));
    return res.ok
      ? { success: true, tempPassword: json.tempPassword }
      : { success: false, error: json.error || 'Could not create student.' };
  },
  async deleteStudentAsAdmin(id: string): Promise<ServiceResult> {
    const res = await fetch(`/api/admin/students?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    const json = await res.json().catch(() => ({}));
    return res.ok ? { success: true } : { success: false, error: json.error || 'Could not delete student.' };
  },

  async adminSetStudentPassword(studentId: string, password: string): Promise<ServiceResult> {
    try {
      const res = await fetch('/api/admin/students/set-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentId, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { success: false, error: data.error || 'Failed to update student password.' };
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Network error updating password.' };
    }
  },
  async deleteEnquiry(id: string) {
    const { error } = await this.client().from('enquiries').delete().eq('id', id);
    return error ? { success: false, error: msg(error, 'Delete failed.') } : { success: true };
  },

  // ============ T-TET MOCK TEST SERIES ============
  async enrolInSeries(params: {
    seriesId: string;
    paymentMode?: FeePayment['paymentMode'];
    paymentRef?: string;
    studentId?: string;
  }): Promise<ServiceResult<EnrolSeriesData>> {
    const sb = this.client();
    const { data, error } = await sb.rpc('enrol_in_series', {
      p_series_id: params.seriesId,
      p_payment_mode: params.paymentMode ?? 'UPI',
      p_payment_ref: params.paymentRef ?? null,
      p_student_id: params.studentId ?? null,
    });
    if (error) return { success: false, error: msg(error, 'Enrolment failed.') };
    const resData = data as EnrolSeriesData;
    return {
      success: true,
      receiptNo: resData.receiptNo,
      amount: resData.amount,
      enrollmentId: resData.enrollmentId,
    };
  },

  async getSeriesTestQuestions(testId: string): Promise<ServiceResult<QuestionsData>> {
    const sb = this.client();
    const { data, error } = await sb.rpc('get_test_questions', { p_test_id: testId });
    if (error) return { success: false, error: msg(error, 'Failed to fetch test questions.') };
    return { success: true, ...(data as QuestionsData) };
  },

  async saveAttemptProgress(testId: string, answers: Record<string, number>): Promise<void> {
    if (typeof window !== 'undefined') {
      try {
        const res = await fetch('/api/mock-tests/save-progress', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ testId, answers }),
        });
        if (res.ok) return;
      } catch {}
    }
    try {
      const sb = this.client();
      await sb.rpc('save_attempt_progress', {
        p_test_id: testId,
        p_answers: answers,
      });
    } catch {}
  },

  async submitMockAttempt(params: {
    testId: string;
    answers: Record<string, number>;
    timeTakenSeconds?: number;
  }): Promise<ServiceResult<SeriesAttempt & { totalMarks?: number }>> {
    const sb = this.client();
    const { data, error } = await sb.rpc('submit_mock_attempt', {
      p_test_id: params.testId,
      p_answers: params.answers,
      p_time_taken_seconds: params.timeTakenSeconds ?? 0,
    });
    if (error) return { success: false, error: msg(error, 'Test submission failed.') };
    return { success: true, ...data };
  },

  async getTestSolutions(testId: string): Promise<ServiceResult<SeriesQuestion[]>> {
    const sb = this.client();
    const { data, error } = await sb.rpc('get_test_solutions', { p_test_id: testId });
    if (error) return { success: false, error: msg(error, 'Failed to fetch solutions.') };
    return { success: true, data };
  },

  async saveSeriesTest(test: SeriesMockTest, isNew?: boolean): Promise<ServiceResult> {
    void isNew;
    invalidateDbCache();
    const sb = this.client();
    const payload = {
      id: test.id,
      series_id: test.seriesId,
      subject_id: test.subjectId || null,
      test_type: test.testType,
      title: test.title,
      test_no: test.testNo,
      question_count: test.questionCount,
      total_marks: test.totalMarks,
      marks_per_question: test.marksPerQuestion,
      negative_marking: test.negativeMarking,
      duration_minutes: test.durationMinutes,
      status: test.status,
      window_start: test.windowStart || null,
      window_end: test.windowEnd || null,
      window_hours: test.windowHours || null,
      show_solutions: test.showSolutions,
      shuffle: test.shuffle,
      content_status: test.contentStatus || 'draft',
      purge_after: test.purgeAfter || null,
      retention_days: test.retentionDays || 7,
      archive_downloaded_at: test.archiveDownloadedAt || null,
      purge_requires_archive: test.purgeRequiresArchive ?? true,
    };
    const { error } = await sb.from('mock_tests').upsert(payload);
    return error ? { success: false, error: msg(error, 'Failed to save test.') } : { success: true };
  },

  async deleteSeriesTest(testId: string): Promise<ServiceResult> {
    invalidateDbCache();
    const sb = this.client();
    const { error } = await sb.from('mock_tests').delete().eq('id', testId);
    return error ? { success: false, error: msg(error, 'Failed to delete test.') } : { success: true };
  },

  async launchSeriesTest(params: {
    testId: string;
    windowHours: number;
    windowStart?: string;
  }): Promise<ServiceResult> {
    const sb = this.client();
    const startIso = params.windowStart || new Date().toISOString();
    const endDate = new Date(new Date(startIso).getTime() + params.windowHours * 3600 * 1000);
    const endIso = endDate.toISOString();

    const { error } = await sb
      .from('mock_tests')
      .update({
        status: 'launched',
        window_start: startIso,
        window_end: endIso,
        window_hours: params.windowHours,
      })
      .eq('id', params.testId);

    if (!error) {
      const user = (await sb.auth.getUser()).data.user;
      await sb.from('mock_launch_log').insert({
        test_id: params.testId,
        admin_id: user?.id || null,
        action: 'LAUNCH',
        window_start: startIso,
        window_end: endIso,
      });
    }

    return error ? { success: false, error: msg(error, 'Launch failed.') } : { success: true };
  },

  async closeSeriesTest(testId: string): Promise<ServiceResult> {
    const sb = this.client();
    const { error } = await sb
      .from('mock_tests')
      .update({
        status: 'closed',
        window_end: new Date().toISOString(),
      })
      .eq('id', testId);

    if (!error) {
      const user = (await sb.auth.getUser()).data.user;
      await sb.from('mock_launch_log').insert({
        test_id: testId,
        admin_id: user?.id || null,
        action: 'CLOSE',
        window_end: new Date().toISOString(),
      });
    }

    return error ? { success: false, error: msg(error, 'Failed to close test.') } : { success: true };
  },

  async logSecurityEvent(
    eventType: string,
    details: Record<string, unknown> = {}
  ): Promise<{ success: boolean }> {
    try {
      const sb = this.client();
      const user = (await sb.auth.getUser()).data?.user;
      await sb.rpc('log_security_event', {
        p_event_type: eventType,
        p_details: details,
        p_actor_email: user?.email || null,
      });
      return { success: true };
    } catch {
      return { success: false };
    }
  },

  async requestAccountDeletion(
    reason?: string,
    guardianConsent = false
  ): Promise<ServiceResult<{ requestId: string }>> {
    try {
      const sb = this.client();
      const { data, error } = await sb.rpc('request_account_deletion', {
        p_reason: reason || null,
        p_guardian_consent: guardianConsent,
      });

      if (error) {
        return { success: false, error: msg(error, 'Could not submit account deletion request.') };
      }

      return { success: true, requestId: data as string };
    } catch (err: any) {
      return { success: false, error: err.message || 'Error processing deletion request.' };
    }
  },
};

