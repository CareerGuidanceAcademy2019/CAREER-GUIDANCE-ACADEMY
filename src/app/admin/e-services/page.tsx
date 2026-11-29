'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Layers,
  BookOpen,
  FileText,
  Plus,
  Trash2,
  Edit3,
  Link2,
  ExternalLink,
  CheckCircle2,
  Lock,
  EyeOff,
  Calendar,
} from 'lucide-react';
import { useCga } from '@/context/CgaContext';
import { EServiceCategory, EServiceItem, SiteContent } from '@/data/initialSeedData';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';

export default function AdminEServicesPage() {
  const { db, updateSiteContent, showToast } = useCga();
  const [activeTab, setActiveTab] = useState<'all' | EServiceCategory>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [category, setCategory] = useState<EServiceCategory>('syllabus');
  const [name, setName] = useState('');
  const [link, setLink] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<EServiceItem | null>(null);

  const items: EServiceItem[] = Array.isArray(db.siteContent.eServicesItems)
    ? db.siteContent.eServicesItems
    : [];

  const syllabusCount = items.filter((i) => i.category === 'syllabus').length;
  const pyqsCount = items.filter((i) => i.category === 'pyqs').length;

  const filteredItems = items.filter((i) =>
    activeTab === 'all' ? true : i.category === activeTab
  );

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setLink('');
  };

  const normalizeFolderUrl = (raw: string): string => {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    if (!/^(https?:\/\/|\/)/i.test(trimmed)) {
      return `https://${trimmed}`;
    }
    return trimmed;
  };

  const handlePublishOrUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      showToast('Name Required', 'Please enter the Syllabus or PYQ folder name.', 'error');
      return;
    }

    const cleanLink = normalizeFolderUrl(link);
    const nowIso = new Date().toISOString();

    let nextItems: EServiceItem[];
    if (editingId) {
      nextItems = items.map((item) =>
        item.id === editingId
          ? {
              ...item,
              category,
              name: name.trim(),
              link: cleanLink || undefined,
              updatedAt: nowIso,
            }
          : item
      );
    } else {
      const newItem: EServiceItem = {
        id: `eservice-${Date.now()}`,
        category,
        name: name.trim(),
        link: cleanLink || undefined,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      nextItems = [newItem, ...items];
    }

    setIsSaving(true);
    const updatedContent: SiteContent = {
      ...db.siteContent,
      eServicesItems: nextItems,
    };
    const ok = await updateSiteContent(updatedContent);
    setIsSaving(false);

    if (ok) {
      const label = category === 'syllabus' ? 'Syllabus' : 'PYQ';
      showToast(
        editingId ? `${label} Updated` : `${label} Published`,
        cleanLink
          ? `"${name.trim()}" is live with the hidden folder link enabled on the View ${label} button.`
          : `"${name.trim()}" is published without a link (View ${label} button will remain disabled until a link is added).`,
        'success'
      );
      resetForm();
    }
  };

  const handleEdit = (item: EServiceItem) => {
    setEditingId(item.id);
    setCategory(item.category);
    setName(item.name);
    setLink(item.link || '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const nextItems = items.filter((item) => item.id !== deleteTarget.id);
    setIsSaving(true);
    const updatedContent: SiteContent = {
      ...db.siteContent,
      eServicesItems: nextItems,
    };
    const ok = await updateSiteContent(updatedContent);
    setIsSaving(false);
    if (ok) {
      if (editingId === deleteTarget.id) resetForm();
      setDeleteTarget(null);
      showToast('Entry Deleted', 'The E-Services item has been removed.', 'info');
    }
  };

  return (
    <div className="space-y-8 text-xs">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-blue-50 text-[#0056b3] border border-blue-200 text-[11px] font-extrabold uppercase tracking-wider mb-1.5">
            <Layers className="w-3.5 h-3.5" /> E-Services Portal Management
          </span>
          <h1 className="text-2xl font-extrabold text-[#0a0e2a]">
            E-Services: Syllabus &amp; PYQs Manager
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1 max-w-3xl">
            Post and manage official Examination Syllabus and Previous Year Question Papers (PYQs). After publishing, the folder link is hidden from public display and is accessible only via the <strong>View Syllabus</strong> or <strong>View PYQ</strong> button (enabled when a link is provided, disabled if left blank).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0 self-start">
          <Link
            href="/e-services/syllabus"
            target="_blank"
            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs inline-flex items-center gap-1.5"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#0056b3]" />
            <span>Preview Syllabus Page</span>
            <ExternalLink className="w-3 h-3 text-slate-400" />
          </Link>
          <Link
            href="/e-services/pyqs"
            target="_blank"
            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs inline-flex items-center gap-1.5"
          >
            <FileText className="w-3.5 h-3.5 text-[#ea580c]" />
            <span>Preview PYQs Page</span>
            <ExternalLink className="w-3 h-3 text-slate-400" />
          </Link>
        </div>
      </div>

      {/* Post / Edit Form */}
      <form
        onSubmit={handlePublishOrUpdate}
        className="bg-white rounded-2xl border-2 border-[#0056b3]/25 p-6 shadow-xs space-y-5"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-[#0056b3] flex items-center justify-center font-bold">
              <Plus className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-[#0a0e2a]">
                {editingId ? 'Edit E-Services Entry' : 'Publish New Syllabus or PYQ'}
              </h2>
              <p className="text-[11px] text-slate-500">
                Enter the folder name and optional folder link. The raw link will remain hidden after publishing.
              </p>
            </div>
          </div>

          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
            >
              Cancel Edit
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
          {/* Subsection Selection */}
          <div className="sm:col-span-3">
            <label className="font-bold text-slate-700 block mb-1">
              Select Subsection *
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as EServiceCategory)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0056b3]"
            >
              <option value="syllabus">1. Syllabus</option>
              <option value="pyqs">2. PYQs</option>
            </select>
          </div>

          {/* Folder / Exam Name */}
          <div className="sm:col-span-9">
            <label className="font-bold text-slate-700 block mb-1">
              {category === 'syllabus' ? 'Syllabus Name / Title *' : 'PYQ Name / Title *'}
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={
                category === 'syllabus'
                  ? 'e.g. Tripura TET Paper-I & Paper-II Official Syllabus 2026'
                  : 'e.g. Tripura TET & STGT Previous Year Question Papers (2016–2025)'
              }
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0056b3]"
            />
          </div>

          {/* Folder Link (Optional — Hidden after publish) */}
          <div className="sm:col-span-12">
            <label className="font-bold text-slate-700 flex items-center gap-1.5 mb-1">
              <Link2 className="w-3.5 h-3.5 text-[#0056b3]" />
              <span>
                Folder Link (Optional — Hidden after publish; enables &quot;
                {category === 'syllabus' ? 'View Syllabus' : 'View PYQ'}&quot; button when provided)
              </span>
            </label>
            <input
              type="text"
              value={link}
              onChange={(e) => setLink(e.target.value)}
              placeholder="Paste Google Drive folder link or document URL (leave blank to keep the View button disabled)..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0056b3]"
            />
            <p className="text-[11px] text-slate-500 mt-1.5 flex items-center gap-1.5">
              <EyeOff className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>
                Note: The link URL is automatically hidden after you publish it. If you provide a link, the{' '}
                <strong>{category === 'syllabus' ? 'View Syllabus' : 'View PYQ'}</strong> button will be enabled; if left empty, the button will stay disabled.
              </span>
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0056b3] hover:bg-[#1e3a8a] text-white font-extrabold text-xs shadow-xs cursor-pointer transition-all disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            <span>
              {isSaving
                ? 'Publishing...'
                : editingId
                ? `Update ${category === 'syllabus' ? 'Syllabus' : 'PYQ'}`
                : `Publish ${category === 'syllabus' ? 'Syllabus' : 'PYQ'}`}
            </span>
          </button>
        </div>
      </form>

      {/* Filter Tabs & List of Published Items */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-2xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-extrabold text-[#0a0e2a]">
              Published E-Services Directory ({items.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              All posted links are masked from display and connected directly to the View button.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('all')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer transition-all ${
                activeTab === 'all'
                  ? 'bg-[#0a0e2a] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              All ({items.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('syllabus')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer transition-all inline-flex items-center gap-1.5 ${
                activeTab === 'syllabus'
                  ? 'bg-[#0056b3] text-white'
                  : 'bg-blue-50 text-[#0056b3] hover:bg-blue-100'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>1. Syllabus ({syllabusCount})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('pyqs')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer transition-all inline-flex items-center gap-1.5 ${
                activeTab === 'pyqs'
                  ? 'bg-[#ea580c] text-white'
                  : 'bg-orange-50 text-[#ea580c] hover:bg-orange-100'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>2. PYQs ({pyqsCount})</span>
            </button>
          </div>
        </div>

        {filteredItems.length === 0 ? (
          <div className="p-10 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center space-y-2">
            <p className="text-sm font-bold text-slate-700">
              No entries published in this view yet.
            </p>
            <p className="text-xs text-slate-500">
              Use the form above to publish a Syllabus or PYQ entry.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredItems.map((item) => {
              const hasLink = Boolean(item.link && item.link.trim().length > 0);
              const isSyllabus = item.category === 'syllabus';
              const viewButtonLabel = isSyllabus ? 'View Syllabus' : 'View PYQ';
              const formattedDate = item.createdAt
                ? new Date(item.createdAt).toLocaleDateString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  })
                : '';

              return (
                <div
                  key={item.id}
                  className="p-4 rounded-xl border border-slate-200 bg-white hover:border-slate-300 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-all"
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2.5 py-0.5 rounded text-[10px] font-extrabold uppercase tracking-wider border ${
                          isSyllabus
                            ? 'bg-blue-50 text-[#0056b3] border-blue-200'
                            : 'bg-orange-50 text-[#ea580c] border-orange-200'
                        }`}
                      >
                        {isSyllabus ? '1. Syllabus' : '2. PYQs'}
                      </span>

                      {hasLink ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Hidden Link Attached ({viewButtonLabel} Enabled)</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 text-[10px] font-bold">
                          <Lock className="w-3 h-3" />
                          <span>No Link Attached ({viewButtonLabel} Disabled)</span>
                        </span>
                      )}

                      {formattedDate && (
                        <span className="text-[11px] text-slate-400 font-semibold inline-flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          {formattedDate}
                        </span>
                      )}
                    </div>

                    <h3 className="text-sm font-extrabold text-[#0a0e2a] break-words">
                      {item.name}
                    </h3>
                  </div>

                  {/* Action Buttons: View Syllabus / View PYQ (Hidden Link Button), Edit, Delete */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={!hasLink}
                      onClick={() => {
                        if (hasLink && item.link) {
                          window.open(item.link, '_blank', 'noopener,noreferrer');
                        }
                      }}
                      className={`px-3.5 py-2 rounded-lg text-xs font-extrabold inline-flex items-center gap-1.5 transition-all ${
                        hasLink
                          ? isSyllabus
                            ? 'bg-[#0056b3] hover:bg-[#1e3a8a] text-white cursor-pointer'
                            : 'bg-[#ea580c] hover:bg-orange-600 text-white cursor-pointer'
                          : 'bg-slate-200 text-slate-500 border border-slate-300 cursor-not-allowed opacity-75'
                      }`}
                    >
                      {hasLink ? (
                        <>
                          <span>{viewButtonLabel}</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </>
                      ) : (
                        <>
                          <Lock className="w-3.5 h-3.5" />
                          <span>{viewButtonLabel}</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleEdit(item)}
                      className="px-3 py-2 rounded-lg border border-blue-200 bg-blue-50/70 hover:bg-blue-100 text-[#0056b3] font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setDeleteTarget(item)}
                      className="p-2 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                      title="Delete entry"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <ConfirmDialog
        isOpen={!!deleteTarget}
        title="Delete E-Services Entry?"
        message={`Are you sure you want to permanently delete "${deleteTarget?.name}"?`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
