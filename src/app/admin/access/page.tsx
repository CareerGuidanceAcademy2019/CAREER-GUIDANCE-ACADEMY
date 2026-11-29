'use client';

import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  UserPlus,
  Trash2,
  AlertCircle,
  CheckCircle2,
  HelpCircle,
  Mail,
  Phone,
  RefreshCw,
  Clock,
  Lock,
  Eye,
  EyeOff,
  User,
  Crown,
  Briefcase,
} from 'lucide-react';
import { useCga } from '@/context/CgaContext';
import {
  cgaService,
  type AllowlistEntry,
  type AdminAccessEntry,
} from '@/services/cgaService';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { parseIdentifier, isEmail } from '@/lib/names';

export default function AdminAccessPage() {
  const { showToast, session } = useCga();
  const [admins, setAdmins] = useState<AdminAccessEntry[]>([]);
  const [facultyEntries, setFacultyEntries] = useState<AllowlistEntry[]>([]);
  const [callerIsDirector, setCallerIsDirector] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [deleteAdminTarget, setDeleteAdminTarget] = useState<AdminAccessEntry | null>(null);
  const [deleteFacultyTarget, setDeleteFacultyTarget] = useState<AllowlistEntry | null>(null);

  // Role selector for adding new user
  const [role, setRole] = useState<'admin' | 'faculty'>('admin');

  // New Admin fields (Name, Email, Password)
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [showAdminPw, setShowAdminPw] = useState(false);

  // New Faculty pre-approval fields (Email/Phone, Note)
  const [facultyIdentifier, setFacultyIdentifier] = useState('');
  const [facultyNote, setFacultyNote] = useState('');

  const [error, setError] = useState('');
  const [successBanner, setSuccessBanner] = useState('');

  const isCurrentUserDirector =
    callerIsDirector ||
    session?.email?.toLowerCase() === 'angatsaha825@gmail.com' ||
    session?.email?.toLowerCase() === 'careerguidanceacademy2019@gmail.com';

  const load = async () => {
    setLoading(true);
    const data = await cgaService.listAdminAccess();
    setCallerIsDirector(data.callerIsDirector);
    setAdmins(data.admins);
    setFacultyEntries(data.facultyAllowlist);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessBanner('');

    if (role === 'admin') {
      const cleanName = adminName.trim();
      const cleanEmail = adminEmail.trim().toLowerCase();
      const cleanPw = adminPassword.trim();

      if (cleanName.length < 2) {
        setError('Please enter the new administrator name (minimum 2 characters).');
        return;
      }
      if (!isEmail(cleanEmail)) {
        setError('Please enter a valid email address for the new administrator.');
        return;
      }
      if (cleanPw.length < 8) {
        setError('Please enter a password of at least 8 characters for the new administrator.');
        return;
      }

      setBusy(true);
      const res = await cgaService.createAdminAccess({
        name: cleanName,
        email: cleanEmail,
        password: cleanPw,
      });
      setBusy(false);

      if (!res.success) {
        setError(res.error || 'Could not add administrator.');
        return;
      }

      const msg =
        res.message ||
        `Administrator account created for ${cleanName}. A verification OTP has been sent to ${cleanEmail}. After verifying by OTP on the Login page, they can log in as Admin.`;
      setSuccessBanner(msg);
      showToast('Admin Added & Verification OTP Sent', msg, 'success');
      setAdminName('');
      setAdminEmail('');
      setAdminPassword('');
      load();
      return;
    }

    // Faculty pre-approval flow
    const parsed = parseIdentifier(facultyIdentifier);
    if (!parsed) {
      setError('Enter a valid email address or 10-digit mobile number for faculty pre-approval.');
      return;
    }

    setBusy(true);
    const res = await cgaService.addAllowlist(parsed.value, 'faculty', facultyNote);
    setBusy(false);

    if (!res.success) {
      setError(res.error || 'Failed to add faculty entry.');
      return;
    }

    showToast('Faculty Pre-Approved', `${parsed.value} added to Faculty access list.`, 'success');
    setFacultyIdentifier('');
    setFacultyNote('');
    load();
  };

  const handleDeleteAdmin = async () => {
    if (!deleteAdminTarget) return;
    setBusy(true);
    const res = await cgaService.removeAdminAccess({
      profileId: deleteAdminTarget.profileId,
      allowlistId: deleteAdminTarget.allowlistId,
      email: deleteAdminTarget.email || undefined,
    });
    setBusy(false);
    setDeleteAdminTarget(null);

    if (!res.success) {
      showToast('Error', res.error || 'Could not disable administrator access.', 'error');
      return;
    }

    showToast(
      'Administrator Disabled',
      `Admin access for ${deleteAdminTarget.name} has been removed and disabled.`,
      'info'
    );
    load();
  };

  const handleDeleteFaculty = async () => {
    if (!deleteFacultyTarget) return;
    setBusy(true);
    const res = await cgaService.removeAllowlist(deleteFacultyTarget.id);
    setBusy(false);
    setDeleteFacultyTarget(null);

    if (!res.success) {
      showToast('Error', res.error || 'Could not remove faculty entry.', 'error');
      return;
    }

    showToast('Removed', 'Faculty access entry removed successfully.', 'info');
    load();
  };

  return (
    <div className="space-y-8">
      {/* Page Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#0a0e2a] flex items-center gap-2">
            <ShieldCheck className="w-7 h-7 text-[#0056b3]" /> Administrator &amp; Faculty Access Control
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Add new administrators with Name, Email, and Password (verified via Email OTP) or pre-approve Faculty accounts.
          </p>
        </div>

        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer self-start"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {/* How it works info card */}
      <div className="bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200 rounded-3xl p-6 text-xs text-slate-700 space-y-2">
        <div className="flex items-center gap-2 font-extrabold text-[#0056b3] text-sm">
          <HelpCircle className="w-4 h-4" /> How Administrator &amp; Director Access Works
        </div>
        <p className="leading-relaxed">
          <strong>1. Add a New Administrator:</strong> Fill in the new admin&apos;s <strong>Full Name</strong>, <strong>Email Address</strong>, and <strong>Password</strong> below.
        </p>
        <p className="leading-relaxed">
          <strong>2. Email OTP Verification:</strong> An email verification OTP is automatically sent to their email ID. Once they verify their email by OTP on the <strong>Admin Login</strong> tab, they can sign in with the email and password you assigned.
        </p>
        <p className="leading-relaxed">
          <strong>3. Directors &amp; Office Help Positions:</strong> Only the two Institute Directors (<strong>Angat Saha</strong> and <strong>S.Banik</strong>) hold the <strong>Director</strong> position and have exclusive control to delete/disable any verified admin&apos;s access. All other administrators are assigned the <strong>Office Help</strong> position.
        </p>
      </div>

      {/* Add New Admin / Faculty Form */}
      <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-base font-extrabold text-[#0a0e2a] flex items-center gap-2">
            <UserPlus className="w-5 h-5 text-[#ea580c]" />
            {role === 'admin' ? 'Add New Administrator for Admin Access' : 'Pre-Approve Faculty Member'}
          </h2>

          <div className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200 self-start">
            <button
              type="button"
              onClick={() => {
                setRole('admin');
                setError('');
                setSuccessBanner('');
              }}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-extrabold transition-all cursor-pointer ${
                role === 'admin' ? 'bg-[#0a0e2a] text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Add New Admin
            </button>
            <button
              type="button"
              onClick={() => {
                setRole('faculty');
                setError('');
                setSuccessBanner('');
              }}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-extrabold transition-all cursor-pointer ${
                role === 'faculty' ? 'bg-[#ea580c] text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Pre-Approve Faculty
            </button>
          </div>
        </div>

        <form onSubmit={handleAdd} className="space-y-4" noValidate>
          {error && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2.5 text-xs font-semibold text-[#dc2626]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-px" />
              <span>{error}</span>
            </div>
          )}

          {successBanner && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-2.5 text-xs font-semibold text-emerald-900">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-px text-emerald-600" />
              <span>{successBanner}</span>
            </div>
          )}

          {role === 'admin' ? (
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              <div className="sm:col-span-4">
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Admin Full Name <span className="text-[#dc2626]">*</span>
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={adminName}
                    onChange={(e) => setAdminName(e.target.value)}
                    placeholder="e.g., Rahul Sharma"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0056b3]"
                  />
                </div>
              </div>

              <div className="sm:col-span-4">
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Email Address <span className="text-[#dc2626]">*</span>
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    placeholder="e.g., admin@gmail.com"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0056b3]"
                  />
                </div>
              </div>

              <div className="sm:col-span-4">
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Login Password <span className="text-[#dc2626]">*</span>
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showAdminPw ? 'text' : 'password'}
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="Min. 8 characters"
                    className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0056b3]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAdminPw((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label={showAdminPw ? 'Hide password' : 'Show password'}
                  >
                    {showAdminPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              <div className="sm:col-span-6">
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Faculty Email Address or 10-digit Mobile Number <span className="text-[#dc2626]">*</span>
                </label>
                <input
                  type="text"
                  value={facultyIdentifier}
                  onChange={(e) => setFacultyIdentifier(e.target.value)}
                  placeholder="e.g., faculty@gmail.com or 98XXXXXXXX"
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0056b3]"
                />
              </div>

              <div className="sm:col-span-6">
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Internal Note <span className="text-slate-400 font-normal">(optional)</span>
                </label>
                <input
                  type="text"
                  value={facultyNote}
                  onChange={(e) => setFacultyNote(e.target.value)}
                  placeholder="e.g., Senior Mathematics Faculty"
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0056b3]"
                />
              </div>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <p className="text-[11px] text-slate-500">
              {role === 'admin'
                ? 'New admins are added in the Office Help position and will receive an OTP verification email before first login.'
                : 'Pre-approved faculty members are automatically activated when they register on the Faculty portal.'}
            </p>
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2.5 rounded-xl bg-[#0056b3] hover:bg-[#1e3a8a] text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-60 shrink-0"
            >
              {busy
                ? 'Processing…'
                : role === 'admin'
                ? 'Add Admin & Send Verification OTP'
                : 'Add Faculty to Access List'}
            </button>
          </div>
        </form>
      </div>

      {/* Administrators List Table */}
      <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="p-6 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold text-[#0a0e2a] flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#0056b3]" /> Authorised Administrators List ({admins.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Displays administrator names and positions. Admins can edit their display name anytime from their Admin Profile.
            </p>
          </div>
          {isCurrentUserDirector && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-extrabold self-start sm:self-auto">
              <Crown className="w-3.5 h-3.5 text-amber-600" /> Director Delete Controls Active
            </span>
          )}
        </div>

        {loading ? (
          <div className="text-center py-12 p-8 text-slate-500 text-xs">
            Loading administrator list…
          </div>
        ) : admins.length === 0 ? (
          <div className="text-center py-12 p-8 text-slate-500 text-sm">
            No administrators found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 uppercase tracking-wider font-bold">
                <tr>
                  <th className="py-3.5 px-6">Administrator Name</th>
                  <th className="py-3.5 px-6">Position</th>
                  <th className="py-3.5 px-6">Verification Status</th>
                  <th className="py-3.5 px-6">Added On</th>
                  {isCurrentUserDirector && (
                    <th className="py-3.5 px-6 text-right">Director Control</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {admins.map((adm) => (
                  <tr key={adm.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-4 px-6">
                      <div className="flex items-center gap-2.5">
                        <div
                          className={`w-8 h-8 rounded-xl flex items-center justify-center font-extrabold text-xs shrink-0 ${
                            adm.isDirector
                              ? 'bg-[#0a0e2a] text-amber-300'
                              : 'bg-blue-50 text-[#0056b3] border border-blue-100'
                          }`}
                        >
                          {adm.isDirector ? <Crown className="w-4 h-4" /> : <User className="w-4 h-4" />}
                        </div>
                        <div>
                          <p className="font-extrabold text-slate-900 text-sm">{adm.name}</p>
                          {isCurrentUserDirector && adm.email && (
                            <p className="text-[11px] text-slate-400 font-medium">{adm.email}</p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-4 px-6">
                      {adm.isDirector ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0a0e2a] text-amber-300 font-extrabold text-[11px] shadow-2xs">
                          <Crown className="w-3 h-3" /> Director
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 text-[#0056b3] border border-blue-200 font-bold text-[11px]">
                          <Briefcase className="w-3 h-3" /> Office Help
                        </span>
                      )}
                    </td>
                    <td className="py-4 px-6">
                      {adm.emailVerified ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold text-[11px]">
                          <CheckCircle2 className="w-3 h-3" /> Verified &amp; Active
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-bold text-[11px]">
                          <Clock className="w-3 h-3" /> Pending OTP Verification
                        </span>
                      )}
                    </td>
                    <td className="py-4 px-6 text-slate-500">{adm.createdAt}</td>
                    {isCurrentUserDirector && (
                      <td className="py-4 px-6 text-right">
                        {adm.isDirector ? (
                          <span className="text-[11px] font-bold text-slate-400">Protected Director</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setDeleteAdminTarget(adm)}
                            disabled={busy}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 font-bold text-xs transition-colors cursor-pointer disabled:opacity-50"
                            title="Delete admin details & disable admin access"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Disable Access
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Pre-Approved Faculty Access List */}
      {facultyEntries.length > 0 && (
        <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-xs">
          <div className="p-6 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-base font-extrabold text-[#0a0e2a]">
              Pre-Approved Faculty Access List ({facultyEntries.length})
            </h2>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 uppercase tracking-wider font-bold">
                <tr>
                  <th className="py-3 px-6">Faculty Identifier</th>
                  <th className="py-3 px-6">Role</th>
                  <th className="py-3 px-6">Note</th>
                  <th className="py-3 px-6">Added On</th>
                  <th className="py-3 px-6 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {facultyEntries.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-4 px-6 font-bold text-slate-900 flex items-center gap-2">
                      {isEmail(entry.identifier) ? (
                        <Mail className="w-4 h-4 text-slate-400" />
                      ) : (
                        <Phone className="w-4 h-4 text-slate-400" />
                      )}
                      <span>{entry.identifier}</span>
                    </td>
                    <td className="py-4 px-6">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-orange-50 text-[#ea580c] border border-orange-200 font-bold text-[11px]">
                        Faculty (Pre-Approved)
                      </span>
                    </td>
                    <td className="py-4 px-6 text-slate-500">{entry.note || '—'}</td>
                    <td className="py-4 px-6 text-slate-400">{entry.createdAt}</td>
                    <td className="py-4 px-6 text-right">
                      <button
                        type="button"
                        onClick={() => setDeleteFacultyTarget(entry)}
                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                        title="Remove Faculty Pre-Approval"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Confirm Delete Admin Dialog (Directors Only) */}
      <ConfirmDialog
        isOpen={!!deleteAdminTarget}
        title="Disable & Remove Administrator Access"
        message={`Are you sure you want to delete administrator details for "${deleteAdminTarget?.name}" (${deleteAdminTarget?.position})? Their administrator access will be permanently disabled immediately.`}
        confirmLabel="Delete & Disable Admin"
        onConfirm={handleDeleteAdmin}
        onCancel={() => setDeleteAdminTarget(null)}
      />

      {/* Confirm Delete Faculty Dialog */}
      <ConfirmDialog
        isOpen={!!deleteFacultyTarget}
        title="Remove Pre-Approved Faculty"
        message={`Are you sure you want to remove ${deleteFacultyTarget?.identifier} from the faculty pre-approval list?`}
        confirmLabel="Remove"
        onConfirm={handleDeleteFaculty}
        onCancel={() => setDeleteFacultyTarget(null)}
      />
    </div>
  );
}
