'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ClipboardCheck,
  CheckCircle2,
  Clock,
  Award,
  Users,
  ShieldCheck,
  HelpCircle,
  ArrowRight,
  BookOpen,
  Sparkles,
  Zap,
  Target,
  Flame,
} from 'lucide-react';
import { PublicHeader } from '@/components/layout/PublicHeader';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { CourseCardSkeleton } from '@/components/ui/PageSkeleton';
import { useCga } from '@/context/CgaContext';
import { PayManualModal, type PayManualTarget } from '@/components/payment/PayManualModal';
import { PAYMENT_SETTINGS } from '@/config/paymentSettings';
import { sortMockSeriesNewestFirst } from '@/lib/mockTestSort';

export default function MockTestsLandingPage() {
  const router = useRouter();
  const { session, currentStudent, db, isDbLoading, showToast } = useCga();
  const [payTarget, setPayTarget] = useState<PayManualTarget | null>(null);

  const primarySeries =
    (db.mockSeries || []).find((s) => s.id === 'series-ttet-paper1') || db.mockSeries?.[0];
  const targetSeriesId = primarySeries?.id || 'series-ttet-paper1';

  // Check if student already enrolled in series
  const isEnrolled = Boolean(
    currentStudent &&
      ((db.seriesEnrollments || []).some(
        (se) => (se.studentId === currentStudent.id || se.studentId === 'me') && (se.seriesId === targetSeriesId || se.seriesId === 'ttet-2026')
      ) ||
        (typeof window !== 'undefined' &&
          (() => {
            try {
              const stored = localStorage.getItem('cga_series_enrollments');
              if (stored) {
                const list = JSON.parse(stored);
                return list.some(
                  (se: any) =>
                    (se.studentId === currentStudent.id || se.studentId === 'me') &&
                    (se.seriesId === targetSeriesId || se.seriesId === 'ttet-2026')
                );
              }
            } catch {}
            return false;
          })()) ||
        currentStudent.enrollments?.some((e) => e.courseId === targetSeriesId) ||
        (currentStudent as any).seriesEnrolled)
  );

  // Check if payment verification is pending
  const isPending = Boolean(
    currentStudent &&
      ((db.feePayments || []).some(
        (p) =>
          (p.studentId === currentStudent.id || p.studentId === 'me') &&
          (p.courseId === targetSeriesId || p.courseId === 'ttet-2026') &&
          p.status === 'Pending'
      ) ||
        (typeof window !== 'undefined' &&
          (() => {
            try {
              const stored = localStorage.getItem('cga_custom_payments');
              if (stored) {
                const list = JSON.parse(stored);
                return list.some(
                  (p: any) =>
                    (p.studentId === currentStudent.id || p.studentId === 'me') &&
                    (p.courseId === targetSeriesId || p.courseId === 'ttet-2026') &&
                    p.status === 'Pending'
                );
              }
            } catch {}
            return false;
          })()))
  );

  const FLAGSHIP_IDS = ['series-ttet-paper1', 'series-ttet-paper2-sci', 'series-ttet-paper2-soc'];
  const LEGACY_NON_FLAGSHIP_IDS = new Set([
    'series-stgt-soc',
    'series-stgt-pure-sci',
    'series-stgt-bio-sci',
    'series-tpsc-combined',
    'series-tcs-tps',
    'series-banking-ssc',
    'series-school-foundation',
    'series-current-affairs',
  ]);
  const allOpenSeries = (db.mockSeries || []).filter((s) => s.status !== 'Archived');
  const publicShowcaseSeries = sortMockSeriesNewestFirst(
    allOpenSeries.filter(
      (s) =>
        FLAGSHIP_IDS.includes(s.id) ||
        (s.status === 'Open' && !LEGACY_NON_FLAGSHIP_IDS.has(s.id))
    )
  );

  const isEnrolledInPublicSeries = (seriesId: string) =>
    Boolean(
      currentStudent &&
        ((db.seriesEnrollments || []).some(
          (se) => (se.studentId === currentStudent.id || se.studentId === 'me') && se.seriesId === seriesId
        ) ||
          (db.feePayments || []).some(
            (p) =>
              (p.studentId === currentStudent.id || p.studentId === 'me') &&
              (p.itemId === seriesId || p.courseId === seriesId) &&
              p.status === 'Verified'
          ) ||
          currentStudent.enrollments?.some((e) => e.courseId === seriesId))
    );

  const isPendingInPublicSeries = (seriesId: string) =>
    Boolean(
      currentStudent &&
        (db.feePayments || []).some(
          (p) =>
            (p.studentId === currentStudent.id || p.studentId === 'me') &&
            (p.itemId === seriesId || p.courseId === seriesId) &&
            p.status === 'Pending'
        )
    );

  const handleEnrolSeries = (series: { id: string; name: string; price: number; batchLabel?: string }) => {
    if (!session || !currentStudent) {
      router.push('/login?redirect=/mock-tests');
      return;
    }
    setPayTarget({
      itemType: 'mock_series',
      itemId: series.id,
      title: series.name,
      category: series.batchLabel || 'Online Mock Test Series',
      fullAmount: series.price,
      paymentType: 'full',
    });
  };

  const displayPrice = primarySeries?.price || 499;
  const seriesTitle = primarySeries?.name || 'T-TET 2026 Mock Test Series (15 Full-Length Mocks)';

  const handleEnrolClick = () => {
    handleEnrolSeries({
      id: primarySeries?.id || 'series-ttet-paper1',
      name: seriesTitle,
      price: displayPrice,
      batchLabel: primarySeries?.batchLabel,
    });
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <PublicHeader />

      <main className="flex-1">
        {/* Hero Section */}
        <section className="cga-gradient-hero text-white py-16 sm:py-24 relative overflow-hidden">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(234,88,12,0.18),transparent_50%)]" />
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10 text-center space-y-6">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/10 backdrop-blur-md border border-white/20 text-amber-300 text-xs font-extrabold uppercase tracking-widest">
              <Sparkles className="w-4 h-4 text-amber-400" /> TRBT Tripura TET 2026 Special
            </div>

            <h1 className="text-3xl sm:text-5xl lg:text-6xl font-black tracking-tight max-w-4xl mx-auto leading-tight">
              Master the T-TET Exam with 15 All-Tripura Standard Mock Tests
            </h1>

            <p className="text-base sm:text-lg text-slate-200 max-w-2xl mx-auto leading-relaxed">
              Curated by TRBT-qualified top rankers and expert science & arts faculty of Career Guidance Academy (C.G.A), Udaipur. Full syllabus simulation, detailed answer keys, and instant ranking.
            </p>

            <div className="pt-4 flex flex-col sm:flex-row items-center justify-center gap-4">
              {isEnrolled ? (
                <Link
                  href="/student/tests"
                  className="w-full sm:w-auto px-8 py-4 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white font-extrabold text-base shadow-xl inline-flex items-center justify-center gap-2 transition-all"
                >
                  <CheckCircle2 className="w-5 h-5" /> Enrolled &amp; Active - Launch Tests
                </Link>
              ) : isPending ? (
                <Link
                  href="/student/my-learning"
                  className="w-full sm:w-auto px-8 py-4 rounded-2xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-base shadow-xl inline-flex items-center justify-center gap-2 transition-all"
                >
                  <Clock className="w-5 h-5" /> Payment Under Admin Review - View Status
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={handleEnrolClick}
                  className="w-full sm:w-auto px-8 py-4 rounded-2xl bg-[#ea580c] hover:bg-[#c2410c] text-white font-black text-base shadow-xl hover:shadow-2xl hover:scale-105 active:scale-95 inline-flex items-center justify-center gap-3 transition-all cursor-pointer"
                >
                  <Zap className="w-5 h-5" /> Enrol Now for ₹{displayPrice} Only
                </button>
              )}

              <Link
                href="/how-to-pay"
                className="w-full sm:w-auto px-6 py-4 rounded-2xl bg-white/10 hover:bg-white/20 text-white font-bold text-sm backdrop-blur-sm border border-white/20 inline-flex items-center justify-center gap-2 transition-all"
              >
                <HelpCircle className="w-4 h-4" /> How to Pay via UPI ID / WhatsApp
              </Link>
            </div>

            <div className="pt-6 flex flex-wrap justify-center gap-8 text-xs font-semibold text-slate-300">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" /> 15 Full Syllabus Tests
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" /> English & Bengali Solutions
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" /> Instant Score & State Percentile
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" /> Official C.G.A Fee Receipt
              </span>
            </div>
          </div>
        </section>

        {/* Active & Newly Launched Mock Test Series Packages */}
        {(isDbLoading || publicShowcaseSeries.length > 0) && (
          <section className="py-12 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
            <div className="text-center space-y-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-red-100 text-[#dc2626] text-[11px] font-black uppercase tracking-wider">
                <Flame className="w-3.5 h-3.5" /> Enrollment Open • Live Test Series
              </span>
              <h2 className="text-2xl sm:text-3xl font-black text-[#0a0e2a]">
                Choose Your Mock Test Series Package
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 max-w-2xl mx-auto">
                Pay securely via Official Academy UPI ID or request the Payment QR on WhatsApp. After verification, your series unlocks automatically in My Learning.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {isDbLoading && publicShowcaseSeries.length === 0
                ? [0, 1, 2].map((i) => <CourseCardSkeleton key={i} />)
                : publicShowcaseSeries.map((ser) => {
                const isNewLaunch = !FLAGSHIP_IDS.includes(ser.id);
                const serEnrolled = isEnrolledInPublicSeries(ser.id);
                const serPending = !serEnrolled && isPendingInPublicSeries(ser.id);
                const serClosed = ser.status === 'Closed';
                const highlights =
                  Array.isArray(ser.highlights) && ser.highlights.length > 0
                    ? ser.highlights.slice(0, 5)
                    : [
                        'Sectional & Full-Length Mock Tests',
                        'Bilingual Questions (English & Bengali)',
                        'Instant Scorecard & State Ranking',
                      ];

                return (
                  <div
                    key={ser.id}
                    className="bg-white rounded-3xl border border-slate-200 p-6 shadow-md flex flex-col justify-between space-y-5"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                            isNewLaunch
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {isNewLaunch ? `New Launch • ${ser.batchLabel || 'Live'}` : 'Festival Offer'}
                        </span>
                        <span className="text-[11px] font-bold text-slate-400">
                          {ser.classRange}
                        </span>
                      </div>
                      <h3 className="text-lg font-extrabold text-[#0a0e2a] leading-snug">
                        {ser.name}
                      </h3>
                      <p className="text-xs text-slate-600 line-clamp-2">{ser.description}</p>
                      <div className="flex items-baseline gap-2 pt-1">
                        <span className="text-3xl font-black text-[#0056b3]">₹{ser.price}/-</span>
                        <span className="text-xs font-bold text-slate-400 uppercase">Only</span>
                      </div>
                      <ul className="space-y-1.5 text-xs text-slate-700 pt-3 border-t border-slate-100">
                        {highlights.map((h, i) => (
                          <li key={i} className="flex items-center gap-2">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span>{h}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="pt-3 border-t border-slate-100">
                      {serEnrolled ? (
                        <Link
                          href={`/student/tests?seriesId=${ser.id}`}
                          className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-sm transition-all"
                        >
                          <CheckCircle2 className="w-4 h-4" /> Enrolled &amp; Active — Open Tests
                        </Link>
                      ) : serPending ? (
                        <Link
                          href="/student/my-learning"
                          className="w-full py-3 rounded-xl bg-amber-100 text-amber-900 border border-amber-300 text-xs font-extrabold flex items-center justify-center gap-1.5"
                        >
                          <Clock className="w-4 h-4" /> Verification Pending — View Status
                        </Link>
                      ) : serClosed ? (
                        <div className="w-full py-3 rounded-xl bg-slate-100 text-slate-500 text-xs font-extrabold text-center">
                          Enrollment Closed
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleEnrolSeries(ser)}
                          className="w-full py-3 rounded-xl bg-[#0056b3] hover:bg-[#1e3a8a] text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-md cursor-pointer transition-all"
                        >
                          <Zap className="w-4 h-4" /> Enrol Now @ ₹{ser.price}/-
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Pricing & Value Proposition */}
        <section className="py-16 max-w-5xl mx-auto px-4 sm:px-6">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-xl overflow-hidden grid grid-cols-1 md:grid-cols-3">
            {/* Left 2 Cols: Details */}
            <div className="p-8 md:p-10 md:col-span-2 space-y-6">
              <div>
                <span className="text-xs font-extrabold text-[#0056b3] uppercase tracking-wider block">
                  Complete Examination Package
                </span>
                <h2 className="text-2xl font-black text-[#0a0e2a] mt-1">
                  Tripura TET Paper-I & Paper-II Mock Series
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 mt-2 leading-relaxed">
                  Strictly aligned with TRBT latest exam pattern and syllabus guidelines. Each mock is timed for 150 minutes with 150 marks coverage across Child Development & Pedagogy, Language I, Language II, Mathematics & Science, and Social Studies.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 flex items-start gap-3">
                  <div className="p-2 rounded-xl bg-blue-100 text-[#0056b3] shrink-0">
                    <Target className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-900">Exam-Room Simulation</h4>
                    <p className="text-[11px] text-slate-500 mt-0.5">Section navigation, timer countdown, review flags</p>
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 flex items-start gap-3">
                  <div className="p-2 rounded-xl bg-amber-100 text-amber-700 shrink-0">
                    <Award className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-900">Detailed Explanations</h4>
                    <p className="text-[11px] text-slate-500 mt-0.5">Step-by-step solutions for pedagogy and math</p>
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 flex items-start gap-3">
                  <div className="p-2 rounded-xl bg-emerald-100 text-emerald-700 shrink-0">
                    <Users className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-900">Comparative Ranking</h4>
                    <p className="text-[11px] text-slate-500 mt-0.5">Benchmarking with top academy candidates</p>
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 flex items-start gap-3">
                  <div className="p-2 rounded-xl bg-indigo-100 text-indigo-700 shrink-0">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-900">Lifetime Attempt Review</h4>
                    <p className="text-[11px] text-slate-500 mt-0.5">Re-read question papers & mistake analysis</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Col: Price Box */}
            <div className="p-8 md:p-10 bg-slate-50 border-t md:border-t-0 md:border-l border-slate-200 flex flex-col justify-between space-y-6">
              <div className="space-y-4">
                <span className="inline-block px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                  Single Transparent Fee
                </span>
                <div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-4xl font-black text-[#0a0e2a]">₹{displayPrice}</span>
                    <span className="text-sm font-semibold text-slate-400 line-through">₹{Math.max(1499, displayPrice * 2)}</span>
                    <span className="text-xs font-bold text-emerald-600">Save 50%+</span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">One-time payment for all 15 tests. No renewal fees.</p>
                </div>

                <ul className="text-xs text-slate-700 space-y-2.5 pt-2">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Instant activation upon verification</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Pay via Official UPI ID or WhatsApp QR Request</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Official academy receipt generated</span>
                  </li>
                </ul>
              </div>

              <div>
                {isEnrolled ? (
                  <Link
                    href="/student/tests"
                    className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs inline-flex items-center justify-center gap-2 shadow-md transition-all"
                  >
                    Go to Mock Tests Dashboard <ArrowRight className="w-4 h-4" />
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={handleEnrolClick}
                    className="w-full py-3.5 rounded-2xl bg-[#0056b3] hover:bg-[#1e3a8a] text-white font-extrabold text-xs inline-flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer"
                  >
                    Enrol for ₹{displayPrice} <ArrowRight className="w-4 h-4" />
                  </button>
                )}
                <p className="text-[10px] text-slate-400 text-center mt-2">
                  Non-refundable once activated. See{' '}
                  <Link href="/refund-policy" className="underline hover:text-slate-600">
                    refund policy
                  </Link>
                  .
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* PayManualModal for Mock Series */}
      {payTarget && (
        <PayManualModal
          target={payTarget}
          onClose={() => setPayTarget(null)}
          onSuccess={(refCode) => {
            showToast(
              'T-TET Series Payment Submitted',
              `Reference ${refCode} submitted. The test series will unlock automatically upon admin verification.`,
              'success'
            );
            setPayTarget(null);
          }}
        />
      )}

      <PublicFooter />
    </div>
  );
}
