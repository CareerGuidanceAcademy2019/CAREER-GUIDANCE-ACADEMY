'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import {
  ClipboardCheck,
  Clock,
  CheckCircle2,
  XCircle,
  Play,
  Flag,
  RotateCcw,
  Sparkles,
  Languages,
  ArrowRight,
  HelpCircle,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
} from 'lucide-react';
import { useCga } from '@/context/CgaContext';
import { MockQuestionOption, getOptionText, getOptionImage } from '@/data/initialSeedData';
import { MathText } from '@/components/ui/MathText';
import { MockQuestionImage } from '@/components/mock-tests/MockQuestionImage';
import { sortMockTestsNewestFirst } from '@/lib/mockTestSort';
import { isFreeMockTest } from '@/lib/freeMockTest';

interface FreeExamQuestion {
  id: string;
  position: number;
  question: string;
  questionText: string;
  questionBn?: string;
  questionTextBn?: string;
  options: MockQuestionOption[];
  optionsBn?: MockQuestionOption[];
  groupId?: string | null;
  passageText?: string | null;
  passageTitle?: string | null;
  passageImagePath?: string | null;
  imagePath?: string | null;
  imageAlt?: string | null;
  imageWidth?: number | null;
  imageHeight?: number | null;
}

interface ActiveFreeExam {
  id: string;
  title: string;
  subject: string;
  durationMinutes: number;
  totalMarks: number;
  marksPerQuestion: number;
  negativeMarking: number;
  questions: FreeExamQuestion[];
}

interface FreeExamResult {
  testId: string;
  testTitle: string;
  totalQuestions: number;
  attemptedCount: number;
  correctCount: number;
  incorrectCount: number;
  unattemptedCount: number;
}

export default function StudentFreeMockTestsPage() {
  const { db, currentStudent, showToast } = useCga();

  const [activeExam, setActiveExam] = useState<ActiveFreeExam | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [currentQIndex, setCurrentQIndex] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>({});
  const [markedForReview, setMarkedForReview] = useState<Record<string, boolean>>({});
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [langMode, setLangMode] = useState<'bilingual' | 'english_only' | 'bengali_only'>('bilingual');
  const [result, setResult] = useState<FreeExamResult | null>(null);

  // All published Free Mock Tests — open to every logged-in student with zero enrollment restriction
  const freeTests = useMemo(() => {
    const published = (db.mockTests || []).filter((t) => {
      const statusLower = String(t.status || '').toLowerCase();
      const isLive = ['published', 'launched', 'ready'].includes(statusLower);
      return isLive && isFreeMockTest(t);
    });
    return sortMockTestsNewestFirst(published);
  }, [db.mockTests]);

  const handleSubmitExam = useCallback(async () => {
    if (!activeExam || isSubmitting) return;
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/mock-tests/free-evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          testId: activeExam.id,
          answers: selectedAnswers,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        showToast('Evaluation Failed', data?.error || 'Could not evaluate your answers. Please try again.', 'error');
        return;
      }

      setResult({
        testId: data.testId,
        testTitle: data.testTitle || activeExam.title,
        totalQuestions: Number(data.totalQuestions || activeExam.questions.length),
        attemptedCount: Number(data.attemptedCount || 0),
        correctCount: Number(data.correctCount || 0),
        incorrectCount: Number(data.incorrectCount || 0),
        unattemptedCount: Number(data.unattemptedCount || 0),
      });
      setActiveExam(null);
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch {
      showToast('Network Error', 'Could not reach the server. Please click Submit again.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  }, [activeExam, isSubmitting, selectedAnswers, showToast]);

  // Live countdown timer — exact same behavior as paid mock tests
  useEffect(() => {
    if (!activeExam) return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          setTimeout(() => {
            void handleSubmitExam();
          }, 0);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [activeExam, handleSubmitExam]);

  const startFreeTest = async (testId: string) => {
    if (isStarting) return;
    setIsStarting(true);
    setResult(null);
    try {
      const res = await fetch('/api/mock-tests/free-start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ testId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        showToast('Cannot Start Test', data?.error || 'Unable to load free mock test right now.', 'error');
        return;
      }

      const questions: FreeExamQuestion[] = Array.isArray(data.questions) ? data.questions : [];
      if (questions.length === 0) {
        showToast('No Questions Yet', 'Questions for this free mock test are still being finalized.', 'info');
        return;
      }

      const durationMins = Number(data.test?.durationMinutes || 30);
      setActiveExam({
        id: data.test.id,
        title: data.test.title,
        subject: data.test.subject || 'General',
        durationMinutes: durationMins,
        totalMarks: Number(data.test.totalMarks || questions.length),
        marksPerQuestion: Number(data.test.marksPerQuestion || 1),
        negativeMarking: Number(data.test.negativeMarking || 0),
        questions,
      });
      setSelectedAnswers({});
      setMarkedForReview({});
      setCurrentQIndex(0);
      setSecondsLeft(Math.max(60, durationMins * 60));
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'instant' });
      }
    } catch {
      showToast('Network Error', 'Failed to load free mock test. Please try again.', 'error');
    } finally {
      setIsStarting(false);
    }
  };

  const formatClock = (totalSecs: number) => {
    const hrs = Math.floor(totalSecs / 3600);
    const mins = Math.floor((totalSecs % 3600) / 60);
    const secs = totalSecs % 60;
    if (hrs > 0) {
      return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  if (!currentStudent) return null;

  // ==================== 1. IMMEDIATE SUMMARY RESULT VIEW (NOT SAVED IN DB) ====================
  if (result) {
    return (
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="bg-gradient-to-r from-[#0a0e2a] via-[#1e3a8a] to-[#0a0e2a] p-6 sm:p-8 text-white text-center space-y-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-400/20 border border-emerald-300/40 text-emerald-200 text-xs font-extrabold uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5" /> Free Mock Test Completed
            </span>
            <h1 className="text-xl sm:text-2xl font-extrabold">{result.testTitle}</h1>
            <p className="text-xs sm:text-sm text-blue-100">
              Immediate Performance Summary • Practice attempt is not saved to your permanent records
            </p>
          </div>

          <div className="p-6 sm:p-8 space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="p-4 rounded-2xl bg-blue-50 border border-blue-200 text-center space-y-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-blue-700">Attempted</p>
                <p className="text-2xl sm:text-3xl font-black text-[#0a0e2a]">
                  {result.attemptedCount}
                  <span className="text-sm font-bold text-slate-500"> / {result.totalQuestions}</span>
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-center space-y-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 flex items-center justify-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Correct
                </p>
                <p className="text-2xl sm:text-3xl font-black text-emerald-700">{result.correctCount}</p>
              </div>

              <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-center space-y-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-red-700 flex items-center justify-center gap-1">
                  <XCircle className="w-3.5 h-3.5" /> Incorrect
                </p>
                <p className="text-2xl sm:text-3xl font-black text-red-600">{result.incorrectCount}</p>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-center space-y-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600 flex items-center justify-center gap-1">
                  <HelpCircle className="w-3.5 h-3.5" /> Unattempted
                </p>
                <p className="text-2xl sm:text-3xl font-black text-slate-700">{result.unattemptedCount}</p>
              </div>
            </div>

            <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
              <Link
                href="/student/tests"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-[#ea580c] hover:bg-orange-600 text-white text-sm font-extrabold shadow-md transition-all"
              >
                <span>Explore Our Mock Tests</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <button
                type="button"
                onClick={() => setResult(null)}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-bold transition-all cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" /> Attempt Another Free Mock Test
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ==================== 2. LIVE EXAM INTERFACE (SAME FORMAT AS PAID MOCK TESTS) ====================
  if (activeExam) {
    const q = activeExam.questions[currentQIndex];
    const totalQs = activeExam.questions.length;
    const answeredCount = Object.keys(selectedAnswers).length;
    const reviewCount = Object.values(markedForReview).filter(Boolean).length;
    const hasBengali = activeExam.questions.some(
      (item) => Boolean(item.questionBn || item.questionTextBn) || (Array.isArray(item.optionsBn) && item.optionsBn.length > 0)
    );
    const isLowTime = secondsLeft <= 120;

    return (
      <div className="space-y-4">
        {/* Top Live Exam Header Bar */}
        <div className="bg-gradient-to-r from-[#0a0e2a] via-[#1e3a8a] to-[#0a0e2a] text-white rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 shadow-md">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <span className="px-2.5 py-0.5 rounded-md bg-emerald-400/20 border border-emerald-300/40 text-emerald-200 text-[10px] font-extrabold uppercase tracking-wider">
                Free Mock Test
              </span>
              <span className="text-xs text-blue-200 font-semibold">{activeExam.subject}</span>
            </div>
            <h1 className="text-base sm:text-lg font-extrabold">{activeExam.title}</h1>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {hasBengali && (
              <div className="inline-flex items-center rounded-xl bg-white/10 p-1 border border-white/15 text-[11px] font-bold">
                <Languages className="w-3.5 h-3.5 mx-1.5 text-amber-300" />
                {(['bilingual', 'english_only', 'bengali_only'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setLangMode(mode)}
                    className={`px-2 py-1 rounded-lg transition-all cursor-pointer ${
                      langMode === mode ? 'bg-white text-[#0a0e2a]' : 'text-blue-100 hover:text-white'
                    }`}
                  >
                    {mode === 'bilingual' ? 'Bilingual' : mode === 'english_only' ? 'EN' : 'বাংলা'}
                  </button>
                ))}
              </div>
            )}

            <div
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl font-mono text-sm sm:text-base font-black border ${
                isLowTime
                  ? 'bg-red-500/20 border-red-300 text-red-100 animate-pulse'
                  : 'bg-white/10 border-white/20 text-amber-300'
              }`}
            >
              <Clock className="w-4 h-4" />
              <span>{formatClock(secondsLeft)}</span>
            </div>

            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => void handleSubmitExam()}
              className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs sm:text-sm font-extrabold shadow-sm cursor-pointer disabled:opacity-60 transition-all"
            >
              {isSubmitting ? 'Evaluating…' : 'Submit Test'}
            </button>
          </div>
        </div>

        {/* Main Exam Grid: Question Card + Question Palette */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Question Card */}
          <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#0056b3]">
                Question {currentQIndex + 1} of {totalQs}
              </span>
              <div className="flex items-center gap-2 text-[11px] font-bold">
                <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200">
                  +{activeExam.marksPerQuestion} Mark
                </span>
                {activeExam.negativeMarking > 0 && (
                  <span className="px-2.5 py-1 rounded-lg bg-red-50 text-red-700 border border-red-200">
                    -{activeExam.negativeMarking} Negative
                  </span>
                )}
              </div>
            </div>

            {/* Passage / Comprehension Group */}
            {(q.passageText || q.passageImagePath) && (
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  {q.passageTitle || 'Comprehension Passage / Direction'}
                </p>
                {q.passageText && (
                  <MathText text={q.passageText} className="text-xs sm:text-sm text-slate-800 block" />
                )}
                {q.passageImagePath && (
                  <MockQuestionImage
                    path={q.passageImagePath}
                    alt={q.passageTitle || 'Passage diagram'}
                    testId={activeExam.id}
                    type="group"
                  />
                )}
              </div>
            )}

            {/* Question Stem */}
            <div className="space-y-2.5">
              {langMode !== 'bengali_only' && (
                <MathText
                  text={q.questionText || q.question}
                  className="text-sm sm:text-base font-bold text-slate-900 block"
                />
              )}
              {(q.questionBn || q.questionTextBn) && langMode !== 'english_only' && (
                <MathText
                  text={q.questionBn || q.questionTextBn}
                  className="text-sm sm:text-base font-semibold text-blue-950 block"
                />
              )}
              {q.imagePath && (
                <MockQuestionImage
                  path={q.imagePath}
                  alt={q.imageAlt || `Question ${currentQIndex + 1} diagram`}
                  width={q.imageWidth}
                  height={q.imageHeight}
                  testId={activeExam.id}
                  type="question"
                />
              )}
            </div>

            {/* Options */}
            <div className="space-y-2.5">
              {(q.options || []).map((opt, optIdx) => {
                const isSelected = selectedAnswers[q.id] === optIdx;
                const optEn = getOptionText(opt);
                const optImg = getOptionImage(opt);
                const optBnRaw = q.optionsBn?.[optIdx];
                const optBn = optBnRaw ? getOptionText(optBnRaw) : '';
                const label = String.fromCharCode(65 + optIdx);

                return (
                  <button
                    key={optIdx}
                    type="button"
                    onClick={() =>
                      setSelectedAnswers((prev) => ({
                        ...prev,
                        [q.id]: optIdx,
                      }))
                    }
                    className={`w-full text-left p-3.5 sm:p-4 rounded-xl border-2 transition-all flex items-start gap-3 cursor-pointer ${
                      isSelected
                        ? 'border-[#0056b3] bg-blue-50/70 shadow-xs'
                        : 'border-slate-200 bg-white hover:border-blue-300 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-extrabold shrink-0 ${
                        isSelected
                          ? 'bg-[#0056b3] text-white'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {label}
                    </span>
                    <div className="flex-1 min-w-0 space-y-1">
                      {langMode !== 'bengali_only' && optEn && (
                        <MathText text={optEn} isOption className="text-slate-900 block" />
                      )}
                      {langMode !== 'english_only' && optBn && (
                        <MathText text={optBn} isOption className="text-blue-950 block" />
                      )}
                      {optImg?.imagePath && (
                        <MockQuestionImage
                          path={optImg.imagePath}
                          alt={optImg.imageAlt || `Option ${label}`}
                          testId={activeExam.id}
                          type="option"
                        />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Bottom Action Controls */}
            <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setMarkedForReview((prev) => ({
                      ...prev,
                      [q.id]: !prev[q.id],
                    }))
                  }
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border cursor-pointer transition-all ${
                    markedForReview[q.id]
                      ? 'bg-amber-50 border-amber-300 text-amber-800'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Flag className="w-3.5 h-3.5" />
                  {markedForReview[q.id] ? 'Marked for Review' : 'Mark for Review'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedAnswers((prev) => {
                      const next = { ...prev };
                      delete next[q.id];
                      return next;
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 cursor-pointer transition-all"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Clear
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={currentQIndex === 0}
                  onClick={() => setCurrentQIndex((i) => Math.max(0, i - 1))}
                  className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" /> Previous
                </button>
                {currentQIndex < totalQs - 1 ? (
                  <button
                    type="button"
                    onClick={() => setCurrentQIndex((i) => Math.min(totalQs - 1, i + 1))}
                    className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-[#0056b3] hover:bg-[#1e3a8a] text-white text-xs font-bold cursor-pointer"
                  >
                    Next <ChevronRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => void handleSubmitExam()}
                    className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
                  >
                    {isSubmitting ? 'Evaluating…' : 'Finish & Review'}
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Right Sidebar Question Palette */}
          <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                Question Palette
              </h2>
              <span className="text-xs font-bold text-[#0056b3]">
                {answeredCount}/{totalQs} Answered
              </span>
            </div>

            <div className="grid grid-cols-5 sm:grid-cols-6 lg:grid-cols-5 gap-2">
              {activeExam.questions.map((item, idx) => {
                const isCurr = idx === currentQIndex;
                const isAns = selectedAnswers[item.id] !== undefined;
                const isRev = Boolean(markedForReview[item.id]);
                let cls = 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200';
                if (isRev) cls = 'bg-amber-100 text-amber-900 border-amber-300';
                else if (isAns) cls = 'bg-emerald-600 text-white border-emerald-600';
                if (isCurr) cls += ' ring-2 ring-[#0056b3] ring-offset-1';

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setCurrentQIndex(idx)}
                    className={`h-9 rounded-lg border text-xs font-extrabold transition-all cursor-pointer ${cls}`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>

            <div className="pt-3 border-t border-slate-100 grid grid-cols-2 gap-2 text-[11px] font-semibold text-slate-600">
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-emerald-600 inline-block" /> Answered ({answeredCount})
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-amber-200 border border-amber-400 inline-block" /> Review ({reviewCount})
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-slate-200 inline-block" /> Unattempted ({totalQs - answeredCount})
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ==================== 3. FREE MOCK TEST CATALOG LIST ====================
  return (
    <div className="space-y-6">
      <div className="bg-gradient-to-r from-[#0a0e2a] via-[#1e3a8a] to-[#0a0e2a] rounded-2xl p-6 sm:p-7 text-white flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-md">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/20 border border-amber-300/40 text-amber-300 text-[11px] font-extrabold uppercase tracking-wider">
            <Sparkles className="w-3.5 h-3.5" /> Open to All Students • 100% Free
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold">Free Mock Tests</h1>
          <p className="text-xs sm:text-sm text-blue-100 max-w-2xl">
            Attempt full live-timer practice mock tests prepared by C.G.A faculty with zero enrollment
            restrictions. Review your correct and incorrect answers immediately upon submission.
          </p>
        </div>

        <Link
          href="/student/tests"
          className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-white hover:bg-blue-50 text-[#0a0e2a] text-xs sm:text-sm font-extrabold shadow-sm shrink-0 transition-all"
        >
          <span>Explore Our Mock Tests</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>

      {freeTests.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-blue-50 text-[#0056b3] flex items-center justify-center mx-auto">
            <ClipboardCheck className="w-7 h-7" />
          </div>
          <div className="space-y-1">
            <h2 className="text-lg font-extrabold text-slate-900">Free Mock Tests Coming Soon</h2>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              New free mock tests posted by Career Guidance Academy faculty will appear here automatically.
            </p>
          </div>
          <Link
            href="/student/tests"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0056b3] hover:bg-[#1e3a8a] text-white text-xs font-extrabold transition-all"
          >
            <span>Explore Our Mock Tests</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {freeTests.map((test) => {
            const qCount = Number(test.questionCount || test.questions?.length || 0);
            return (
              <div
                key={test.id}
                className="bg-white rounded-2xl border border-slate-200 hover:border-[#0056b3] shadow-2xs hover:shadow-md transition-all p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-extrabold">
                      <ShieldCheck className="w-3.5 h-3.5" /> FREE • Open to All
                    </span>
                    {test.subject && (
                      <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-[#0056b3] text-[11px] font-bold">
                        {test.subject}
                      </span>
                    )}
                  </div>

                  <h3 className="text-base font-extrabold text-[#0a0e2a] leading-snug">
                    {test.title}
                  </h3>

                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 font-semibold">
                    <span className="inline-flex items-center gap-1">
                      <ClipboardCheck className="w-3.5 h-3.5 text-[#0056b3]" />
                      {qCount} Questions
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-[#ea580c]" />
                      {test.durationMinutes} Mins
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isStarting}
                  onClick={() => void startFreeTest(test.id)}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[#0056b3] hover:bg-[#1e3a8a] text-white text-xs sm:text-sm font-extrabold shadow-xs transition-all cursor-pointer disabled:opacity-60"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>{isStarting ? 'Loading Exam…' : 'Attempt Free Mock Test'}</span>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
