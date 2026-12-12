'use client';

import React, { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  GraduationCap,
  MapPin,
  Phone,
  ShieldCheck,
  Star,
  Trophy,
  Users,
  FileCheck,
  Bell,
  Plus,
  Trash2,
  AlertCircle,
  Calendar,
  Shield,
  X,
  Camera,
  Upload,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Edit3,
  FolderOpen,
  FileText,
  Layers,
} from 'lucide-react';
import { PublicHeader } from '@/components/layout/PublicHeader';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { CourseCard } from '@/components/public/CourseCard';
import { PublicOfferingsCatalog } from '@/components/public/PublicOfferingsCatalog';
import { useCga } from '@/context/CgaContext';
import { CustomAcademicEmblemSvg, CustomArrowRightSvg } from '@/components/ui/CustomIcons';
import { getFacultyAvatarUrl, formatFacultyName } from '@/lib/names';
import { Announcement, CampusGalleryImage, INITIAL_SEED_DATA } from '@/data/initialSeedData';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { CourseCardSkeleton, TopperCardSkeleton, FacultyCardSkeleton } from '@/components/ui/PageSkeleton';
import { compressCampusPhoto, MAX_CAMPUS_IMAGES, type CompressionResult } from '@/lib/imageCompressor';

export default function HomePage() {
  const router = useRouter();
  const { db, isDbLoading, session, saveAnnouncement, deleteAnnouncement, updateSiteContent, showToast } = useCga();
  const { siteContent, courses, achievements, faculty, announcements = [] } = db;

  // Auto-detect recovery code or token from email redirect and forward immediately to reset-password
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    const code = url.searchParams.get('code');
    const hash = window.location.hash;
    if (code || hash.includes('type=recovery') || hash.includes('access_token')) {
      router.push(`/reset-password${window.location.search}${window.location.hash}`);
    }
  }, [router]);

  // Campus & Classroom Experience Banner / Gallery state (up to MAX_CAMPUS_IMAGES = 20 photos)
  const campusImages: CampusGalleryImage[] = (
    siteContent.campusImages && siteContent.campusImages.length > 0
      ? siteContent.campusImages
      : INITIAL_SEED_DATA.siteContent.campusImages || []
  ).slice(0, MAX_CAMPUS_IMAGES);

  const [activeGalleryIdx, setActiveGalleryIdx] = useState(0);
  const [showCampusUploadModal, setShowCampusUploadModal] = useState(false);
  const [editingCampusPhoto, setEditingCampusPhoto] = useState<CampusGalleryImage | null>(null);
  const [fullViewImageIdx, setFullViewImageIdx] = useState<number | null>(null);
  const [isAutoPlayPaused, setIsAutoPlayPaused] = useState(false);
  const [campusPhotoTitle, setCampusPhotoTitle] = useState('');
  const [campusPhotoCaption, setCampusPhotoCaption] = useState('');
  const [compressedResult, setCompressedResult] = useState<CompressionResult | null>(null);
  const [isCompressing, setIsCompressing] = useState(false);
  const [isSavingCampusPhoto, setIsSavingCampusPhoto] = useState(false);
  const [deleteCampusTarget, setDeleteCampusTarget] = useState<CampusGalleryImage | null>(null);
  const [showEServicesModal, setShowEServicesModal] = useState(false);
  const campusFileInputRef = React.useRef<HTMLInputElement>(null);

  const eServicesList = Array.isArray(siteContent.eServicesItems) ? siteContent.eServicesItems : [];
  const syllabusCount = eServicesList.filter((item) => item.category === 'syllabus').length;
  const pyqsCount = eServicesList.filter((item) => item.category === 'pyqs').length;

  const isAdmin = session?.role === 'ADMIN';

  // 1. Auto-rotation: photos change one after another automatically every 4.5 seconds
  useEffect(() => {
    if (campusImages.length <= 1 || isAutoPlayPaused || fullViewImageIdx !== null) return;
    const interval = setInterval(() => {
      setActiveGalleryIdx((prev) => (prev + 1) % campusImages.length);
    }, 4500);
    return () => clearInterval(interval);
  }, [campusImages.length, isAutoPlayPaused, fullViewImageIdx]);

  // 2. Full-View Lightbox Keyboard Controls (Esc to close, Arrow keys to navigate)
  useEffect(() => {
    if (fullViewImageIdx === null) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setFullViewImageIdx(null);
      } else if (e.key === 'ArrowLeft') {
        setFullViewImageIdx((prev) => (prev === 0 ? campusImages.length - 1 : (prev ?? 0) - 1));
      } else if (e.key === 'ArrowRight') {
        setFullViewImageIdx((prev) => (prev === campusImages.length - 1 ? 0 : (prev ?? 0) + 1));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [fullViewImageIdx, campusImages.length]);

  const handleCampusPhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsCompressing(true);
    try {
      const result = await compressCampusPhoto(file);
      setCompressedResult(result);
      if (!campusPhotoTitle) {
        const cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ');
        setCampusPhotoTitle(cleanName);
      }
      showToast(
        'Image Compressed',
        `Optimized from ${result.originalSizeKb} KB to ${result.compressedSizeKb} KB (${result.savingsPercent}% savings, lossless clarity).`,
        'success'
      );
    } catch (err: any) {
      showToast('Compression Error', err.message || 'Could not compress image.', 'error');
    } finally {
      setIsCompressing(false);
    }
  };

  const handleOpenEditCampusPhoto = (photo: CampusGalleryImage) => {
    setEditingCampusPhoto(photo);
    setCampusPhotoTitle(photo.title);
    setCampusPhotoCaption(photo.caption || '');
    setCompressedResult(null);
    setShowCampusUploadModal(true);
  };

  const handleSaveCampusPhoto = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCampusPhoto && !compressedResult) return;
    setIsSavingCampusPhoto(true);

    const currentList = siteContent.campusImages || campusImages;
    let updated: CampusGalleryImage[];

    if (editingCampusPhoto) {
      // Admin editing / replacing existing photo
      updated = currentList.map((img) =>
        img.id === editingCampusPhoto.id
          ? {
              ...img,
              url: compressedResult ? compressedResult.dataUrl : img.url,
              title: campusPhotoTitle.trim() || img.title,
              caption: campusPhotoCaption.trim() || undefined,
              uploadedAt: new Date().toISOString().split('T')[0],
            }
          : img
      );
    } else {
      if (currentList.length >= MAX_CAMPUS_IMAGES) {
        setIsSavingCampusPhoto(false);
        showToast(
          '20-Photo Limit Reached',
          `Maximum ${MAX_CAMPUS_IMAGES} images can be uploaded to the front page. Please replace or delete an existing photo.`,
          'error'
        );
        return;
      }
      // Admin uploading brand new photo
      const newPhoto: CampusGalleryImage = {
        id: `campus-${Date.now()}`,
        url: compressedResult!.dataUrl,
        title: campusPhotoTitle.trim() || 'Career Guidance Academy Classroom',
        caption: campusPhotoCaption.trim() || undefined,
        uploadedAt: new Date().toISOString().split('T')[0],
      };
      updated = [newPhoto, ...currentList].slice(0, MAX_CAMPUS_IMAGES);
    }

    const ok = await updateSiteContent({ ...siteContent, campusImages: updated });
    setIsSavingCampusPhoto(false);
    if (ok) {
      setShowCampusUploadModal(false);
      setEditingCampusPhoto(null);
      setCompressedResult(null);
      setCampusPhotoTitle('');
      setCampusPhotoCaption('');
      if (!editingCampusPhoto) setActiveGalleryIdx(0);
      showToast(
        editingCampusPhoto ? 'Photo Updated' : 'Classroom Photo Published',
        editingCampusPhoto ? 'Classroom photo has been successfully updated.' : 'Photo is now live on the front top banner.',
        'success'
      );
    }
  };

  const handleConfirmDeleteCampusPhoto = async () => {
    if (!deleteCampusTarget) return;
    const currentList = siteContent.campusImages || campusImages;
    const updated = currentList.filter((img) => img.id !== deleteCampusTarget.id);
    const ok = await updateSiteContent({ ...siteContent, campusImages: updated });
    if (ok) {
      setDeleteCampusTarget(null);
      if (activeGalleryIdx >= updated.length) {
        setActiveGalleryIdx(Math.max(0, updated.length - 1));
      }
      showToast('Photo Removed', 'Image removed from front banner.', 'info');
    }
  };

  // Admin Announcement Quick-Action state
  const [showAdminAnnForm, setShowAdminAnnForm] = useState(false);
  const [annTitle, setAnnTitle] = useState('');
  const [annContent, setAnnContent] = useState('');
  const [annTargetBatch, setAnnTargetBatch] = useState('All Batches');
  const [annPriority, setAnnPriority] = useState<Announcement['priority']>('Important');
  const [isSubmittingAnn, setIsSubmittingAnn] = useState(false);
  const [deleteAnnTarget, setDeleteAnnTarget] = useState<Announcement | null>(null);

  const handleAdminPostAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annContent.trim()) return;
    setIsSubmittingAnn(true);

    const courseObj = courses.find((c) => c.id === annTargetBatch);
    const newAnn: Announcement = {
      id: `ann-${Date.now()}`,
      title: annTitle.trim(),
      content: annContent.trim(),
      targetBatch: annTargetBatch,
      targetLabel: courseObj ? `${courseObj.batchName} (${courseObj.subCategory})` : 'All Batches',
      priority: annPriority,
      date: new Date().toISOString().split('T')[0],
      author: session?.name || 'Administrator, C.G.A',
    };

    await saveAnnouncement(newAnn, true);
    setIsSubmittingAnn(false);
    setAnnTitle('');
    setAnnContent('');
    setShowAdminAnnForm(false);
    showToast('Announcement Published', 'Notice is now live on the home page bulletin.', 'success');
  };

  const handleConfirmDeleteAnnouncement = async () => {
    if (!deleteAnnTarget) return;
    await deleteAnnouncement(deleteAnnTarget.id);
    setDeleteAnnTarget(null);
    showToast('Announcement Removed', 'Notice has been permanently deleted from database.', 'info');
  };

  const featuredCourses = courses.filter((c) => c.featured).slice(0, 6);
  const topAchievements = achievements.slice(0, 8);
  const topFaculty = faculty.slice(0, 4);

  return (
    <div className="min-h-screen flex flex-col bg-white">
      <PublicHeader />

      <main className="flex-1">
        {/* ==================== 1. HERO BANNER ==================== */}
        <section className="relative overflow-hidden cga-gradient-hero text-white py-10 sm:py-12 lg:py-16 border-b border-slate-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
              {/* Left Column: Hero Copy */}
              <div className="lg:col-span-7 space-y-4">
                <div className="inline-flex items-center gap-2 px-3 py-1 bg-white/[0.08] border border-white/15 text-xs font-medium text-amber-200">
                  <CustomAcademicEmblemSvg className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>{siteContent.heroBadge}</span>
                </div>

                <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight leading-[1.2] text-white">
                  {siteContent.heroTitle}
                </h1>

                <p className="text-xs sm:text-sm lg:text-base text-slate-300 leading-relaxed max-w-2xl font-normal">
                  {siteContent.heroSubtitle}
                </p>

                {/* Primary, Secondary & Social Community CTAs */}
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <Link
                    href="/courses"
                    className="px-5 py-2.5 bg-[#ea580c] hover:bg-orange-600 text-white font-semibold text-xs sm:text-sm shadow-xs transition-all inline-flex items-center gap-2"
                  >
                    <span>Explore Exam Courses</span>
                    <CustomArrowRightSvg className="w-4 h-4" />
                  </Link>

                  <button
                    type="button"
                    onClick={() => setShowEServicesModal(true)}
                    className="px-5 py-2.5 bg-white/[0.08] hover:bg-white/[0.14] border border-white/25 text-white font-semibold text-xs sm:text-sm transition-all inline-flex items-center gap-2 cursor-pointer"
                  >
                    <span>Explore E-Services</span>
                    <CustomArrowRightSvg className="w-4 h-4" />
                  </button>

                  <a
                    href={siteContent.whatsappGroupUrl || 'https://chat.whatsapp.com/'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2.5 bg-[#25D366] hover:bg-[#1ebe5b] text-slate-950 font-black text-xs sm:text-sm shadow-xs transition-all inline-flex items-center gap-1.5"
                  >
                    <span>Join WhatsApp Group</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </a>

                  <a
                    href={siteContent.facebookProfileUrl || 'https://www.facebook.com/'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2.5 bg-[#1877F2] hover:bg-blue-600 text-white font-black text-xs sm:text-sm shadow-xs transition-all inline-flex items-center gap-1.5"
                  >
                    <span>Facebook Profile</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </a>
                </div>

                {/* Key Pillars */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-4 border-t border-white/10">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="p-2 bg-white/[0.07] text-amber-300 shrink-0">
                      <Award className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">State Topper Mentorship</p>
                      <p className="text-[11px] text-slate-300 truncate">Tripura Rank #01 Faculty</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="p-2 bg-white/[0.07] text-emerald-300 shrink-0">
                      <GraduationCap className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">Gomati Classroom &amp; Online</p>
                      <p className="text-[11px] text-slate-300 truncate">Udaipur Center + Live Classes</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="p-2 bg-white/[0.07] text-sky-300 shrink-0">
                      <FileCheck className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">100% Focused Curriculum</p>
                      <p className="text-[11px] text-slate-300 truncate">TRBT &amp; TPSC Pattern</p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Column: Academic Highlights Card */}
              <div className="lg:col-span-5">
                <div className="bg-white p-5 sm:p-6 text-slate-800 shadow-xl border border-slate-200 relative">
                  <div className="flex items-center gap-3.5 pb-4 border-b border-slate-100">
                    <img
                      src="/cga-logo.webp?v=2"
                      alt="Career Guidance Academy Logo"
                      width={96}
                      height={96}
                      fetchPriority="high"
                      decoding="async"
                      className="w-14 h-14 sm:w-16 sm:h-16 object-contain shrink-0 rounded-full border border-slate-200 p-0.5"
                    />
                    <div className="min-w-0 flex-1">
                      <span className="inline-block px-2 py-0.5 bg-slate-100 text-slate-700 text-[10px] font-semibold uppercase tracking-wider mb-1">
                        Est. 2019 • Gomati District
                      </span>
                      <h2 className="text-base sm:text-lg font-bold text-[#0a0e2a] truncate">
                        Career Guidance Academy
                      </h2>
                      <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5 min-w-0">
                        <MapPin className="w-3.5 h-3.5 text-[#0056b3] shrink-0" />
                        <span className="truncate">Chanban Youth Club Rd, Udaipur, Tripura</span>
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 my-4">
                    {siteContent.stats.map((stat, i) => (
                      <div
                        key={i}
                        className="p-3 bg-slate-50/90 border border-slate-200/80 text-center"
                      >
                        <p className="text-lg sm:text-xl font-bold text-[#0a0e2a]">{stat.value}</p>
                        <p className="text-[11px] font-medium text-slate-500 mt-0.5 leading-snug">
                          {stat.label}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="bg-slate-50 border border-slate-200/90 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#0a0e2a]">
                        Student &amp; Faculty Portal Access
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Access study books, live batches &amp; CBT mock tests
                      </p>
                    </div>
                    <Link
                      href="/login"
                      className="px-3.5 py-2 bg-[#0056b3] hover:bg-[#1e3a8a] text-white text-xs font-semibold shrink-0 inline-flex items-center justify-center gap-1 whitespace-nowrap"
                    >
                      Portal Login <CustomArrowRightSvg className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ==================== 2. CAMPUS & CLASSROOM GALLERY (WHITE COLOURED SECTION) ==================== */}
        <section className="py-12 lg:py-16 bg-white border-b border-slate-200 relative">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between mb-8 gap-4">
              <div>
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 border border-blue-200 text-xs font-extrabold text-[#0056b3]">
                  <Camera className="w-3.5 h-3.5 text-[#0056b3]" />
                  <span>Udaipur Campus &amp; Classrooms</span>
                </div>
                <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0a0e2a] mt-2">
                  Modern Infrastructure &amp; Dynamic Learning Spaces
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 mt-1 max-w-xl">
                  Multimedia smart classrooms, OMR testing center, and dedicated mentorship desks at Chanban, Udaipur.
                </p>
              </div>

              {/* Admin Quick Action Button - ONLY Admins can upload (up to 20 images) */}
              {isAdmin && (
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="px-3 py-1.5 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 text-xs font-extrabold">
                    {campusImages.length} / {MAX_CAMPUS_IMAGES} Photos
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (campusImages.length >= MAX_CAMPUS_IMAGES) {
                        showToast(
                          'Maximum 20 Photos Reached',
                          `You have uploaded ${MAX_CAMPUS_IMAGES}/${MAX_CAMPUS_IMAGES} front-page photos. Click "Change Photo" on any slide to replace it or delete one first.`,
                          'info'
                        );
                        return;
                      }
                      setEditingCampusPhoto(null);
                      setCompressedResult(null);
                      setCampusPhotoTitle('');
                      setCampusPhotoCaption('');
                      setShowCampusUploadModal(true);
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#ea580c] hover:bg-orange-600 text-white text-xs font-bold shadow-sm cursor-pointer transition-all"
                  >
                    <Upload className="w-4 h-4" />
                    <span>Upload Classroom Photo ({campusImages.length}/{MAX_CAMPUS_IMAGES})</span>
                  </button>
                </div>
              )}
            </div>

            {/* Featured Front Top Banner / Large Auto-rotating Display */}
            {campusImages.length > 0 && (
              <div
                className="space-y-4"
                onMouseEnter={() => setIsAutoPlayPaused(true)}
                onMouseLeave={() => setIsAutoPlayPaused(false)}
              >
                {/* Main Display: Pure image without name or text, click to view full image */}
                <div className="relative rounded-3xl overflow-hidden border border-slate-200/90 bg-slate-900 aspect-[16/9] sm:aspect-[21/9] max-h-[520px] shadow-lg group">
                  <div
                    onClick={() => setFullViewImageIdx(activeGalleryIdx)}
                    className="w-full h-full cursor-zoom-in relative"
                    title="Click to view full image"
                  >
                    <img
                      src={campusImages[activeGalleryIdx]?.url || campusImages[0].url}
                      alt="Classroom photo"
                      decoding="async"
                      className="w-full h-full object-cover transition-all duration-700 ease-in-out group-hover:scale-101"
                    />
                    {/* Hover hint for full view */}
                    <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-all flex items-center justify-center pointer-events-none">
                      <span className="opacity-0 group-hover:opacity-100 transition-opacity bg-black/65 backdrop-blur-md text-white text-xs font-bold px-4 py-2 rounded-full inline-flex items-center gap-2 shadow-xl">
                        <Maximize2 className="w-4 h-4" />
                        <span>Click to View Full Image</span>
                      </span>
                    </div>
                  </div>

                  {/* Admin-Only Management Controls: Change / Replace & Delete */}
                  {isAdmin && (
                    <div className="absolute top-4 left-4 z-20 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenEditCampusPhoto(campusImages[activeGalleryIdx]);
                        }}
                        className="p-2 rounded-xl bg-white/95 hover:bg-white text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 shadow-md cursor-pointer backdrop-blur-md border border-slate-200 transition-all"
                        title="Change or replace this photo"
                      >
                        <Edit3 className="w-3.5 h-3.5 text-[#0056b3]" />
                        <span className="hidden sm:inline">Change Photo</span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteCampusTarget(campusImages[activeGalleryIdx]);
                        }}
                        className="p-2 rounded-xl bg-red-600/90 hover:bg-red-600 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-md cursor-pointer backdrop-blur-md transition-all"
                        title="Delete this classroom photo"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Delete Photo</span>
                      </button>
                    </div>
                  )}

                  {/* Navigation Arrows */}
                  {campusImages.length > 1 && (
                    <div className="absolute top-4 right-4 z-20 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveGalleryIdx((prev) => (prev === 0 ? campusImages.length - 1 : prev - 1));
                        }}
                        className="p-2.5 rounded-full bg-black/50 hover:bg-black/80 text-white backdrop-blur-md cursor-pointer transition-colors shadow-md"
                        aria-label="Previous Photo"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveGalleryIdx((prev) => (prev === campusImages.length - 1 ? 0 : prev + 1));
                        }}
                        className="p-2.5 rounded-full bg-black/50 hover:bg-black/80 text-white backdrop-blur-md cursor-pointer transition-colors shadow-md"
                        aria-label="Next Photo"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  {/* Dots Auto-play Indicators (Pure visual dots, no names) */}
                  {campusImages.length > 1 && (
                    <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 bg-black/40 backdrop-blur-md px-3 py-1.5 rounded-full">
                      {campusImages.map((_, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveGalleryIdx(idx);
                          }}
                          className={`h-2 rounded-full transition-all cursor-pointer ${
                            activeGalleryIdx === idx
                              ? 'w-6 bg-[#ea580c]'
                              : 'w-2 bg-white/60 hover:bg-white'
                          }`}
                          aria-label={`Slide ${idx + 1}`}
                        />
                      ))}
                    </div>
                  )}
                </div>

                {/* Thumbnails Row: Pure images without names or text */}
                {campusImages.length > 1 && (
                  <div className="flex items-center gap-3 overflow-x-auto py-2 scrollbar-none">
                    {campusImages.map((img, idx) => (
                      <button
                        key={img.id || idx}
                        type="button"
                        onClick={() => setActiveGalleryIdx(idx)}
                        className={`relative rounded-2xl overflow-hidden shrink-0 w-28 sm:w-36 h-20 border-2 transition-all cursor-pointer ${
                          activeGalleryIdx === idx
                            ? 'border-[#0056b3] ring-2 ring-blue-300 shadow-md scale-102'
                            : 'border-slate-200 opacity-70 hover:opacity-100 hover:border-slate-400'
                        }`}
                        title="Click to view"
                      >
                        <img
                          src={img.url}
                          alt="Classroom thumbnail"
                          loading={idx === 0 ? 'eager' : 'lazy'}
                          decoding="async"
                          className="w-full h-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* ==================== 2B. DAILY CURRENT AFFAIRS & FREE MOCK TEST BANNER ==================== */}
        <section className="bg-gradient-to-r from-[#0a0e2a] via-[#1e3a8a] to-[#0a0e2a] border-b-2 border-amber-400 py-5">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="text-center sm:text-left space-y-1">
              <Link
                href="/daily-current-affairs"
                className="inline-flex items-center gap-2 px-4 py-1.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-sm sm:text-base lg:text-lg tracking-wide shadow-md transition-all"
              >
                <span>Click here for daily current affair quizs</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </Link>
              <p className="text-xs sm:text-sm text-amber-100 font-semibold line-clamp-1">
                Practice daily Current Affairs MCQs or try a live-timer Free Mock Test prepared by C.G.A faculty.
              </p>
            </div>

            <Link
              href={session ? '/student/free-mock-tests' : '/login?next=%2Fstudent%2Ffree-mock-tests'}
              className="px-5 py-2.5 bg-[#ea580c] hover:bg-orange-600 text-white font-black text-xs sm:text-sm shadow-md inline-flex items-center gap-1.5 shrink-0 transition-all"
            >
              <span>Attempt Free Mock Test</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </section>

        {/* ==================== 2B-2. E-SERVICES SECTION (SYLLABUS & PYQS) ==================== */}
        <section id="e-services" className="py-12 lg:py-16 bg-slate-50 border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between mb-8 gap-4">
              <div>
                <div className="inline-flex items-center gap-2 px-3 py-1 bg-blue-100/80 border border-blue-200 text-xs font-extrabold text-[#0056b3]">
                  <Layers className="w-3.5 h-3.5 text-[#0056b3]" />
                  <span>C.G.A Digital Resource Hub</span>
                </div>
                <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0a0e2a] mt-2">
                  E-Services
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 mt-1 max-w-2xl">
                  Select a subsection below to open and view official examination Syllabus folders and Previous Year Question Papers (PYQs).
                </p>
              </div>
              {isAdmin && (
                <Link
                  href="/admin/e-services"
                  className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#0056b3] hover:bg-[#1e3a8a] text-white text-xs font-bold shadow-xs transition-all shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>Manage E-Services (Syllabus &amp; PYQs)</span>
                </Link>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Subsection 1: Syllabus */}
              <div className="bg-white border-2 border-slate-200 hover:border-[#0056b3] p-6 sm:p-7 shadow-xs transition-all flex flex-col justify-between gap-6">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-blue-50 border border-blue-200 text-[#0056b3] text-xs font-extrabold uppercase tracking-wider">
                      1. Syllabus
                    </span>
                    <span className="text-xs font-bold text-slate-500">
                      {syllabusCount} {syllabusCount === 1 ? 'Folder' : 'Folders'} Available
                    </span>
                  </div>
                  <div className="flex items-start gap-3.5">
                    <div className="w-12 h-12 bg-blue-50 border border-blue-200 text-[#0056b3] flex items-center justify-center shrink-0">
                      <BookOpen className="w-6 h-6" />
                    </div>
                    <div>
                      <h3 className="text-lg sm:text-xl font-extrabold text-[#0a0e2a]">
                        Official Exam Syllabus
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">
                        Browse and view updated examination syllabus folders for Tripura TET, STGT, TPSC, TCS/TPS, JRBT, SSC, Banking &amp; Board exams.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
                  <span className="text-xs font-semibold text-slate-500">
                    Click to open the Syllabus directory
                  </span>
                  <Link
                    href="/e-services/syllabus"
                    className="px-5 py-2.5 bg-[#0056b3] hover:bg-[#1e3a8a] text-white font-bold text-xs sm:text-sm shadow-xs inline-flex items-center gap-2 transition-all shrink-0"
                  >
                    <span>Explore Syllabus</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                </div>
              </div>

              {/* Subsection 2: PYQs */}
              <div className="bg-white border-2 border-slate-200 hover:border-[#ea580c] p-6 sm:p-7 shadow-xs transition-all flex flex-col justify-between gap-6">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-orange-50 border border-orange-200 text-[#ea580c] text-xs font-extrabold uppercase tracking-wider">
                      2. PYQs
                    </span>
                    <span className="text-xs font-bold text-slate-500">
                      {pyqsCount} {pyqsCount === 1 ? 'Folder' : 'Folders'} Available
                    </span>
                  </div>
                  <div className="flex items-start gap-3.5">
                    <div className="w-12 h-12 bg-orange-50 border border-orange-200 text-[#ea580c] flex items-center justify-center shrink-0">
                      <FileText className="w-6 h-6" />
                    </div>
                    <div>
                      <h3 className="text-lg sm:text-xl font-extrabold text-[#0a0e2a]">
                        Previous Year Questions (PYQs)
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">
                        Access authentic Previous Year Question Paper archives and folder repositories posted by Career Guidance Academy.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
                  <span className="text-xs font-semibold text-slate-500">
                    Click to open the PYQs directory
                  </span>
                  <Link
                    href="/e-services/pyqs"
                    className="px-5 py-2.5 bg-[#ea580c] hover:bg-orange-600 text-white font-bold text-xs sm:text-sm shadow-xs inline-flex items-center gap-2 transition-all shrink-0"
                  >
                    <span>Explore PYQs</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ==================== 2C. EXPLORE ALL COURSES, MOCK TEST SERIES & STUDY MATERIALS (JUST BEFORE ACHIEVEMENTS) ==================== */}
        <section id="portal-offerings" className="py-12 lg:py-16 bg-white border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <Suspense
              fallback={
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {[0, 1, 2].map((i) => (
                    <CourseCardSkeleton key={i} />
                  ))}
                </div>
              }
            >
              <PublicOfferingsCatalog showHeaderTitle={true} />
            </Suspense>
          </div>
        </section>

        {/* ==================== 3. TOPPERS & ACHIEVEMENTS PREVIEW (MOBILE HORIZONTAL SCROLL) ==================== */}
        <section className="py-16 lg:py-20 bg-slate-50 border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between mb-10 gap-4">
              <div>
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-widest text-[#ea580c]">
                  <Trophy className="w-4 h-4" /> Hall of Fame
                </span>
                <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0a0e2a] mt-1">
                  Our State Rankers &amp; Board Toppers
                </h2>
              </div>
              <Link
                href="/achievements"
                className="inline-flex items-center gap-2 text-sm font-bold text-[#0056b3] hover:underline"
              >
                View Complete Hall of Fame <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {isDbLoading && topAchievements.length === 0
                ? [0, 1, 2, 3].map((i) => <TopperCardSkeleton key={i} />)
                : topAchievements.map((topper) => (
                <div
                  key={topper.id}
                  className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs cga-card-hover flex flex-col"
                >
                  <div className="p-5 flex flex-col items-center text-center border-b border-slate-100">
                    <img
                      src={topper.photo}
                      alt={`Photograph of student ${topper.name}, ${topper.rank} in ${topper.exam}`}
                      loading="lazy"
                      decoding="async"
                      className="w-36 h-36 sm:w-40 sm:h-40 rounded-full object-cover object-top ring-4 ring-[#ea580c]/30 shadow-lg shrink-0"
                    />
                    <div className="mt-3 space-y-1">
                      <span className="inline-block px-2.5 py-0.5 rounded bg-amber-50 text-[#ea580c] border border-amber-200 text-xs font-extrabold">
                        {topper.rank}
                      </span>
                      <h3 className="text-lg sm:text-xl font-extrabold text-[#0a0e2a] leading-tight">
                        {topper.name}
                      </h3>
                      <p className="text-xs font-bold text-[#0056b3]">{topper.exam}</p>
                    </div>
                  </div>
                  <div className="p-4 flex-1 flex flex-col justify-between bg-slate-50/50">
                    <p className="text-xs text-slate-600 italic leading-relaxed line-clamp-3 text-center">
                      “{topper.quote}”
                    </p>
                    <div className="mt-3 pt-2 border-t border-slate-200/60 flex items-center justify-between gap-2 text-[11px] font-bold text-slate-400">
                      <span className="whitespace-nowrap">Batch of {topper.year}</span>
                      <span className="text-emerald-600 flex items-center gap-1 whitespace-nowrap shrink-0">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> Verified Ranker
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ==================== 4. OFFICIAL ANNOUNCEMENTS & ACADEMIC BULLETIN ==================== */}
        <section className="py-12 bg-white border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
              <div>
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-100/70 border border-blue-200 text-xs font-bold text-[#0056b3]">
                  <Bell className="w-3.5 h-3.5 text-[#0056b3]" />
                  Official Academy Bulletin
                </div>
                <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0a0e2a] mt-2">
                  Notices &amp; Examination Announcements
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 mt-1">
                  Latest batch dates, mock schedules, and official exam updates.
                </p>
              </div>

              {isAdmin && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAdminAnnForm(!showAdminAnnForm)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0056b3] hover:bg-[#1e3a8a] text-white text-xs font-bold shadow-xs cursor-pointer transition-all"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{showAdminAnnForm ? 'Cancel Notice' : 'Post Announcement'}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Admin Quick Post Form */}
            {isAdmin && showAdminAnnForm && (
              <form
                onSubmit={handleAdminPostAnnouncement}
                className="mb-8 p-6 rounded-2xl bg-white border-2 border-blue-200 shadow-md space-y-4"
              >
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <h3 className="text-sm font-extrabold text-[#0a0e2a] flex items-center gap-2">
                    <Plus className="w-4 h-4 text-[#0056b3]" />
                    Publish Official Academy Announcement
                  </h3>
                  <span className="text-[11px] font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-md">
                    Admin Authenticated
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="md:col-span-2 space-y-1">
                    <label className="text-xs font-bold text-slate-700">Notice Headline *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Tripura TET 2026 Special Sunday Mock Test Timetable Released"
                      value={annTitle}
                      onChange={(e) => setAnnTitle(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-[#0056b3]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-700">Priority Level</label>
                    <select
                      value={annPriority}
                      onChange={(e) => setAnnPriority(e.target.value as Announcement['priority'])}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
                    >
                      <option value="Important">Important (Orange)</option>
                      <option value="Urgent">Urgent (Red)</option>
                      <option value="Notice">Notice (Blue)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="md:col-span-2 space-y-1">
                    <label className="text-xs font-bold text-slate-700">Notice Body Details *</label>
                    <textarea
                      required
                      rows={3}
                      placeholder="Enter the full announcement details, timings, guidelines or room allocations..."
                      value={annContent}
                      onChange={(e) => setAnnContent(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-[#0056b3]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-700">Target Batch / Exam</label>
                    <select
                      value={annTargetBatch}
                      onChange={(e) => setAnnTargetBatch(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
                    >
                      <option value="All Batches">All Batches (Public)</option>
                      {courses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.batchName})
                        </option>
                      ))}
                    </select>
                    <p className="text-[10px] text-slate-400 mt-1">
                      Choose which batch this announcement is pinned for.
                    </p>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setShowAdminAnnForm(false)}
                    className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs hover:bg-slate-200 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingAnn}
                    className="px-5 py-2 rounded-xl bg-[#0056b3] hover:bg-[#1e3a8a] text-white font-bold text-xs shadow-xs cursor-pointer disabled:opacity-50"
                  >
                    {isSubmittingAnn ? 'Publishing…' : 'Publish Announcement'}
                  </button>
                </div>
              </form>
            )}

            {/* Announcement Cards Display */}
            {announcements.length === 0 ? (
              <div className="p-8 text-center bg-white rounded-2xl border border-slate-200 text-slate-500 text-xs">
                No active announcements right now. Check back soon for examination schedules and updates.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {announcements.map((ann) => {
                  const priorityColors: Record<string, string> = {
                    Urgent: 'bg-red-50 text-[#dc2626] border-red-200',
                    Important: 'bg-amber-50 text-[#ea580c] border-amber-200',
                    Notice: 'bg-blue-50 text-[#0056b3] border-blue-200',
                  };
                  const badgeClass = priorityColors[ann.priority] || 'bg-slate-50 text-slate-700 border-slate-200';

                  return (
                    <div
                      key={ann.id}
                      className="p-5 rounded-2xl bg-white border border-slate-200 shadow-2xs hover:shadow-md transition-shadow flex flex-col justify-between space-y-3"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${badgeClass}`}
                          >
                            {ann.priority}
                          </span>
                          <span className="text-[11px] font-semibold text-slate-400 flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            {ann.date}
                          </span>
                        </div>

                        <h3 className="text-sm font-extrabold text-[#0a0e2a] leading-snug line-clamp-2">
                          {ann.title}
                        </h3>

                        <p className="text-xs text-slate-600 mt-2 leading-relaxed line-clamp-3">
                          {ann.content}
                        </p>
                      </div>

                      <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-[11px]">
                        <span className="font-bold text-[#0056b3] bg-blue-50 px-2 py-0.5 rounded-md truncate max-w-[180px]">
                          {ann.targetLabel || 'All Batches'}
                        </span>

                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => setDeleteAnnTarget(ann)}
                            className="text-red-500 hover:text-red-700 p-1 rounded-lg hover:bg-red-50 transition-colors cursor-pointer"
                            title="Delete Announcement"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* ==================== 5. WELCOME & ACADEMIC INTRO ==================== */}
        <section className="py-10 lg:py-12 bg-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl mx-auto text-center">
              <span className="text-xs font-extrabold uppercase tracking-widest text-[#0056b3]">
                Welcome to Career Guidance Academy
              </span>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0a0e2a] mt-1.5">
                Gomati District’s Premier Coaching Destination
              </h2>
              <div className="w-14 h-1 bg-[#ea580c] mx-auto mt-3 rounded-full" />
              <p className="text-xs sm:text-sm text-slate-600 mt-3 leading-relaxed">
                Est. 2019 at Chanban, Udaipur — focused classroom &amp; online coaching for Tripura TET,
                STGT, TPSC, JRBT, Banking, SSC, Railways, and TBSE/CBSE Foundation batches.
              </p>
            </div>
          </div>
        </section>

        {/* ==================== 6. SPECIALIZED ACADEMIC WINGS ==================== */}
        <section className="py-12 bg-slate-50 border-y border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between mb-6 gap-3">
              <div>
                <span className="text-xs font-extrabold uppercase tracking-widest text-[#0056b3]">
                  Structured Curriculum
                </span>
                <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0a0e2a] mt-1">
                  Four Specialized Academic Wings
                </h2>
              </div>
              <Link
                href="/courses"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0056b3] hover:underline"
              >
                <span>Browse All Batches</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              <div className="p-5 bg-white border border-slate-200 shadow-xs hover:border-[#0056b3] transition-all">
                <div className="w-9 h-9 bg-blue-50 text-[#0056b3] flex items-center justify-center font-bold mb-3">
                  1
                </div>
                <h3 className="text-base font-extrabold text-[#0a0e2a]">Teaching Exams Wing</h3>
                <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                  Tripura TET Paper I &amp; II — CDP, Languages, Science &amp; Social Studies.
                </p>
              </div>

              <div className="p-5 bg-white border border-slate-200 shadow-xs hover:border-[#ea580c] transition-all">
                <div className="w-9 h-9 bg-amber-50 text-[#ea580c] flex items-center justify-center font-bold mb-3">
                  2
                </div>
                <h3 className="text-base font-extrabold text-[#0a0e2a]">STGT &amp; High School Wing</h3>
                <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                  Graduate Teacher batches for Pure Science, Bio Science &amp; Social Studies.
                </p>
              </div>

              <div className="p-5 bg-white border border-slate-200 shadow-xs hover:border-emerald-600 transition-all">
                <div className="w-9 h-9 bg-emerald-50 text-emerald-700 flex items-center justify-center font-bold mb-3">
                  3
                </div>
                <h3 className="text-base font-extrabold text-[#0a0e2a]">TPSC &amp; General Exams</h3>
                <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                  Tripura GK, Current Affairs, English, Quant &amp; Reasoning for TPSC &amp; JRBT.
                </p>
              </div>

              <div className="p-5 bg-white border border-slate-200 shadow-xs hover:border-sky-600 transition-all">
                <div className="w-9 h-9 bg-sky-50 text-sky-700 flex items-center justify-center font-bold mb-3">
                  4
                </div>
                <h3 className="text-base font-extrabold text-[#0a0e2a]">Board Foundation Wing</h3>
                <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                  TBSE &amp; CBSE Classes VII–X strong foundation in Maths, Science &amp; English.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* ==================== 8. FACULTY PREVIEW ==================== */}
        <section className="py-16 lg:py-20 bg-white border-t border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between mb-10 gap-4">
              <div>
                <span className="text-xs font-extrabold uppercase tracking-widest text-[#0056b3]">
                  Mentorship Council
                </span>
                <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0a0e2a] mt-1">
                  Learn from State Toppers &amp; Veteran Educators
                </h2>
              </div>
              <Link
                href="/faculty"
                className="inline-flex items-center gap-2 text-sm font-bold text-[#0056b3] hover:underline"
              >
                Meet All Faculty <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {isDbLoading && topFaculty.length === 0
                ? [0, 1, 2, 3].map((i) => <FacultyCardSkeleton key={i} />)
                : topFaculty.map((member) => (
                <div
                  key={member.id}
                  className="bg-white rounded-2xl border border-slate-200 p-6 text-center shadow-2xs cga-card-hover flex flex-col items-center justify-between"
                >
                  <div className="flex flex-col items-center">
                    <img
                      src={getFacultyAvatarUrl(member.name)}
                      alt={`Portrait of ${formatFacultyName(member.name)}, faculty at Career Guidance Academy`}
                      loading="lazy"
                      decoding="async"
                      className="w-24 h-24 rounded-full object-cover ring-4 ring-blue-50 shadow-sm"
                    />
                    <h3 className="text-base font-extrabold text-[#0a0e2a] mt-4">
                      {formatFacultyName(member.name)}
                    </h3>
                    <p className="text-xs font-bold text-[#0056b3] mt-0.5">{member.designation}</p>
                    <span className="inline-block mt-2 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-semibold">
                      {member.subject}
                    </span>
                    <p className="text-xs text-slate-600 mt-3 leading-relaxed line-clamp-3">
                      {member.bio}
                    </p>
                  </div>
                  <div className="mt-4 pt-3 border-t border-slate-100 w-full flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-500">
                    <Award className="w-3.5 h-3.5 text-[#ea580c]" />
                    <span>{member.experience} Experience</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ==================== 9. METHODOLOGY ==================== */}
        <section className="py-12 bg-slate-50 border-t border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="text-center max-w-xl mx-auto mb-8">
              <span className="text-xs font-extrabold uppercase tracking-widest text-[#0056b3]">
                Proven System
              </span>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0a0e2a] mt-1">
                Our 6-Step Preparation System
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {[
                {
                  num: '01',
                  title: 'Syllabus Mapping',
                  desc: 'Strict alignment with TRBT, TPSC & TBSE exam guidelines.',
                },
                {
                  num: '02',
                  title: 'Printed Handouts',
                  desc: 'High-yield chapter notes and concise formula booklets.',
                },
                {
                  num: '03',
                  title: 'Weekly OMR & CBT Mocks',
                  desc: 'Timed exam simulations with instant scorecards & ranks.',
                },
                {
                  num: '04',
                  title: '1-on-1 Doubt Solving',
                  desc: 'Dedicated faculty clearing hours for every student.',
                },
                {
                  num: '05',
                  title: 'Tripura Current Affairs',
                  desc: 'Domestic, International & Tripura State GK capsules.',
                },
                {
                  num: '06',
                  title: '10-Yr Paper Analysis',
                  desc: 'Past paper trend breakdown to spot high-weight topics.',
                },
              ].map((step, i) => (
                <div
                  key={i}
                  className="p-5 bg-white border border-slate-200 shadow-2xs hover:border-[#0056b3] transition-colors"
                >
                  <span className="text-xl font-black text-[#ea580c] block mb-1">{step.num}</span>
                  <h3 className="text-base font-extrabold text-[#0a0e2a]">{step.title}</h3>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">{step.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ==================== 10. CALL TO ACTION BANNER ==================== */}
        <section className="py-12 bg-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="cga-gradient-hero p-7 sm:p-10 text-white shadow-xl flex flex-col lg:flex-row items-center justify-between gap-6">
              <div className="space-y-2 max-w-xl text-center lg:text-left">
                <span className="inline-block px-3 py-1 bg-white/10 text-amber-300 text-xs font-bold uppercase tracking-wider">
                  Admissions Open • 2026–27
                </span>
                <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                  Ready to Secure Your State Rank in Tripura?
                </h2>
                <p className="text-xs sm:text-sm text-blue-100 leading-relaxed">
                  Enrol online or visit our Chanban, Udaipur campus today.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 w-full lg:w-auto shrink-0 justify-center">
                <Link
                  href="/register"
                  className="px-6 py-3.5 rounded-xl bg-[#ea580c] hover:bg-orange-600 text-white font-bold text-sm shadow-lg shadow-orange-950/20 text-center transition-all"
                >
                  Create Student Account
                </Link>
                <Link
                  href="/contact"
                  className="px-6 py-3.5 rounded-xl bg-white text-[#0a0e2a] hover:bg-blue-50 font-bold text-sm transition-all text-center"
                >
                  Visit Udaipur Office
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />

      {/* Explore E-Services Selection Modal (Triggered by Explore E-Services button in Hero) */}
      {showEServicesModal && (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4 animate-in fade-in duration-150"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowEServicesModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white border-2 border-slate-200 shadow-2xl max-w-lg w-full p-6 space-y-5 text-slate-800"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
              <div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-blue-50 border border-blue-200 text-[#0056b3] text-[11px] font-extrabold uppercase tracking-wider">
                  <Layers className="w-3.5 h-3.5" /> C.G.A E-Services Portal
                </span>
                <h3 className="text-lg sm:text-xl font-extrabold text-[#0a0e2a] mt-1.5">
                  Explore E-Services
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Select an option below to open the dedicated page and view available folders.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowEServicesModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer transition-colors"
                aria-label="Close E-Services Modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Option 1: Syllabus */}
              <Link
                href="/e-services/syllabus"
                onClick={() => setShowEServicesModal(false)}
                className="group p-5 border-2 border-slate-200 hover:border-[#0056b3] bg-slate-50/70 hover:bg-blue-50/40 transition-all flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  <div className="w-11 h-11 bg-[#0056b3] text-white flex items-center justify-center shadow-xs">
                    <BookOpen className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#0056b3]">
                      Option 01
                    </span>
                    <h4 className="text-base font-extrabold text-[#0a0e2a] group-hover:text-[#0056b3] transition-colors">
                      1. Syllabus
                    </h4>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      View official examination syllabus folders posted by C.G.A.
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#0056b3] pt-2 border-t border-slate-200/80">
                  <span>Open Syllabus Page</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </Link>

              {/* Option 2: PYQs */}
              <Link
                href="/e-services/pyqs"
                onClick={() => setShowEServicesModal(false)}
                className="group p-5 border-2 border-slate-200 hover:border-[#ea580c] bg-slate-50/70 hover:bg-orange-50/40 transition-all flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  <div className="w-11 h-11 bg-[#ea580c] text-white flex items-center justify-center shadow-xs">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#ea580c]">
                      Option 02
                    </span>
                    <h4 className="text-base font-extrabold text-[#0a0e2a] group-hover:text-[#ea580c] transition-colors">
                      2. PYQs
                    </h4>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      View Previous Year Question Papers (PYQs) folders.
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#ea580c] pt-2 border-t border-slate-200/80">
                  <span>Open PYQs Page</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Delete Announcement Confirmation Dialog */}
      <ConfirmDialog
        isOpen={!!deleteAnnTarget}
        title="Delete Announcement?"
        message={`Are you sure you want to permanently delete notice "${deleteAnnTarget?.title}" from the database? This cannot be undone.`}
        onCancel={() => setDeleteAnnTarget(null)}
        onConfirm={handleConfirmDeleteAnnouncement}
      />

      {/* Delete Campus Photo Confirmation Dialog */}
      <ConfirmDialog
        isOpen={!!deleteCampusTarget}
        title="Remove Classroom Photo?"
        message={`Are you sure you want to remove photo "${deleteCampusTarget?.title}" from the public front banner?`}
        onCancel={() => setDeleteCampusTarget(null)}
        onConfirm={handleConfirmDeleteCampusPhoto}
      />

      {/* Full-View Lightbox Modal - Click Any Image to View Full Image */}
      {fullViewImageIdx !== null && campusImages[fullViewImageIdx] && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/92 backdrop-blur-md p-4 animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
          onClick={() => setFullViewImageIdx(null)}
        >
          {/* Top Bar Controls */}
          <div className="absolute top-4 left-4 right-4 z-10 flex items-center justify-between text-white pointer-events-none">
            <span className="bg-white/10 backdrop-blur-md px-3.5 py-1.5 rounded-full text-xs font-bold text-white/90">
              {fullViewImageIdx + 1} / {campusImages.length}
            </span>
            <button
              type="button"
              onClick={() => setFullViewImageIdx(null)}
              className="pointer-events-auto p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer backdrop-blur-md transition-colors shadow-lg"
              title="Close Full View (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Left Navigation Arrow */}
          {campusImages.length > 1 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setFullViewImageIdx((prev) => (prev === 0 ? campusImages.length - 1 : (prev ?? 0) - 1));
              }}
              className="absolute left-3 sm:left-6 top-1/2 -translate-y-1/2 z-10 p-3 rounded-full bg-black/50 hover:bg-black/80 text-white cursor-pointer backdrop-blur-md transition-colors shadow-xl"
              aria-label="Previous image"
            >
              <ChevronLeft className="w-6 h-6" />
            </button>
          )}

          {/* Right Navigation Arrow */}
          {campusImages.length > 1 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setFullViewImageIdx((prev) => (prev === campusImages.length - 1 ? 0 : (prev ?? 0) + 1));
              }}
              className="absolute right-3 sm:right-6 top-1/2 -translate-y-1/2 z-10 p-3 rounded-full bg-black/50 hover:bg-black/80 text-white cursor-pointer backdrop-blur-md transition-colors shadow-xl"
              aria-label="Next image"
            >
              <ChevronRight className="w-6 h-6" />
            </button>
          )}

          {/* Full Image Container */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-6xl max-h-[90vh] flex items-center justify-center p-2"
          >
            <img
              src={campusImages[fullViewImageIdx]?.url}
              alt="Classroom full view"
              className="max-w-full max-h-[85vh] object-contain rounded-2xl shadow-2xl"
            />
          </div>
        </div>
      )}

      {/* Admin Campus & Classroom Photo Upload / Change Modal - STRICTLY Admin Only */}
      {isAdmin && showCampusUploadModal && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveCampusPhoto}
            className="bg-white rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl border border-slate-200 text-xs text-slate-800"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-orange-50 text-[#ea580c] flex items-center justify-center font-bold">
                  <Camera className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-[#0a0e2a]">
                    {editingCampusPhoto
                      ? 'Change / Replace Classroom Photo'
                      : `Upload Classroom Photo (${campusImages.length}/${MAX_CAMPUS_IMAGES})`}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Up to {MAX_CAMPUS_IMAGES} front-page photos allowed. Auto-compressed to lossless WebP before posting.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowCampusUploadModal(false);
                  setEditingCampusPhoto(null);
                }}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Current photo preview if editing */}
            {editingCampusPhoto && !compressedResult && (
              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 flex items-center gap-3">
                <img
                  src={editingCampusPhoto.url}
                  alt="Current photo"
                  className="w-16 h-12 object-cover rounded-xl border border-slate-300 shrink-0"
                />
                <div className="text-[11px] text-slate-600">
                  <span className="font-bold text-slate-900 block">Current Photo Active</span>
                  <span>Select a new file below to replace this image, or click Update.</span>
                </div>
              </div>
            )}

            {/* File Selector */}
            <div className="space-y-2">
              <label className="font-bold text-slate-700 block">
                {editingCampusPhoto ? 'Select Replacement Image File (Optional)' : 'Select Image File *'}
              </label>
              <input
                ref={campusFileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleCampusPhotoSelect}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => campusFileInputRef.current?.click()}
                className="w-full py-4 border-2 border-dashed border-blue-300 hover:border-[#0056b3] rounded-2xl bg-blue-50/50 flex flex-col items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <Upload className="w-6 h-6 text-[#0056b3]" />
                <span className="text-xs font-bold text-[#0056b3]">
                  {isCompressing
                    ? 'Compressing high-res photo…'
                    : editingCampusPhoto
                    ? 'Click to Select New Replacement Photo'
                    : 'Click to Select Classroom Photo'}
                </span>
                <span className="text-[10px] text-slate-500">
                  JPG, PNG, or WebP. Auto-compressed without quality loss.
                </span>
              </button>
            </div>

            {/* Live Compression Result Box */}
            {compressedResult && (
              <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2">
                <div className="flex items-center justify-between text-emerald-950 font-bold text-xs">
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" /> Image Compressed Successfully
                  </span>
                  <span className="bg-emerald-200/80 px-2 py-0.5 rounded-full text-[10px] font-black text-emerald-900">
                    {compressedResult.savingsPercent}% Storage Saved
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <img
                    src={compressedResult.dataUrl}
                    alt="Preview"
                    className="w-20 h-14 object-cover rounded-xl border border-emerald-300 shrink-0"
                  />
                  <div className="text-[11px] text-slate-600 space-y-0.5">
                    <p>
                      Original size: <strong>{compressedResult.originalSizeKb} KB</strong>
                    </p>
                    <p>
                      Compressed size: <strong>{compressedResult.compressedSizeKb} KB</strong> (WebP format)
                    </p>
                    <p className="text-emerald-700 font-semibold">
                      Lossless visual clarity ready for front banner.
                    </p>
                  </div>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setShowCampusUploadModal(false);
                  setEditingCampusPhoto(null);
                }}
                className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs hover:bg-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={(!editingCampusPhoto && !compressedResult) || isSavingCampusPhoto}
                className="px-5 py-2 rounded-xl bg-[#ea580c] hover:bg-orange-600 text-white font-bold text-xs shadow-sm cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
              >
                {isSavingCampusPhoto
                  ? 'Saving…'
                  : editingCampusPhoto
                  ? 'Update Photo'
                  : 'Publish to Front Banner'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
