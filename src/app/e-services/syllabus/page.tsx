'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  FileText,
  ExternalLink,
  Home,
  Search,
  Layers,
  Lock,
  Calendar,
} from 'lucide-react';
import { PublicHeader } from '@/components/layout/PublicHeader';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { useCga } from '@/context/CgaContext';
import { EServiceItem } from '@/data/initialSeedData';

export default function EServicesSyllabusPage() {
  const { db } = useCga();
  const [searchQuery, setSearchQuery] = useState('');

  const allItems: EServiceItem[] = Array.isArray(db.siteContent.eServicesItems)
    ? db.siteContent.eServicesItems
    : [];

  const syllabusItems = allItems
    .filter((item) => item.category === 'syllabus')
    .filter((item) =>
      searchQuery.trim()
        ? item.name.toLowerCase().includes(searchQuery.trim().toLowerCase())
        : true
    );

  const handleOpenFolder = (link?: string) => {
    const cleanLink = (link || '').trim();
    if (!cleanLink) return;
    window.open(cleanLink, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <PublicHeader />

      <main className="flex-1">
        {/* Page Header Banner */}
        <section className="cga-gradient-hero text-white py-10 sm:py-12 border-b border-slate-800">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-3">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-400 text-slate-950 text-xs font-black uppercase tracking-wider">
              <Layers className="w-3.5 h-3.5" /> E-Services • Subsection 01
            </span>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-black tracking-tight text-white">
              Official Examination Syllabus
            </h1>
            <p className="text-xs sm:text-sm text-blue-100 max-w-2xl mx-auto">
              Browse the list of official examination syllabus folders posted by Career Guidance Academy. Click &quot;View Syllabus&quot; to open the syllabus folder.
            </p>

            {/* Quick Subsection Switcher */}
            <div className="pt-3 flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/e-services/syllabus"
                className="px-4 py-2 bg-[#0056b3] border border-blue-400 text-white font-extrabold text-xs inline-flex items-center gap-1.5 shadow-sm"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>1. Syllabus</span>
              </Link>
              <Link
                href="/e-services/pyqs"
                className="px-4 py-2 bg-white/10 hover:bg-white/20 border border-white/25 text-white font-bold text-xs inline-flex items-center gap-1.5 transition-all"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>2. PYQs</span>
              </Link>
            </div>
          </div>
        </section>

        {/* Syllabus Directory Section */}
        <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-6">
          {/* Search & Count Bar */}
          <div className="bg-white border-2 border-slate-200 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-2xs">
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-[#0a0e2a] flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-[#0056b3]" />
                <span>Published Syllabus List</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Showing {syllabusItems.length} {syllabusItems.length === 1 ? 'syllabus entry' : 'syllabus entries'}
              </p>
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search syllabus by exam name..."
                className="w-full pl-9 pr-3.5 py-2 border border-slate-200 bg-slate-50 focus:bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0056b3]"
              />
            </div>
          </div>

          {/* Syllabus List */}
          {syllabusItems.length === 0 ? (
            <div className="bg-white border-2 border-slate-200 p-10 sm:p-14 text-center space-y-3 shadow-2xs">
              <div className="w-14 h-14 bg-blue-50 text-[#0056b3] border border-blue-200 flex items-center justify-center mx-auto">
                <BookOpen className="w-7 h-7" />
              </div>
              <h3 className="text-lg font-black text-[#0a0e2a]">
                {searchQuery.trim()
                  ? 'No Matching Syllabus Found'
                  : 'No Syllabus Posted Yet'}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto">
                {searchQuery.trim()
                  ? 'Try clearing your search filter to view all available syllabus entries.'
                  : 'Our academic team will publish official examination syllabus folders here shortly.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3.5">
              {syllabusItems.map((item, idx) => {
                const hasLink = Boolean(item.link && item.link.trim().length > 0);
                const formattedDate = item.createdAt
                  ? new Date(item.createdAt).toLocaleDateString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                    })
                  : '';

                return (
                  <div
                    key={item.id || idx}
                    className="bg-white border-2 border-slate-200 hover:border-[#0056b3] p-5 shadow-2xs transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="flex items-start gap-3.5 min-w-0">
                      <div className="w-10 h-10 bg-blue-50 border border-blue-200 text-[#0056b3] font-black text-xs flex items-center justify-center shrink-0">
                        {String(idx + 1).padStart(2, '0')}
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2 py-0.5 bg-blue-50 text-[#0056b3] border border-blue-200 text-[10px] font-extrabold uppercase tracking-wider">
                            Syllabus
                          </span>
                          {formattedDate && (
                            <span className="text-[11px] font-semibold text-slate-400 inline-flex items-center gap-1">
                              <Calendar className="w-3 h-3" />
                              {formattedDate}
                            </span>
                          )}
                        </div>
                        <h3 className="text-sm sm:text-base font-extrabold text-[#0a0e2a] break-words">
                          {item.name}
                        </h3>
                      </div>
                    </div>

                    {/* Hidden Link Button: Enabled only if admin posted a link, otherwise disabled */}
                    <div className="shrink-0 flex items-center">
                      <button
                        type="button"
                        disabled={!hasLink}
                        onClick={() => handleOpenFolder(item.link)}
                        className={`w-full sm:w-auto px-5 py-2.5 text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-all ${
                          hasLink
                            ? 'bg-[#0056b3] hover:bg-[#1e3a8a] text-white shadow-xs cursor-pointer'
                            : 'bg-slate-200 text-slate-500 border border-slate-300 cursor-not-allowed opacity-75'
                        }`}
                      >
                        {hasLink ? (
                          <>
                            <span>View Syllabus</span>
                            <ExternalLink className="w-4 h-4" />
                          </>
                        ) : (
                          <>
                            <Lock className="w-3.5 h-3.5" />
                            <span>View Syllabus</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Bottom Navigation Bar */}
          <div className="bg-white border-2 border-slate-200 p-5 sm:p-6 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-2xs">
            <div className="text-center sm:text-left">
              <h3 className="text-sm sm:text-base font-extrabold text-[#0a0e2a]">
                Looking for Previous Year Question Papers?
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                Switch to the PYQs subsection or return to the main portal page.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/"
                className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 font-bold text-xs inline-flex items-center gap-1.5 transition-all"
              >
                <Home className="w-3.5 h-3.5 text-[#0056b3]" />
                <span>Back to Main Portal</span>
              </Link>
              <Link
                href="/e-services/pyqs"
                className="px-5 py-2.5 bg-[#ea580c] hover:bg-orange-600 text-white font-bold text-xs inline-flex items-center gap-1.5 shadow-xs transition-all"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Explore PYQs</span>
              </Link>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
