'use client';

import React, { useState } from 'react';
import {
  Search,
  Plus,
  Download,
  Eye,
  EyeOff,
  Copy,
  KeyRound,
  Edit3,
  Power,
  Trash2,
  X,
  Clock,
  LogOut,
  ArrowRightLeft,
  BookOpen,
  AlertTriangle,
} from 'lucide-react';
import { useCga } from '@/context/CgaContext';
import { cgaService } from '@/services/cgaService';
import { StudentProfile } from '@/data/initialSeedData';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { MaskedData } from '@/components/ui/MaskedData';

export default function AdminStudentsPage() {
  const {
    db,
    saveStudent,
    adminSetStudentPassword,
    toggleStudentStatus,
    deleteStudent,
    updateStudentEnrollmentDuration,
    transferStudentEnrollment,
    removeStudentEnrollment,
    showToast,
  } = useCga();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Active' | 'Inactive'>('All');
  // The inspected student is always read live from the database so enrollment changes show instantly.
  const [inspectingStudentId, setInspectingStudentId] = useState<string | null>(null);
  const inspectingStudent: StudentProfile | null = inspectingStudentId
    ? db.students.find((s) => s.id === inspectingStudentId) ?? null
    : null;
  const setInspectingStudent = (s: StudentProfile | null) => setInspectingStudentId(s ? s.id : null);

  // Enrollment transfer (admin fixes a wrong course / mock series selection)
  const [transferTarget, setTransferTarget] = useState<{
    kind: 'course' | 'mock_series';
    fromId: string;
    fromName: string;
  } | null>(null);
  const [transferToId, setTransferToId] = useState('');
  const [transferReason, setTransferReason] = useState('');
  const [transferResetAttempts, setTransferResetAttempts] = useState(false);
  const [transferBusy, setTransferBusy] = useState(false);

  // Enrollment removal / access revocation (admin declines or removes a specific batch / mock series)
  const [removeEnrollmentTarget, setRemoveEnrollmentTarget] = useState<{
    kind: 'course' | 'mock_series';
    itemId: string;
    itemName: string;
  } | null>(null);
  const [removeEnrollmentReason, setRemoveEnrollmentReason] = useState('');
  const [removeEnrollmentResetAttempts, setRemoveEnrollmentResetAttempts] = useState(false);
  const [removeEnrollmentBusy, setRemoveEnrollmentBusy] = useState(false);
  const [editingStudent, setEditingStudent] = useState<StudentProfile | null>(null);
  const [isNewStudent, setIsNewStudent] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<StudentProfile | null>(null);
  const [updatingEnrollmentId, setUpdatingEnrollmentId] = useState<string | null>(null);
  const [customValidityDates, setCustomValidityDates] = useState<Record<string, string>>({});
  const [currentTime] = useState(() => Date.now());
  const [forceSignoutBusy, setForceSignoutBusy] = useState(false);

  // Student password visibility and reset state
  const [revealedPasswords, setRevealedPasswords] = useState<Record<string, boolean>>({});
  const [editShowPw, setEditShowPw] = useState(false);
  const [resetPwTarget, setResetPwTarget] = useState<StudentProfile | null>(null);
  const [newPwInput, setNewPwInput] = useState('');
  const [resetPwBusy, setResetPwBusy] = useState(false);

  const toggleRevealPassword = (studentId: string) => {
    setRevealedPasswords((prev) => ({ ...prev, [studentId]: !prev[studentId] }));
  };

  const handleCopyPassword = (pw: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(pw);
      showToast('Password Copied', 'Student login password copied to clipboard.', 'success');
    }
  };

  const handleSetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetPwTarget || !newPwInput.trim()) return;
    if (newPwInput.trim().length < 6) {
      showToast('Validation Error', 'Password must be at least 6 characters.', 'error');
      return;
    }
    setResetPwBusy(true);
    const res = await adminSetStudentPassword(resetPwTarget.id, newPwInput.trim());
    setResetPwBusy(false);
    if (res.success) {
      if (inspectingStudent && inspectingStudent.id === resetPwTarget.id) {
        setInspectingStudent({ ...inspectingStudent, password: newPwInput.trim() });
      }
      setRevealedPasswords((prev) => ({ ...prev, [resetPwTarget.id]: true }));
      setResetPwTarget(null);
      setNewPwInput('');
    }
  };

  const handleForceSignout = async (studentId: string, studentName: string) => {
    if (
      !confirm(
        `Are you sure you want to forcibly sign out ${studentName}? All their active sessions on other phones and computers will be revoked immediately.`
      )
    ) {
      return;
    }
    setForceSignoutBusy(true);
    const res = await cgaService.adminForceSignoutStudent(studentId);
    setForceSignoutBusy(false);
    if (res.success) {
      showToast('Student Signed Out', `${studentName} was signed out from all devices.`, 'success');
    } else {
      showToast('Sign Out Failed', res.error || 'Failed to force sign out student.', 'error');
    }
  };

  const seriesNameOf = (seriesId: string) => db.mockSeries.find((s) => s.id === seriesId)?.name ?? seriesId;
  const seriesEnrollmentsOf = (studentId: string) => db.seriesEnrollments.filter((e) => e.studentId === studentId);

  const filteredStudents = db.students.filter((s) => {
    const matchStatus = statusFilter === 'All' || s.status === statusFilter;
    const q = search.trim().toLowerCase();
    const matchSearch =
      !q ||
      s.name.toLowerCase().includes(q) ||
      s.studentCode.toLowerCase().includes(q) ||
      s.email.toLowerCase().includes(q) ||
      s.phone.includes(q) ||
      s.targetExam.toLowerCase().includes(q) ||
      s.enrollments.some((e) => (e.courseName || '').toLowerCase().includes(q)) ||
      seriesEnrollmentsOf(s.id).some((e) => seriesNameOf(e.seriesId).toLowerCase().includes(q));
    return matchStatus && matchSearch;
  });

  // ---------- Enrollment transfer helpers ----------
  const openTransfer = (kind: 'course' | 'mock_series', fromId: string, fromName: string) => {
    setTransferTarget({ kind, fromId, fromName });
    setTransferToId('');
    setTransferReason('');
    setTransferResetAttempts(false);
  };

  const closeTransfer = () => {
    if (transferBusy) return;
    setTransferTarget(null);
    setTransferToId('');
    setTransferReason('');
    setTransferResetAttempts(false);
  };

  const transferOptions: { id: string; name: string; price: number; note?: string }[] =
    transferTarget && inspectingStudent
      ? transferTarget.kind === 'mock_series'
        ? db.mockSeries
            .filter(
              (s) =>
                s.id !== transferTarget.fromId &&
                s.status !== 'Archived' &&
                !seriesEnrollmentsOf(inspectingStudent.id).some((e) => e.seriesId === s.id)
            )
            .map((s) => ({ id: s.id, name: s.name, price: s.price }))
        : db.courses
            .filter(
              (c) =>
                c.id !== transferTarget.fromId &&
                !inspectingStudent.enrollments.some((e) => e.courseId === c.id)
            )
            .map((c) => ({
              id: c.id,
              name: c.batchName ? `${c.name} — ${c.batchName}` : c.name,
              price: c.price,
              note: c.status === 'Batch Closed' ? ' (batch closed)' : '',
            }))
      : [];

  const transferFromPrice =
    transferTarget?.kind === 'mock_series'
      ? db.mockSeries.find((s) => s.id === transferTarget.fromId)?.price
      : db.courses.find((c) => c.id === transferTarget?.fromId)?.price;
  const transferToOption = transferOptions.find((o) => o.id === transferToId);

  const transferOldAttemptCount = (() => {
    if (!transferTarget || !inspectingStudent) return 0;
    if (transferTarget.kind === 'mock_series') {
      const ids = new Set(db.seriesTests.filter((t) => t.seriesId === transferTarget.fromId).map((t) => t.id));
      return db.seriesAttempts.filter((a) => a.studentId === inspectingStudent.id && ids.has(a.testId)).length;
    }
    const ids = new Set(db.mockTests.filter((t) => t.courseId === transferTarget.fromId).map((t) => t.id));
    return db.testAttempts.filter((a) => a.studentId === inspectingStudent.id && ids.has(a.testId)).length;
  })();

  const handleSubmitTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferTarget || !inspectingStudent || transferBusy) return;
    if (!transferToId) {
      showToast('Choose a destination', 'Please select where the enrollment should be moved to.', 'error');
      return;
    }
    if (transferReason.trim().length < 5) {
      showToast('Reason required', 'Please write a short reason (at least 5 characters).', 'error');
      return;
    }
    setTransferBusy(true);
    const ok = await transferStudentEnrollment({
      studentId: inspectingStudent.id,
      kind: transferTarget.kind,
      fromId: transferTarget.fromId,
      toId: transferToId,
      reason: transferReason.trim(),
      resetAttempts: transferResetAttempts,
    });
    setTransferBusy(false);
    if (ok) {
      setTransferTarget(null);
      setTransferToId('');
      setTransferReason('');
      setTransferResetAttempts(false);
    }
  };

  // ---------- Enrollment removal / revoke access helpers ----------
  const openRemoveEnrollment = (kind: 'course' | 'mock_series', itemId: string, itemName: string) => {
    setRemoveEnrollmentTarget({ kind, itemId, itemName });
    setRemoveEnrollmentReason('Enrolled in wrong series/batch by mistake');
    setRemoveEnrollmentResetAttempts(false);
  };

  const closeRemoveEnrollment = () => {
    if (removeEnrollmentBusy) return;
    setRemoveEnrollmentTarget(null);
    setRemoveEnrollmentReason('');
    setRemoveEnrollmentResetAttempts(false);
  };

  const removeEnrollmentAttemptCount = (() => {
    if (!removeEnrollmentTarget || !inspectingStudent) return 0;
    if (removeEnrollmentTarget.kind === 'mock_series') {
      const ids = new Set(db.seriesTests.filter((t) => t.seriesId === removeEnrollmentTarget.itemId).map((t) => t.id));
      return db.seriesAttempts.filter((a) => a.studentId === inspectingStudent.id && ids.has(a.testId)).length;
    }
    const ids = new Set(db.mockTests.filter((t) => t.courseId === removeEnrollmentTarget.itemId).map((t) => t.id));
    return db.testAttempts.filter((a) => a.studentId === inspectingStudent.id && ids.has(a.testId)).length;
  })();

  const handleSubmitRemoveEnrollment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!removeEnrollmentTarget || !inspectingStudent || removeEnrollmentBusy) return;
    if (removeEnrollmentReason.trim().length < 3) {
      showToast('Reason required', 'Please provide a short reason (at least 3 characters).', 'error');
      return;
    }
    setRemoveEnrollmentBusy(true);
    const ok = await removeStudentEnrollment({
      studentId: inspectingStudent.id,
      kind: removeEnrollmentTarget.kind,
      itemId: removeEnrollmentTarget.itemId,
      reason: removeEnrollmentReason.trim(),
      resetAttempts: removeEnrollmentResetAttempts,
    });
    setRemoveEnrollmentBusy(false);
    if (ok) {
      setRemoveEnrollmentTarget(null);
      setRemoveEnrollmentReason('');
      setRemoveEnrollmentResetAttempts(false);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Student Code',
      'Full Name',
      'Email',
      'Login Password',
      'Phone',
      'Qualification',
      'Target Exam',
      'Status',
      'Enrolled Courses Count',
      'Enrolled Courses',
      'Enrolled Mock Test Series',
      'Total Fee (INR)',
      'Paid Amount (INR)',
      'Pending Due (INR)',
    ];

    const rows = filteredStudents.map((s) => {
      const total = s.enrollments.reduce((acc, e) => acc + e.totalFee, 0);
      const paid = s.enrollments.reduce((acc, e) => acc + e.paidAmount, 0);
      const due = s.enrollments.reduce((acc, e) => acc + e.dueAmount, 0);
      return [
        s.studentCode,
        `"${s.name}"`,
        s.email,
        `"${s.password || ''}"`,
        `"${s.phone}"`,
        `"${s.qualification}"`,
        `"${s.targetExam}"`,
        s.status,
        s.enrollments.length,
        `"${s.enrollments.map((e) => e.courseName).join(' | ')}"`,
        `"${seriesEnrollmentsOf(s.id).map((e) => seriesNameOf(e.seriesId)).join(' | ')}"`,
        total,
        paid,
        due,
      ].join(',');
    });

    const csvContent = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `CGA_Udaipur_Students_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('CSV Export Downloaded', `Exported ${filteredStudents.length} student records.`, 'success');
  };

  const openAddModal = () => {
    setIsNewStudent(true);
    setEditingStudent({
      id: `stu-${Date.now()}`,
      studentCode: `CGA-2026-00${db.students.length + 1}`,
      name: '',
      email: '',
      phone: '+91 ',
      password: '',
      photo:
        'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=400&auto=format&fit=crop&q=80',
      guardianName: '',
      address: 'Udaipur, Gomati Tripura 799120',
      qualification: 'B.A. / B.Ed.',
      targetExam: 'Tripura TET / STGT',
      joinedDate: new Date().toISOString().split('T')[0],
      status: 'Active',
      enrollments: [],
    });
  };

  const handleExtendStudentEnrollment = async (enrollmentId: string, monthsToAdd: number) => {
    if (!enrollmentId) return;
    setUpdatingEnrollmentId(enrollmentId);
    try {
      const targetDate = new Date();
      targetDate.setMonth(targetDate.getMonth() + monthsToAdd);
      const iso = targetDate.toISOString();
      const ok = await updateStudentEnrollmentDuration(enrollmentId, iso);
      if (ok && inspectingStudent) {
        setInspectingStudent({
          ...inspectingStudent,
          enrollments: inspectingStudent.enrollments.map((enr) =>
            enr.id === enrollmentId ? { ...enr, accessValidUntil: iso } : enr
          ),
        });
      }
    } finally {
      setUpdatingEnrollmentId(null);
    }
  };

  const handleSetCustomEnrollmentDate = async (enrollmentId: string) => {
    const customDate = customValidityDates[enrollmentId];
    if (!enrollmentId || !customDate) return;
    setUpdatingEnrollmentId(enrollmentId);
    try {
      const targetDate = new Date(customDate);
      const iso = targetDate.toISOString();
      const ok = await updateStudentEnrollmentDuration(enrollmentId, iso);
      if (ok && inspectingStudent) {
        setInspectingStudent({
          ...inspectingStudent,
          enrollments: inspectingStudent.enrollments.map((enr) =>
            enr.id === enrollmentId ? { ...enr, accessValidUntil: iso } : enr
          ),
        });
      }
    } finally {
      setUpdatingEnrollmentId(null);
    }
  };

  const handleSaveStudentForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStudent) return;

    if (!editingStudent.name || editingStudent.name.trim().length < 3) {
      showToast('Validation Error', 'Full name must be at least 3 characters.', 'error');
      return;
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!editingStudent.email || !emailRegex.test(editingStudent.email.trim())) {
      showToast('Validation Error', 'A valid email address is required.', 'error');
      return;
    }
    const cleanPhone = (editingStudent.phone || '').replace(/\D/g, '');
    if (cleanPhone.length < 10) {
      showToast('Validation Error', 'A valid 10-digit mobile number is required.', 'error');
      return;
    }
    if (!editingStudent.guardianName || editingStudent.guardianName.trim().length < 3) {
      showToast('Validation Error', "Parent's / Guardian's name is required (at least 3 characters).", 'error');
      return;
    }
    if (!editingStudent.qualification || editingStudent.qualification.trim().length < 2) {
      showToast('Validation Error', 'Educational qualification is required.', 'error');
      return;
    }
    if (!editingStudent.targetExam || editingStudent.targetExam.trim().length < 2) {
      showToast('Validation Error', 'Target examination is required.', 'error');
      return;
    }
    if (!editingStudent.address || editingStudent.address.trim().length < 5) {
      showToast('Validation Error', 'Present residential address must be at least 5 characters.', 'error');
      return;
    }

    const payload: StudentProfile = {
      ...editingStudent,
      password: editingStudent.password?.trim() || editingStudent.password || '',
      name: editingStudent.name.trim(),
      email: editingStudent.email.trim().toLowerCase(),
      phone: editingStudent.phone.trim(),
      guardianName: editingStudent.guardianName.trim(),
      qualification: editingStudent.qualification.trim(),
      targetExam: editingStudent.targetExam.trim(),
      address: editingStudent.address.trim(),
      permanentAddress: (editingStudent.permanentAddress || editingStudent.address).trim(),
    };

    const result = await saveStudent(payload, isNewStudent);
    setEditingStudent(null);
    if (result.tempPassword) {
      window.prompt(
        `Account created for ${payload.email}.\nShare this ONE-TIME temporary password securely (copy it now; it is not shown again). The student should change it via "Forgot Password".`,
        result.tempPassword
      );
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#0a0e2a]">
            Student Directory & 360° Performance Records
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            View, search, filter, add, edit, or deactivate students; inspect enrolled courses, fee
            status, and mock test ranks; or export to CSV/Excel.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer"
          >
            <Download className="w-4 h-4" /> Export CSV / Excel
          </button>
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0056b3] hover:bg-[#1e3a8a] text-white text-xs font-bold shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Add Student
          </button>
        </div>
      </div>

      {/* Search & Status Filter */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:w-96">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, ID, phone, target exam, course or mock series..."
            className="w-full pl-9 pr-4 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#0056b3]"
          />
        </div>

        <div className="flex items-center gap-1.5 self-start sm:self-auto">
          {(['All', 'Active', 'Inactive'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                statusFilter === st
                  ? 'bg-[#0056b3] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Students Table */}
      <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-2xs">
        <div className="w-full">
          <table className="w-full table-fixed text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                <th className="py-3 px-2.5 w-[16%]">Student</th>
                <th className="py-3 px-2 w-[13%]">Code &amp; Contact</th>
                <th className="py-3 px-2 w-[13%]">Login Password</th>
                <th className="py-3 px-2 w-[11%]">Target Wing</th>
                <th className="py-3 px-2.5 w-[22%]">Enrolled Courses &amp; Mock Series</th>
                <th className="py-3 px-2 w-[9%]">Fee Status</th>
                <th className="py-3 px-1.5 w-[6%]">Account</th>
                <th className="py-3 px-2.5 w-[10%] text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredStudents.map((stu) => {
                const due = stu.enrollments.reduce((acc, e) => acc + e.dueAmount, 0);
                const paid = stu.enrollments.reduce((acc, e) => acc + e.paidAmount, 0);
                return (
                  <tr key={stu.id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-2.5 align-middle">
                      <div className="flex items-center gap-2 min-w-0">
                        <img
                          src={stu.photo}
                          alt={stu.name}
                          className="w-8 h-8 rounded-full object-cover shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="font-extrabold text-slate-900 break-words leading-tight">{stu.name}</p>
                          <p className="text-[11px] text-slate-500 break-words leading-tight mt-0.5">{stu.qualification}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-2 align-middle">
                      <span className="font-mono font-bold text-[#0056b3] block text-[11px] truncate">
                        {stu.studentCode}
                      </span>
                      <MaskedData value={stu.phone} type="phone" subjectId={stu.studentCode} className="text-slate-500 text-[11px]" />
                    </td>
                    <td className="py-3 px-2 align-middle">
                      {stu.password ? (
                        <div className="inline-flex flex-wrap items-center gap-1 bg-slate-50 border border-slate-200 px-1.5 py-1 rounded-lg max-w-full">
                          <span className="font-mono text-[11px] font-semibold text-slate-800 tracking-wider break-all">
                            {revealedPasswords[stu.id] ? stu.password : '••••••••'}
                          </span>
                          <div className="inline-flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => toggleRevealPassword(stu.id)}
                              className="p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                              title={revealedPasswords[stu.id] ? 'Hide Password' : 'Show Password'}
                            >
                              {revealedPasswords[stu.id] ? (
                                <EyeOff className="w-3 h-3" />
                              ) : (
                                <Eye className="w-3 h-3" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopyPassword(stu.password || '')}
                              className="p-0.5 text-slate-400 hover:text-[#0056b3] cursor-pointer"
                              title="Copy Password"
                            >
                              <Copy className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setResetPwTarget(stu);
                                setNewPwInput(stu.password || '');
                              }}
                              className="p-0.5 text-slate-400 hover:text-amber-600 cursor-pointer"
                              title="Set / Change Password"
                            >
                              <KeyRound className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setResetPwTarget(stu);
                            setNewPwInput('');
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200 cursor-pointer whitespace-nowrap"
                          title="Set Login Password"
                        >
                          <KeyRound className="w-3 h-3 text-amber-600 shrink-0" /> Set Password
                        </button>
                      )}
                    </td>
                    <td className="py-3 px-2 align-middle font-semibold text-slate-700 break-words leading-snug text-[11px]">
                      {stu.targetExam}
                    </td>
                    <td className="py-3 px-2.5 align-middle">
                      {(() => {
                        const stuSeries = seriesEnrollmentsOf(stu.id);
                        if (stu.enrollments.length === 0 && stuSeries.length === 0) {
                          return <span className="text-slate-400">Not enrolled</span>;
                        }
                        return (
                          <div className="flex flex-col gap-1">
                            {stu.enrollments.map((e) => (
                              <span
                                key={`c-${e.courseId}`}
                                className="px-2 py-1 rounded-lg bg-blue-50 text-[#0056b3] font-bold leading-tight text-[11px] break-words"
                                title="Course"
                              >
                                {e.courseName || e.courseId}
                              </span>
                            ))}
                            {stuSeries.map((se) => (
                              <span
                                key={`s-${se.seriesId}`}
                                className="px-2 py-1 rounded-lg bg-orange-50 text-[#c2410c] font-bold leading-tight text-[11px] break-words"
                                title="Mock Test Series"
                              >
                                Mock: {seriesNameOf(se.seriesId)}
                              </span>
                            ))}
                          </div>
                        );
                      })()}
                    </td>
                    <td className="py-3 px-2 align-middle">
                      <span className="block font-bold text-emerald-700 text-[11px] leading-tight">
                        Paid: ₹{paid.toLocaleString('en-IN')}
                      </span>
                      {due > 0 ? (
                        <span className="text-[#dc2626] font-extrabold text-[11px] leading-tight block mt-0.5">
                          Due: ₹{due.toLocaleString('en-IN')}
                        </span>
                      ) : (
                        <span className="text-slate-400 text-[11px] leading-tight block mt-0.5">No Dues</span>
                      )}
                    </td>
                    <td className="py-3 px-1.5 align-middle">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-extrabold whitespace-nowrap ${
                          stu.status === 'Active'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-red-50 text-[#dc2626] border border-red-200'
                        }`}
                      >
                        {stu.status}
                      </span>
                    </td>
                    <td className="py-3 px-2.5 align-middle text-right">
                      <div className="inline-flex items-center justify-end gap-1 flex-wrap">
                        <button
                          type="button"
                          onClick={() => setInspectingStudent(stu)}
                          className="p-1.5 rounded-lg bg-blue-50 text-[#0056b3] hover:bg-blue-100 cursor-pointer"
                          title="View 360° Student Detail"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsNewStudent(false);
                            setEditingStudent({ ...stu });
                          }}
                          className="p-1.5 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
                          title="Edit Student"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleStudentStatus(stu.id)}
                          className="p-1.5 rounded-lg bg-amber-50 text-[#ea580c] hover:bg-amber-100 cursor-pointer"
                          title={stu.status === 'Active' ? 'Deactivate Student' : 'Activate Student'}
                        >
                          <Power className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(stu)}
                          className="p-1.5 rounded-lg bg-red-50 text-[#dc2626] hover:bg-red-100 cursor-pointer"
                          title="Delete Student"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* ==================== ENROLLMENT TRANSFER MODAL ==================== */}
      {transferTarget && inspectingStudent && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-900/70 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="transfer-enrollment-title"
        >
          <form
            onSubmit={handleSubmitTransfer}
            className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-slate-200 p-6 space-y-4 text-xs"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="transfer-enrollment-title" className="text-base font-extrabold text-[#0a0e2a]">
                  {transferTarget.kind === 'mock_series' ? 'Change Mock Test Series' : 'Change Course'}
                </h2>
                <p className="text-slate-500 mt-0.5">
                  Student: <strong className="text-slate-800">{inspectingStudent.name}</strong> (
                  {inspectingStudent.studentCode})
                </p>
              </div>
              <button
                type="button"
                onClick={closeTransfer}
                disabled={transferBusy}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer disabled:opacity-50"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Currently enrolled in</span>
              <p className="font-extrabold text-slate-900 text-sm mt-0.5">{transferTarget.fromName}</p>
              {typeof transferFromPrice === 'number' && (
                <p className="text-slate-500 mt-0.5">Listed price: ₹{transferFromPrice.toLocaleString('en-IN')}</p>
              )}
            </div>

            <div>
              <label htmlFor="transfer-to" className="block text-[11px] font-bold text-slate-700 mb-1.5">
                Move to <span className="text-[#dc2626]">*</span>
              </label>
              <select
                id="transfer-to"
                value={transferToId}
                onChange={(e) => setTransferToId(e.target.value)}
                disabled={transferBusy}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#0056b3] bg-white"
              >
                <option value="">— Select the correct {transferTarget.kind === 'mock_series' ? 'series' : 'course'} —</option>
                {transferOptions.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                    {o.note || ''} — ₹{o.price.toLocaleString('en-IN')}
                  </option>
                ))}
              </select>
              {transferOptions.length === 0 && (
                <p className="text-amber-700 mt-1.5">
                  No other {transferTarget.kind === 'mock_series' ? 'series' : 'courses'} available (the student may
                  already be enrolled in all of them).
                </p>
              )}
            </div>

            {transferToOption && typeof transferFromPrice === 'number' && transferToOption.price !== transferFromPrice && (
              <div className="flex items-start gap-2 bg-blue-50 border border-blue-200 rounded-xl p-3 text-blue-900">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <p>
                  The new {transferTarget.kind === 'mock_series' ? 'series' : 'course'} costs{' '}
                  <strong>
                    ₹{Math.abs(transferToOption.price - transferFromPrice).toLocaleString('en-IN')}{' '}
                    {transferToOption.price > transferFromPrice ? 'more' : 'less'}
                  </strong>
                  . The amount already paid is moved as-is; collect or refund any difference separately.
                </p>
              </div>
            )}

            <div>
              <label htmlFor="transfer-reason" className="block text-[11px] font-bold text-slate-700 mb-1.5">
                Reason <span className="text-[#dc2626]">*</span>
              </label>
              <textarea
                id="transfer-reason"
                value={transferReason}
                onChange={(e) => setTransferReason(e.target.value)}
                disabled={transferBusy}
                rows={2}
                maxLength={500}
                placeholder="e.g. Student selected Social Science by mistake; wanted Science."
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#0056b3]"
              />
            </div>

            {transferOldAttemptCount > 0 && (
              <label className="flex items-start gap-2 bg-slate-50 border border-slate-200 rounded-xl p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={transferResetAttempts}
                  onChange={(e) => setTransferResetAttempts(e.target.checked)}
                  disabled={transferBusy}
                  className="mt-0.5"
                />
                <span className="text-slate-700">
                  Also delete this student&apos;s <strong>{transferOldAttemptCount}</strong> test attempt(s) in{' '}
                  <strong>{transferTarget.fromName}</strong>. Leave unchecked to keep their scores.
                </span>
              </label>
            )}

            <div className="flex items-start gap-2 bg-red-50 border border-red-200 rounded-xl p-3 text-red-900">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <p>
                This <strong>moves</strong> the enrollment: the student will <strong>lose access</strong> to{' '}
                <strong>{transferTarget.fromName}</strong> and gain access to the selected{' '}
                {transferTarget.kind === 'mock_series' ? 'series' : 'course'}. Their payment is moved with them. The
                change is recorded in the audit log.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={closeTransfer}
                disabled={transferBusy}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={transferBusy || !transferToId || transferReason.trim().length < 5}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0056b3] hover:bg-[#1e3a8a] text-white font-bold cursor-pointer disabled:opacity-50"
              >
                <ArrowRightLeft className="w-3.5 h-3.5" />
                {transferBusy ? 'Moving…' : 'Confirm & Move Enrollment'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== ENROLLMENT REMOVE / REVOKE ACCESS MODAL ==================== */}
      {removeEnrollmentTarget && inspectingStudent && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-900/70 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="remove-enrollment-title"
        >
          <form
            onSubmit={handleSubmitRemoveEnrollment}
            className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-slate-200 p-6 space-y-4 text-xs"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="remove-enrollment-title" className="text-base font-extrabold text-[#dc2626]">
                  {removeEnrollmentTarget.kind === 'mock_series'
                    ? 'Remove Mock Test Series Access'
                    : 'Remove Course / Batch Access'}
                </h2>
                <p className="text-slate-500 mt-0.5">
                  Student: <strong className="text-slate-800">{inspectingStudent.name}</strong> (
                  {inspectingStudent.studentCode})
                </p>
              </div>
              <button
                type="button"
                onClick={closeRemoveEnrollment}
                disabled={removeEnrollmentBusy}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer disabled:opacity-50"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-red-50/70 border border-red-200 rounded-xl p-3">
              <span className="text-[10px] uppercase font-bold text-red-600 block">
                {removeEnrollmentTarget.kind === 'mock_series'
                  ? 'Mock Test Series to Remove'
                  : 'Course / Batch to Remove'}
              </span>
              <p className="font-extrabold text-slate-900 text-sm mt-0.5">{removeEnrollmentTarget.itemName}</p>
            </div>

            <div>
              <label htmlFor="remove-enr-reason" className="block text-[11px] font-bold text-slate-700 mb-1.5">
                Reason for Removing / Declining Access <span className="text-[#dc2626]">*</span>
              </label>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {[
                  'Enrolled in wrong series/batch by mistake',
                  'Duplicate enrollment removed',
                  'Enrollment declined / cancelled by Admin',
                ].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setRemoveEnrollmentReason(preset)}
                    disabled={removeEnrollmentBusy}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                      removeEnrollmentReason === preset
                        ? 'bg-red-50 border-red-300 text-red-800'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <textarea
                id="remove-enr-reason"
                value={removeEnrollmentReason}
                onChange={(e) => setRemoveEnrollmentReason(e.target.value)}
                disabled={removeEnrollmentBusy}
                rows={2}
                maxLength={500}
                placeholder="e.g. Student enrolled in Social Studies by mistake and already has Science."
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#dc2626]"
              />
            </div>

            {removeEnrollmentAttemptCount > 0 && (
              <label className="flex items-start gap-2 bg-slate-50 border border-slate-200 rounded-xl p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={removeEnrollmentResetAttempts}
                  onChange={(e) => setRemoveEnrollmentResetAttempts(e.target.checked)}
                  disabled={removeEnrollmentBusy}
                  className="mt-0.5"
                />
                <span className="text-slate-700">
                  Also delete this student&apos;s <strong>{removeEnrollmentAttemptCount}</strong> test attempt(s) in{' '}
                  <strong>{removeEnrollmentTarget.itemName}</strong>. Leave unchecked to keep their past scores.
                </span>
              </label>
            )}

            <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-xl p-3 text-amber-950">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              <p>
                This will immediately <strong>revoke and remove</strong> the student&apos;s access to{' '}
                <strong>{removeEnrollmentTarget.itemName}</strong> and decline any associated enrollment payment for
                this item so it will no longer appear on their portal. Other enrolled courses or mock test series
                remain untouched.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={closeRemoveEnrollment}
                disabled={removeEnrollmentBusy}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={removeEnrollmentBusy || removeEnrollmentReason.trim().length < 3}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#dc2626] hover:bg-red-700 text-white font-bold cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {removeEnrollmentBusy ? 'Removing…' : 'Confirm & Remove Access'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== STUDENT 360° DETAIL MODAL ==================== */}
      {inspectingStudent && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/65 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-3xl max-w-3xl w-full p-6 sm:p-8 shadow-2xl border border-slate-200 space-y-6 my-8">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div className="flex items-center gap-4">
                <img
                  src={inspectingStudent.photo}
                  alt={inspectingStudent.name}
                  className="w-16 h-16 rounded-full object-cover ring-2 ring-[#0056b3]"
                />
                <div>
                  <span className="text-xs font-mono font-bold text-[#0056b3]">
                    {inspectingStudent.studentCode} • {inspectingStudent.status}
                  </span>
                  <h2 className="text-xl font-extrabold text-[#0a0e2a]">
                    {inspectingStudent.name}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {inspectingStudent.email} • {inspectingStudent.phone} • Guardian:{' '}
                    {inspectingStudent.guardianName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectingStudent(null)}
                className="p-1.5 rounded-xl bg-slate-100 text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Full Candidate Profile Grid */}
            <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200/80 space-y-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#0056b3]">
                Candidate Profile Details
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 text-xs">
                <div className="bg-white p-3 rounded-xl border border-slate-100">
                  <span className="text-[10px] font-bold text-slate-400 block uppercase">
                    Parent&apos;s / Guardian&apos;s Name
                  </span>
                  <span className="font-bold text-slate-800">
                    {inspectingStudent.guardianName || '—'}
                  </span>
                </div>
                <div className="bg-white p-3 rounded-xl border border-slate-100">
                  <span className="text-[10px] font-bold text-slate-400 block uppercase">
                    Phone (WhatsApp)
                  </span>
                  <MaskedData value={inspectingStudent.phone || ''} type="phone" subjectId={inspectingStudent.studentCode} className="font-bold text-slate-800" />
                </div>
                <div className="bg-white p-3 rounded-xl border border-slate-100">
                  <span className="text-[10px] font-bold text-slate-400 block uppercase">
                    Registered Email
                  </span>
                  <MaskedData value={inspectingStudent.email} type="email" subjectId={inspectingStudent.studentCode} className="font-bold text-slate-800 truncate block" />
                </div>
                <div className="bg-white p-3 rounded-xl border border-slate-100">
                  <span className="text-[10px] font-bold text-slate-400 block uppercase">
                    Current Qualification
                  </span>
                  <span className="font-semibold text-slate-800">
                    {inspectingStudent.qualification || '—'}
                  </span>
                </div>
                <div className="bg-white p-3 rounded-xl border border-slate-100">
                  <span className="text-[10px] font-bold text-slate-400 block uppercase">
                    Target Exam / Wing
                  </span>
                  <span className="font-bold text-[#ea580c]">
                    {inspectingStudent.targetExam || '—'}
                  </span>
                </div>
                <div className="bg-white p-3 rounded-xl border border-slate-100">
                  <span className="text-[10px] font-bold text-slate-400 block uppercase">
                    Admission Date
                  </span>
                  <span className="font-semibold text-slate-800">
                    {inspectingStudent.joinedDate}
                  </span>
                </div>
                <div className="bg-white p-3 rounded-xl border border-blue-100 sm:col-span-2 md:col-span-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 block uppercase">
                        Candidate Login Password
                      </span>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="font-mono font-bold text-sm text-slate-900 tracking-wider">
                          {inspectingStudent.password
                            ? revealedPasswords[inspectingStudent.id]
                              ? inspectingStudent.password
                              : '••••••••••••'
                            : 'Not set yet'}
                        </span>
                        {inspectingStudent.password && (
                          <>
                            <button
                              type="button"
                              onClick={() => toggleRevealPassword(inspectingStudent.id)}
                              className="p-1 rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100 cursor-pointer"
                              title={revealedPasswords[inspectingStudent.id] ? 'Hide Password' : 'Show Password'}
                            >
                              {revealedPasswords[inspectingStudent.id] ? (
                                <EyeOff className="w-4 h-4" />
                              ) : (
                                <Eye className="w-4 h-4" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopyPassword(inspectingStudent.password || '')}
                              className="p-1 rounded-md text-slate-500 hover:text-[#0056b3] hover:bg-slate-100 cursor-pointer"
                              title="Copy Password"
                            >
                              <Copy className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setResetPwTarget(inspectingStudent);
                        setNewPwInput(inspectingStudent.password || '');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-bold cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5 text-amber-600" />
                      <span>{inspectingStudent.password ? 'Change / Reset Password' : 'Set Login Password'}</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
                <div className="bg-white p-3 rounded-xl border border-slate-100">
                  <span className="text-[10px] font-bold text-slate-400 block uppercase">
                    Present Residential Address
                  </span>
                  <p className="font-medium text-slate-700 mt-0.5 leading-relaxed">
                    {inspectingStudent.address || '—'}
                  </p>
                </div>
                <div className="bg-white p-3 rounded-xl border border-slate-100">
                  <span className="text-[10px] font-bold text-slate-400 block uppercase">
                    Permanent Address
                  </span>
                  <p className="font-medium text-slate-700 mt-0.5 leading-relaxed">
                    {inspectingStudent.permanentAddress || inspectingStudent.address || '—'}
                  </p>
                </div>
              </div>
            </div>

            {/* Enrolled Courses & Fee Status */}
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-400 mb-2">
                Enrolled Courses &amp; Fee Breakdown
              </h3>
              {inspectingStudent.enrollments.length === 0 ? (
                <p className="text-xs text-slate-500">No courses enrolled.</p>
              ) : (
                <div className="space-y-3">
                  {inspectingStudent.enrollments.map((e) => {
                    const isExp = e.accessValidUntil
                      ? new Date(e.accessValidUntil).getTime() < currentTime
                      : false;
                    const dateFormatted = e.accessValidUntil
                      ? new Date(e.accessValidUntil).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })
                      : 'Standard Default (6 Months)';

                    return (
                      <div
                        key={e.courseId}
                        className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="font-extrabold text-slate-900 text-sm">{e.courseName}</p>
                            <p className="text-slate-500">
                              Batch: <strong className="text-slate-800">{e.batchName}</strong> • Progress: {e.progress}%
                            </p>
                          </div>
                          <div className="text-right">
                            <span className="text-emerald-700 font-bold block">
                              Paid: ₹{e.paidAmount.toLocaleString('en-IN')} / ₹{e.totalFee.toLocaleString('en-IN')}
                            </span>
                            <span
                              className={
                                e.dueAmount > 0 ? 'text-[#dc2626] font-extrabold' : 'text-slate-400'
                              }
                            >
                              Due: ₹{e.dueAmount.toLocaleString('en-IN')}
                            </span>
                          </div>
                        </div>

                        {/* Admin Duration Access Controls */}
                        <div className="pt-2 border-t border-slate-200/80 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 bg-white p-3 rounded-xl border border-slate-100">
                          <div className="flex items-center gap-2">
                            <Clock className="w-4 h-4 text-[#0056b3]" />
                            <div>
                              <span className="text-[10px] uppercase font-bold text-slate-400 block">
                                Course & Mock Test Access Duration
                              </span>
                              <span
                                className={`font-bold ${
                                  isExp ? 'text-red-600' : 'text-emerald-700'
                                }`}
                              >
                                {isExp ? `Expired on ${dateFormatted}` : `Active till ${dateFormatted}`}
                              </span>
                            </div>
                          </div>

                          {e.id && (
                            <div className="flex flex-wrap items-center gap-1.5 self-end sm:self-auto">
                              <span className="text-[10px] text-slate-400 font-bold uppercase mr-1">
                                Extend:
                              </span>
                              <button
                                type="button"
                                disabled={updatingEnrollmentId === e.id}
                                onClick={() => handleExtendStudentEnrollment(e.id!, 1)}
                                className="px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-[#0056b3] font-bold text-[11px] cursor-pointer"
                              >
                                +1M
                              </button>
                              <button
                                type="button"
                                disabled={updatingEnrollmentId === e.id}
                                onClick={() => handleExtendStudentEnrollment(e.id!, 3)}
                                className="px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-[#0056b3] font-bold text-[11px] cursor-pointer"
                              >
                                +3M
                              </button>
                              <button
                                type="button"
                                disabled={updatingEnrollmentId === e.id}
                                onClick={() => handleExtendStudentEnrollment(e.id!, 6)}
                                className="px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-[#0056b3] font-bold text-[11px] cursor-pointer"
                              >
                                +6M
                              </button>
                              <button
                                type="button"
                                disabled={updatingEnrollmentId === e.id}
                                onClick={() => handleExtendStudentEnrollment(e.id!, 12)}
                                className="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold text-[11px] cursor-pointer"
                              >
                                +1Y
                              </button>
                              <div className="flex items-center gap-1 ml-1">
                                <input
                                  type="date"
                                  value={customValidityDates[e.id] || ''}
                                  onChange={(evt) =>
                                    setCustomValidityDates({
                                      ...customValidityDates,
                                      [e.id!]: evt.target.value,
                                    })
                                  }
                                  className="px-2 py-1 border border-slate-200 rounded-lg text-[11px]"
                                />
                                <button
                                  type="button"
                                  disabled={
                                    updatingEnrollmentId === e.id || !customValidityDates[e.id]
                                  }
                                  onClick={() => handleSetCustomEnrollmentDate(e.id!)}
                                  className="px-2.5 py-1 rounded-lg bg-[#0056b3] text-white font-bold text-[11px] disabled:opacity-40 cursor-pointer"
                                >
                                  Set
                                </button>
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Admin: fix or remove a course / batch selection */}
                        {!String(e.id || '').startsWith('enr-angat-') && (
                          <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-50/60 border border-amber-200 rounded-xl px-3 py-2">
                            <p className="text-[11px] text-amber-900 font-medium">
                              Enrolled in the wrong course or batch? Move this student to the correct one or remove access.
                            </p>
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => openTransfer('course', e.courseId, e.courseName || e.courseId)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-bold text-[11px] cursor-pointer"
                              >
                                <ArrowRightLeft className="w-3.5 h-3.5" /> Change Course
                              </button>
                              <button
                                type="button"
                                onClick={() => openRemoveEnrollment('course', e.courseId, e.courseName || e.courseId)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold text-[11px] cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" /> Remove Access
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Enrolled Mock Test Series */}
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-400 mb-2">
                Enrolled Mock Test Series
              </h3>
              {seriesEnrollmentsOf(inspectingStudent.id).length === 0 ? (
                <p className="text-xs text-slate-500">No mock test series enrolled.</p>
              ) : (
                <div className="space-y-3">
                  {seriesEnrollmentsOf(inspectingStudent.id).map((se) => {
                    const validUntil = se.accessValidUntil ? new Date(se.accessValidUntil) : null;
                    const expired = validUntil ? validUntil.getTime() < currentTime : false;
                    return (
                      <div
                        key={se.seriesId}
                        className="p-4 rounded-2xl bg-orange-50/40 border border-orange-200/80 space-y-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-start gap-2">
                            <BookOpen className="w-4 h-4 text-[#ea580c] mt-0.5 shrink-0" />
                            <div>
                              <p className="font-extrabold text-slate-900 text-sm">{seriesNameOf(se.seriesId)}</p>
                              <p className="text-slate-500">
                                Enrolled on{' '}
                                {new Date(se.enrolledAt).toLocaleDateString('en-IN', {
                                  day: 'numeric',
                                  month: 'short',
                                  year: 'numeric',
                                })}
                              </p>
                            </div>
                          </div>
                          <span className={`font-bold ${expired ? 'text-red-600' : 'text-emerald-700'}`}>
                            {validUntil
                              ? `${expired ? 'Expired on' : 'Active till'} ${validUntil.toLocaleDateString('en-IN', {
                                  day: 'numeric',
                                  month: 'short',
                                  year: 'numeric',
                                })}`
                              : 'Active'}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-50/60 border border-amber-200 rounded-xl px-3 py-2">
                          <p className="text-[11px] text-amber-900 font-medium">
                            Enrolled in the wrong mock test series? Move this student to the correct one or remove access.
                          </p>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openTransfer('mock_series', se.seriesId, seriesNameOf(se.seriesId))}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-bold text-[11px] cursor-pointer"
                            >
                              <ArrowRightLeft className="w-3.5 h-3.5" /> Change Mock Series
                            </button>
                            <button
                              type="button"
                              onClick={() => openRemoveEnrollment('mock_series', se.seriesId, seriesNameOf(se.seriesId))}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold text-[11px] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Remove Access
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Mock Test Performance */}
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-400 mb-2">
                Mock Test Attempts & Scores
              </h3>
              {db.testAttempts.filter((a) => a.studentId === inspectingStudent.id).length === 0 ? (
                <p className="text-xs text-slate-500">No mock test attempts recorded yet.</p>
              ) : (
                <div className="space-y-2">
                  {db.testAttempts
                    .filter((a) => a.studentId === inspectingStudent.id)
                    .map((att) => (
                      <div
                        key={att.id}
                        className="p-3 rounded-2xl bg-blue-50/50 border border-blue-200/80 flex items-center justify-between gap-3 text-xs"
                      >
                        <div>
                          <p className="font-bold text-slate-900">{att.testTitle}</p>
                          <p className="text-slate-500 whitespace-nowrap">
                            Submitted: {att.submittedAt}
                          </p>
                        </div>
                        <div className="text-right whitespace-nowrap shrink-0">
                          <span className="font-extrabold text-[#0056b3] text-sm block">
                            Score: {att.score}/{att.totalMarks}
                          </span>
                          <span className="text-emerald-700 font-bold">
                            Accuracy: {att.accuracy}%
                          </span>
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </div>

            {/* Student Session & Database Removal Actions */}
            <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                id={`admin-force-signout-${inspectingStudent.id}`}
                disabled={forceSignoutBusy}
                onClick={() => handleForceSignout(inspectingStudent.id, inspectingStudent.name)}
                className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60"
              >
                <LogOut className="w-3.5 h-3.5 text-amber-600" />
                <span>{forceSignoutBusy ? 'Terminating…' : 'Force Sign Out Device'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const target = inspectingStudent;
                  setInspectingStudent(null);
                  setDeleteTarget(target);
                }}
                className="px-3.5 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-[#dc2626] font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" /> Remove Candidate & All Information
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== ADD / EDIT STUDENT MODAL ==================== */}
      {editingStudent && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/65 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveStudentForm}
            className="bg-white rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl border border-slate-200"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-lg font-extrabold text-[#0a0e2a]">
                {isNewStudent ? 'Add New Student' : 'Edit Student Profile'}
              </h3>
              <button
                type="button"
                onClick={() => setEditingStudent(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={editingStudent.name}
                  onChange={(e) => setEditingStudent({ ...editingStudent, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Email *</label>
                <input
                  type="email"
                  required
                  value={editingStudent.email}
                  onChange={(e) => setEditingStudent({ ...editingStudent, email: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Phone (10-Digit Mobile) *</label>
                <input
                  type="tel"
                  required
                  placeholder="+91 9876543210"
                  value={editingStudent.phone}
                  onChange={(e) => setEditingStudent({ ...editingStudent, phone: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Guardian Name *</label>
                <input
                  type="text"
                  required
                  value={editingStudent.guardianName}
                  onChange={(e) =>
                    setEditingStudent({ ...editingStudent, guardianName: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Qualification *</label>
                <input
                  type="text"
                  required
                  value={editingStudent.qualification}
                  onChange={(e) =>
                    setEditingStudent({ ...editingStudent, qualification: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Target Exam *</label>
                <input
                  type="text"
                  required
                  value={editingStudent.targetExam}
                  onChange={(e) =>
                    setEditingStudent({ ...editingStudent, targetExam: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Present Address *</label>
                <input
                  type="text"
                  required
                  value={editingStudent.address}
                  onChange={(e) =>
                    setEditingStudent({ ...editingStudent, address: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="font-bold text-slate-700 block mb-1">Permanent Address</label>
                <input
                  type="text"
                  value={editingStudent.permanentAddress || ''}
                  onChange={(e) =>
                    setEditingStudent({ ...editingStudent, permanentAddress: e.target.value })
                  }
                  placeholder="Leave empty if same as present"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>

              <div className="sm:col-span-2 bg-blue-50/50 p-3 rounded-2xl border border-blue-100">
                <label className="font-bold text-slate-800 block mb-1">
                  Candidate Login Password {isNewStudent ? '(Optional - auto-generated if left blank)' : '(Change Password)'}
                </label>
                <div className="relative">
                  <input
                    type={editShowPw ? 'text' : 'password'}
                    value={editingStudent.password || ''}
                    onChange={(e) =>
                      setEditingStudent({ ...editingStudent, password: e.target.value })
                    }
                    placeholder={isNewStudent ? 'Enter custom initial password or leave blank' : 'Enter new password'}
                    className="w-full px-3 py-2 pr-10 rounded-xl border border-slate-200 font-mono text-xs bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => setEditShowPw(!editShowPw)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {editShowPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  Admins can view and manage this login password anytime directly from the student table.
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingStudent(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-[#0056b3] text-white text-xs font-bold cursor-pointer"
              >
                Save Student
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== SET / RESET PASSWORD MODAL ==================== */}
      {resetPwTarget && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-900/65 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSetPassword}
            className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-blue-50 text-[#0056b3]">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-[#0a0e2a]">Set Candidate Login Password</h3>
                  <p className="text-xs text-slate-500">
                    {resetPwTarget.name} ({resetPwTarget.studentCode})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setResetPwTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <label className="font-bold text-slate-700 block">
                New Login Password (Minimum 6 characters) *
              </label>
              <input
                type="text"
                required
                minLength={6}
                value={newPwInput}
                onChange={(e) => setNewPwInput(e.target.value)}
                placeholder="Enter password..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#0056b3]"
              />
              <p className="text-[11px] text-slate-500">
                This password will be updated directly in Supabase Authentication and stored in the student profile so admins can view it anytime.
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={resetPwBusy}
                onClick={() => setResetPwTarget(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={resetPwBusy}
                className="px-5 py-2 rounded-xl bg-[#0056b3] hover:bg-[#1e3a8a] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {resetPwBusy ? 'Updating…' : 'Save Password'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        isOpen={!!deleteTarget}
        title="Delete Student Record?"
        message={`Are you sure you want to permanently remove ${deleteTarget?.name} (${deleteTarget?.studentCode}) from C.G.A records?`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) deleteStudent(deleteTarget.id);
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
