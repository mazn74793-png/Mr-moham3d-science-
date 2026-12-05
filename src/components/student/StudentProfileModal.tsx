import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Check,
  Sparkles,
  Camera,
  Loader2,
  Trash2,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  Award,
  CheckCircle2,
  Ban,
  Clock,
  Lock,
  Copy,
  BookOpen,
  Ticket,
  Phone,
  Mail,
  MapPin,
  Target,
  Calendar,
  TrendingUp,
  UserCheck,
} from 'lucide-react';
import {
  GradeLevel,
  UserProfile,
  CloudinaryConfig,
  Quiz,
  Lecture,
} from '../../types';
import {
  SiteConfig,
  GradeUnit,
  getResolvedGrades,
  getGradeDisplayName,
} from '../../types/siteConfig';
import { getLecturesInUnit } from '../../utils/units';
import { uploadMediaFile } from '../../utils/uploader';
import { useLanguage } from '../../context/LanguageContext';
import { auth } from '../../firebase';
import { LinkPasswordSetup } from '../LinkPasswordSetup';

import {
  StudentCardThemeId,
  StudentAvatarIconId,
  StudentCustomProfile,
  DEFAULT_CUSTOM_PROFILE,
  STUDENT_CARD_THEMES,
  renderStudentAvatarIcon,
  loadStudentCustomProfile,
  saveStudentCustomProfile,
} from './studentProfileUtils';

export type { StudentCardThemeId, StudentAvatarIconId, StudentCustomProfile };
export {
  DEFAULT_CUSTOM_PROFILE,
  STUDENT_CARD_THEMES,
  renderStudentAvatarIcon,
  loadStudentCustomProfile,
  saveStudentCustomProfile,
};

const AVATAR_ICON_OPTIONS: StudentAvatarIconId[] = [
  'atom',
  'flask',
  'crown',
  'award',
  'sparkles',
  'flame',
];

const EGYPT_GOVERNORATES: Array<{ ar: string; en: string }> = [
  { ar: 'القاهرة', en: 'Cairo' },
  { ar: 'الجيزة', en: 'Giza' },
  { ar: 'الإسكندرية', en: 'Alexandria' },
  { ar: 'القليوبية', en: 'Qalyubia' },
  { ar: 'الدقهلية', en: 'Dakahlia' },
  { ar: 'الشرقية', en: 'Sharqia' },
  { ar: 'الغربية', en: 'Gharbia' },
  { ar: 'المنوفية', en: 'Monufia' },
  { ar: 'البحيرة', en: 'Beheira' },
  { ar: 'كفر الشيخ', en: 'Kafr El Sheikh' },
  { ar: 'دمياط', en: 'Damietta' },
  { ar: 'بورسعيد', en: 'Port Said' },
  { ar: 'الإسماعيلية', en: 'Ismailia' },
  { ar: 'السويس', en: 'Suez' },
  { ar: 'الفيوم', en: 'Faiyum' },
  { ar: 'بني سويف', en: 'Beni Suef' },
  { ar: 'المنيا', en: 'Minya' },
  { ar: 'أسيوط', en: 'Asyut' },
  { ar: 'سوهاج', en: 'Sohag' },
  { ar: 'قنا', en: 'Qena' },
  { ar: 'الأقصر', en: 'Luxor' },
  { ar: 'أسوان', en: 'Aswan' },
  { ar: 'البحر الأحمر', en: 'Red Sea' },
  { ar: 'الوادي الجديد', en: 'New Valley' },
  { ar: 'مطروح', en: 'Matrouh' },
  { ar: 'شمال سيناء', en: 'North Sinai' },
  { ar: 'جنوب سيناء', en: 'South Sinai' },
];

type ProfileSectionTab = 'grades' | 'progress' | 'edit';
type GradeFilterMode = 'all' | 'passed' | 'attention' | 'pending';

interface StudentProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: UserProfile;
  siteConfig?: SiteConfig;
  cloudinaryConfig?: CloudinaryConfig;
  completedLecturesCount: number;
  passedQuizzesCount: number;
  filteredQuizzes?: Quiz[];
  filteredLectures?: Lecture[];
  gradeUnits?: GradeUnit[];
  onStartQuiz?: (quiz: Quiz) => void;
  onSaveProfile: (updatedUser: UserProfile, customProfile: StudentCustomProfile) => void;
}

export const StudentProfileModal: React.FC<StudentProfileModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  siteConfig,
  cloudinaryConfig,
  completedLecturesCount,
  passedQuizzesCount,
  filteredQuizzes = [],
  filteredLectures = [],
  gradeUnits = [],
  onStartQuiz,
  onSaveProfile,
}) => {
  const { lang, isRtl } = useLanguage();
  const isEn = lang === 'en';
  const resolvedGrades = getResolvedGrades(siteConfig);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [sectionTab, setSectionTab] = useState<ProfileSectionTab>('grades');
  const [gradeFilter, setGradeFilter] = useState<GradeFilterMode>('all');
  const [copiedSummary, setCopiedSummary] = useState(false);

  const [name, setName] = useState(currentUser.name || '');
  const [phone, setPhone] = useState(currentUser.phone || '');
  const [parentPhone, setParentPhone] = useState(currentUser.parentPhone || '');
  const [governorate, setGovernorate] = useState(currentUser.governorate || 'القاهرة');
  const [grade, setGrade] = useState<GradeLevel>(currentUser.grade || 'third');
  const [avatarUrl, setAvatarUrl] = useState(currentUser.avatarUrl || '');
  const [custom, setCustom] = useState<StudentCustomProfile>(() =>
    loadStudentCustomProfile(currentUser.id)
  );

  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [customizeOpen, setCustomizeOpen] = useState(true);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setName(currentUser.name || '');
    setPhone(currentUser.phone || '');
    setParentPhone(currentUser.parentPhone || '');
    setGovernorate(currentUser.governorate || 'القاهرة');
    setGrade(currentUser.grade || 'third');
    setAvatarUrl(currentUser.avatarUrl || '');
    setCustom(loadStudentCustomProfile(currentUser.id));
    setErrorMsg(null);
    setSavedNotice(false);
  }, [isOpen, currentUser]);

  const examRecords = useMemo(() => {
    return filteredQuizzes.map((quiz) => {
      const passThreshold = quiz.passingScore ?? 60;
      const isCancelled = Boolean(currentUser.cancelledQuizIds?.includes(quiz.id));
      const rawScore = currentUser.quizScores?.[quiz.id];
      const isPassedFlag = Boolean(currentUser.passedQuizIds?.includes(quiz.id));
      const score =
        rawScore !== undefined ? rawScore : isPassedFlag && !isCancelled ? 100 : undefined;
      const isAttempted = isCancelled || score !== undefined;
      const isPassed = !isCancelled && score !== undefined && score >= passThreshold;
      const violations = currentUser.quizViolations?.[quiz.id];

      let status: 'cancelled' | 'passed' | 'failed' | 'pending' = 'pending';
      if (isCancelled) status = 'cancelled';
      else if (isAttempted && isPassed) status = 'passed';
      else if (isAttempted) status = 'failed';

      return {
        quiz,
        passThreshold,
        score,
        isCancelled,
        isAttempted,
        isPassed,
        violations,
        status,
      };
    });
  }, [filteredQuizzes, currentUser]);

  const examStats = useMemo(() => {
    const attempted = examRecords.filter((r) => r.isAttempted);
    const passed = examRecords.filter((r) => r.status === 'passed');
    const cancelled = examRecords.filter((r) => r.status === 'cancelled');
    const pending = examRecords.filter((r) => r.status === 'pending');

    const numericScores = attempted
      .map((r) => (r.isCancelled ? 0 : r.score ?? 0));
    const avgScore =
      numericScores.length > 0
        ? Math.round(numericScores.reduce((a, b) => a + b, 0) / numericScores.length)
        : currentUser.score ?? 0;

    let bestRecord: (typeof examRecords)[number] | null = null;
    for (const r of attempted) {
      const val = r.isCancelled ? 0 : r.score ?? 0;
      if (!bestRecord || val > (bestRecord.isCancelled ? 0 : bestRecord.score ?? 0)) {
        bestRecord = r;
      }
    }

    return {
      totalCount: examRecords.length,
      attemptedCount: attempted.length,
      passedCount: passed.length,
      cancelledCount: cancelled.length,
      pendingCount: pending.length,
      avgScore,
      bestScore: bestRecord ? (bestRecord.isCancelled ? 0 : bestRecord.score ?? 0) : null,
      bestQuizTitle: bestRecord?.quiz.title || null,
    };
  }, [examRecords, currentUser.score]);

  const visibleExamRecords = useMemo(() => {
    if (gradeFilter === 'passed') {
      return examRecords.filter((r) => r.status === 'passed');
    }
    if (gradeFilter === 'attention') {
      return examRecords.filter((r) => r.status === 'failed' || r.status === 'cancelled');
    }
    if (gradeFilter === 'pending') {
      return examRecords.filter((r) => r.status === 'pending');
    }
    return examRecords;
  }, [examRecords, gradeFilter]);

  if (!isOpen) return null;

  const theme = STUDENT_CARD_THEMES[custom.cardTheme] || STUDENT_CARD_THEMES.teal;
  const displayGradeName = getGradeDisplayName(grade, siteConfig, isEn ? 'en' : 'ar');
  const displayTitleBadge =
    custom.titleBadge === 'كيميائي المستقبل' && isEn
      ? 'Honor Chemist'
      : custom.titleBadge === 'Honor Chemist' && !isEn
      ? 'كيميائي المستقبل'
      : custom.titleBadge;

  const BackIcon = isRtl ? ChevronRight : ChevronLeft;
  const totalLecturesCount = filteredLectures.length;
  const lecturesCompletionPct =
    totalLecturesCount > 0 ? Math.round((completedLecturesCount / totalLecturesCount) * 100) : 0;

  const pointsEntries = Array.isArray(currentUser.pointsHistory)
    ? [...currentUser.pointsHistory].slice(0, 12)
    : [];

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg(isEn ? 'Please choose an image file (JPG / PNG).' : 'يرجى اختيار ملف صورة صالح.');
      return;
    }

    setErrorMsg(null);
    setUploadingPhoto(true);
    try {
      const res = await uploadMediaFile(file, {
        cloudName: cloudinaryConfig?.cloudName,
        uploadPreset: cloudinaryConfig?.uploadPreset,
        resourceType: 'image',
      });
      if (res.url && res.url.length <= 2000) {
        setAvatarUrl(res.url);
      } else {
        setErrorMsg(
          isEn ? 'Image link is too long. Try a smaller file.' : 'رابط الصورة طويل جداً.'
        );
      }
    } catch (err: any) {
      setErrorMsg(
        err?.message || (isEn ? 'Photo upload failed.' : 'تعذر رفع الصورة حالياً.')
      );
    } finally {
      setUploadingPhoto(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCopyAcademicSummary = async () => {
    const lines = isEn
      ? [
          `Student: ${currentUser.name}`,
          `Grade: ${displayGradeName}`,
          `Average Score: ${examStats.avgScore}%`,
          `Quizzes Passed: ${examStats.passedCount} / ${examStats.totalCount}`,
          `Sessions Watched: ${completedLecturesCount} / ${totalLecturesCount}`,
          `Points Balance: ${currentUser.points ?? 0}`,
        ]
      : [
          `بطاقة الطالب الأكاديمية`,
          `الاسم: ${currentUser.name}`,
          `الصف: ${displayGradeName}`,
          `المعدل التراكمي للامتحانات: ${examStats.avgScore}%`,
          `الامتحانات المجتازة: ${examStats.passedCount} من ${examStats.totalCount}`,
          `الحصص المشاهدة: ${completedLecturesCount} من ${totalLecturesCount}`,
          `رصيد النقاط: ${currentUser.points ?? 0} نقطة`,
        ];

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 2200);
    } catch {
      // ignore clipboard errors silently
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanPhone = phone.trim();
    const cleanParentPhone = parentPhone.trim();

    if (cleanName.length < 3 || cleanName.length > 200) {
      setErrorMsg(
        isEn
          ? 'Enter your full name (at least 3 characters).'
          : 'اكتب اسمك الكامل (3 أحرف على الأقل).'
      );
      return;
    }

    if (cleanPhone && cleanPhone.length < 8) {
      setErrorMsg(isEn ? 'Check student phone number.' : 'تأكد من رقم الهاتف.');
      return;
    }

    if (cleanPhone.length > 50 || cleanParentPhone.length > 50) {
      setErrorMsg(isEn ? 'Phone number is too long.' : 'رقم الهاتف طويل جداً.');
      return;
    }

    const cleanCustom: StudentCustomProfile = {
      titleBadge: custom.titleBadge.trim() || DEFAULT_CUSTOM_PROFILE.titleBadge,
      studyGoal: custom.studyGoal.trim() || DEFAULT_CUSTOM_PROFILE.studyGoal,
      targetScore: custom.targetScore.trim() || DEFAULT_CUSTOM_PROFILE.targetScore,
      cardTheme: custom.cardTheme,
      avatarIcon: custom.avatarIcon,
    };

    saveStudentCustomProfile(currentUser.id, cleanCustom);

    const updatedUser: UserProfile = {
      ...currentUser,
      name: cleanName,
      phone: cleanPhone,
      parentPhone: cleanParentPhone,
      governorate,
      grade,
      avatarUrl: avatarUrl.trim(),
      profileCompleted: true,
    };

    onSaveProfile(updatedUser, cleanCustom);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2600);
  };

  // Mastery ring math (radius = 28 -> circumference ≈ 175.93)
  const ringRadius = 28;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const clampedAvg = Math.max(0, Math.min(100, examStats.avgScore));
  const ringDashOffset = ringCircumference * (1 - clampedAvg / 100);

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="space-y-6 animate-fade-in">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-teal-500 text-xs font-bold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <BackIcon className="w-4 h-4 text-teal-600 dark:text-teal-400" />
          <span>{isEn ? 'Back to Portal' : 'العودة للمنصة'}</span>
        </button>

        <div className="text-xs font-bold text-slate-500 dark:text-slate-400 truncate">
          {isEn ? 'Academic Profile & Exam Transcript' : 'الملف الشخصي وسجل الدرجات'}
        </div>
      </div>

      {/* Main Split Layout: Academic Identity Pass (Left) + Grades/Progress/Edit Hub (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: Obsidian Metallic Academic Pass + Full Registered Details */}
        <div className="lg:col-span-5 space-y-5">
          <div
            className={`relative rounded-3xl p-6 sm:p-7 text-white shadow-xl border ${theme.ringColor} ${theme.cardBg} overflow-hidden space-y-6`}
          >
            <div
              className="absolute -top-24 -right-24 w-56 h-56 rounded-full bg-white/[0.04] blur-2xl pointer-events-none"
              aria-hidden="true"
            />

            {/* Header Row */}
            <div className="relative flex items-center justify-between gap-3">
              <div className="text-[11px] font-mono tracking-wider text-white/60">
                {displayGradeName}
              </div>
              {displayTitleBadge && (
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-300">
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate max-w-[160px]">{displayTitleBadge}</span>
                </div>
              )}
            </div>

            {/* Avatar + Name + Live Mastery Ring */}
            <div className="relative flex items-center justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                <div className="relative shrink-0">
                  {avatarUrl ? (
                    <img
                      src={avatarUrl}
                      alt={name || 'Avatar'}
                      referrerPolicy="no-referrer"
                      className="w-20 h-20 rounded-2xl object-cover border-2 border-white/25 shadow-lg bg-slate-900"
                    />
                  ) : (
                    <div className="w-20 h-20 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center shadow-inner">
                      {renderStudentAvatarIcon(custom.avatarIcon, 'w-9 h-9 text-white')}
                    </div>
                  )}

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoSelect}
                    className="hidden"
                  />

                  <button
                    type="button"
                    disabled={uploadingPhoto}
                    onClick={() => fileInputRef.current?.click()}
                    aria-label={isEn ? 'Upload photo' : 'تغيير الصورة'}
                    title={isEn ? 'Upload photo' : 'تغيير الصورة'}
                    className="absolute -bottom-2 -right-2 w-8 h-8 rounded-lg bg-teal-400 hover:bg-teal-300 text-slate-950 shadow-md flex items-center justify-center cursor-pointer transition-colors disabled:opacity-60"
                  >
                    {uploadingPhoto ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Camera className="w-3.5 h-3.5" />
                    )}
                  </button>

                  {avatarUrl && (
                    <button
                      type="button"
                      onClick={() => setAvatarUrl('')}
                      aria-label={isEn ? 'Remove photo' : 'حذف الصورة'}
                      title={isEn ? 'Remove photo' : 'حذف الصورة'}
                      className="absolute -bottom-2 -left-2 w-8 h-8 rounded-lg bg-slate-800/90 hover:bg-rose-600 text-white border border-white/15 shadow-md flex items-center justify-center cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="space-y-1 min-w-0">
                  <h1 className="text-lg sm:text-xl font-extrabold tracking-tight text-white truncate">
                    {name.trim() || (isEn ? 'Student Name' : 'اسم الطالب')}
                  </h1>
                  <div className={`text-xs font-semibold ${theme.accentText} truncate`}>
                    {currentUser.approvalStatus === 'approved' || !currentUser.approvalStatus
                      ? isEn
                        ? 'Verified Student Account'
                        : 'حساب طالب مُفعّل'
                      : isEn
                      ? 'Pending Review'
                      : 'قيد المراجعة'}
                  </div>
                  {custom.studyGoal && (
                    <div className="text-[11px] text-white/65 truncate flex items-center gap-1">
                      <Target className="w-3 h-3 text-amber-300 shrink-0" />
                      <span>{custom.studyGoal}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Real GPA / Average Score Circular Ring */}
              <div className="relative w-16 h-16 shrink-0 flex items-center justify-center" title={isEn ? 'Exam Average' : 'المعدل التراكمي'}>
                <svg className="w-16 h-16 -rotate-90" viewBox="0 0 68 68" aria-hidden="true">
                  <circle
                    cx="34"
                    cy="34"
                    r={ringRadius}
                    fill="none"
                    stroke="rgba(255,255,255,0.14)"
                    strokeWidth="5"
                  />
                  <circle
                    cx="34"
                    cy="34"
                    r={ringRadius}
                    fill="none"
                    stroke="#fbbf24"
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringDashOffset}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center tabular-nums">
                  <span className="text-xs font-mono font-extrabold text-white">
                    {examStats.avgScore}%
                  </span>
                  <span className="text-[9px] text-white/60">
                    {isEn ? 'AVG' : 'المعدل'}
                  </span>
                </div>
              </div>
            </div>

            {/* 4 Clean Hairline Stats */}
            <div className="relative pt-4 border-t border-white/10 grid grid-cols-4 divide-x divide-white/10 rtl:divide-x-reverse text-center tabular-nums">
              <div className="px-1">
                <div className="text-base sm:text-lg font-extrabold font-mono text-amber-300">
                  {currentUser.points ?? 0}
                </div>
                <div className="text-[10px] text-white/60 mt-0.5">
                  {isEn ? 'Points' : 'النقاط'}
                </div>
              </div>
              <div className="px-1">
                <div className="text-base sm:text-lg font-extrabold font-mono text-white">
                  {completedLecturesCount}/{totalLecturesCount}
                </div>
                <div className="text-[10px] text-white/60 mt-0.5">
                  {isEn ? 'Sessions' : 'الحصص'}
                </div>
              </div>
              <div className="px-1">
                <div className="text-base sm:text-lg font-extrabold font-mono text-emerald-300">
                  {passedQuizzesCount}/{examStats.totalCount}
                </div>
                <div className="text-[10px] text-white/60 mt-0.5">
                  {isEn ? 'Passed' : 'الناجحة'}
                </div>
              </div>
              <div className="px-1">
                <div className="text-base sm:text-lg font-extrabold font-mono text-white">
                  {examStats.bestScore !== null ? `${examStats.bestScore}%` : '—'}
                </div>
                <div className="text-[10px] text-white/60 mt-0.5">
                  {isEn ? 'Best' : 'الأعلى'}
                </div>
              </div>
            </div>

            {/* Registered Personal Details (Flat hairline list — no nested boxes) */}
            <div className="relative pt-4 border-t border-white/10 space-y-2.5 text-xs">
              <div className="text-[11px] font-bold text-white/60">
                {isEn ? 'Registered Student Information' : 'بيانات الطالب المسجلة'}
              </div>

              <div className="grid grid-cols-1 gap-2 text-white/90">
                {currentUser.email && (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-white/60 flex items-center gap-1.5 shrink-0">
                      <Mail className="w-3.5 h-3.5 text-white/50" />
                      <span>{isEn ? 'Email' : 'البريد الإلكتروني'}</span>
                    </span>
                    <span dir="ltr" className="font-mono text-[11px] truncate">
                      {currentUser.email}
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between gap-3">
                  <span className="text-white/60 flex items-center gap-1.5 shrink-0">
                    <Phone className="w-3.5 h-3.5 text-white/50" />
                    <span>{isEn ? 'Student Phone' : 'هاتف الطالب'}</span>
                  </span>
                  <span dir="ltr" className="font-mono tabular-nums text-[11px]">
                    {phone.trim() || '—'}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <span className="text-white/60 flex items-center gap-1.5 shrink-0">
                    <UserCheck className="w-3.5 h-3.5 text-white/50" />
                    <span>{isEn ? 'Parent Phone' : 'ولي الأمر'}</span>
                  </span>
                  <span dir="ltr" className="font-mono tabular-nums text-[11px]">
                    {parentPhone.trim() || '—'}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <span className="text-white/60 flex items-center gap-1.5 shrink-0">
                    <MapPin className="w-3.5 h-3.5 text-white/50" />
                    <span>{isEn ? 'Governorate' : 'المحافظة'}</span>
                  </span>
                  <span className="font-semibold text-[11px]">
                    {isEn
                      ? EGYPT_GOVERNORATES.find((g) => g.ar === governorate)?.en || governorate
                      : governorate}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <span className="text-white/60 flex items-center gap-1.5 shrink-0">
                    <Target className="w-3.5 h-3.5 text-white/50" />
                    <span>{isEn ? 'Target Score' : 'الهدف المستهدف'}</span>
                  </span>
                  <span dir="ltr" className="font-mono font-bold text-amber-300 text-[11px]">
                    {custom.targetScore || '60 / 60'}
                  </span>
                </div>

                {currentUser.joinedAt && (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-white/60 flex items-center gap-1.5 shrink-0">
                      <Calendar className="w-3.5 h-3.5 text-white/50" />
                      <span>{isEn ? 'Joined' : 'تاريخ الانضمام'}</span>
                    </span>
                    <span dir="ltr" className="font-mono tabular-nums text-[11px]">
                      {currentUser.joinedAt}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Utility Action: Copy Academic Summary + Quick Edit Shortcut */}
            <div className="relative pt-3 border-t border-white/10 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyAcademicSummary}
                className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold text-white flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                {copiedSummary ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-300" />
                    <span>{isEn ? 'Summary Copied' : 'تم نسخ ملخص الدرجات'}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Copy Grade Card' : 'نسخ بطاقة الدرجات'}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setSectionTab('edit')}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>{isEn ? 'Edit Info' : 'تعديل البيانات'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Tabbed Academic Hub (Grades Transcript | Curriculum & Points | Edit & Security) */}
        <div className="lg:col-span-7 space-y-5">
          {/* Segmented Section Tabs */}
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-200/75 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl">
            <button
              type="button"
              onClick={() => setSectionTab('grades')}
              className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                sectionTab === 'grades'
                  ? 'bg-white dark:bg-slate-800 text-teal-700 dark:text-teal-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Award className="w-4 h-4 shrink-0" />
              <span className="truncate">
                {isEn ? 'Exam Grades' : `درجات الامتحانات (${examStats.attemptedCount})`}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setSectionTab('progress')}
              className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                sectionTab === 'progress'
                  ? 'bg-white dark:bg-slate-800 text-teal-700 dark:text-teal-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <TrendingUp className="w-4 h-4 shrink-0" />
              <span className="truncate">
                {isEn ? 'Progress & Points' : 'التقدم والنقاط'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setSectionTab('edit')}
              className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                sectionTab === 'edit'
                  ? 'bg-white dark:bg-slate-800 text-teal-700 dark:text-teal-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4 shrink-0" />
              <span className="truncate">
                {isEn ? 'Edit & Card' : 'تعديل البيانات'}
              </span>
            </button>
          </div>

          {/* SECTION 1: EXAM GRADES TRANSCRIPT */}
          {sectionTab === 'grades' && (
            <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
              {/* Header + Summary Metrics Strip */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                    {isEn ? 'Official Exam Grades Transcript' : 'سجل درجات الامتحانات الرسمي'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {isEn
                      ? `${examStats.attemptedCount} of ${examStats.totalCount} grade exams recorded`
                      : `تم رصد ${examStats.attemptedCount} من أصل ${examStats.totalCount} امتحان لهذا الصف`}
                  </p>
                </div>

                {/* Unboxed Clean Numeric Summary */}
                <div className="flex items-center gap-4 text-xs tabular-nums">
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {isEn ? 'Average' : 'المعدل'}
                    </div>
                    <div className="text-base font-mono font-extrabold text-teal-700 dark:text-teal-300">
                      {examStats.avgScore}%
                    </div>
                  </div>
                  <span className="h-7 w-px bg-slate-200 dark:bg-slate-800" aria-hidden="true" />
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {isEn ? 'Highest' : 'أعلى درجة'}
                    </div>
                    <div className="text-base font-mono font-extrabold text-amber-600 dark:text-amber-400">
                      {examStats.bestScore !== null ? `${examStats.bestScore}%` : '—'}
                    </div>
                  </div>
                  <span className="h-7 w-px bg-slate-200 dark:bg-slate-800" aria-hidden="true" />
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {isEn ? 'Passed' : 'الاجتياز'}
                    </div>
                    <div className="text-base font-mono font-extrabold text-emerald-600 dark:text-emerald-400">
                      {examStats.passedCount}/{examStats.totalCount}
                    </div>
                  </div>
                </div>
              </div>

              {/* Filter Segmented Bar */}
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl text-xs font-bold">
                {(
                  [
                    {
                      id: 'all',
                      label: isEn
                        ? `All (${examRecords.length})`
                        : `الكل (${examRecords.length})`,
                    },
                    {
                      id: 'passed',
                      label: isEn
                        ? `Passed (${examStats.passedCount})`
                        : `الناجحة (${examStats.passedCount})`,
                    },
                    {
                      id: 'attention',
                      label: isEn
                        ? `Review / Locked (${examRecords.filter((r) => r.status === 'failed' || r.status === 'cancelled').length})`
                        : `رسوب / إلغاء (${examRecords.filter((r) => r.status === 'failed' || r.status === 'cancelled').length})`,
                    },
                    {
                      id: 'pending',
                      label: isEn
                        ? `Not Taken (${examStats.pendingCount})`
                        : `متاح للدخول (${examStats.pendingCount})`,
                    },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setGradeFilter(item.id)}
                    className={`flex-1 min-h-[36px] px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                      gradeFilter === item.id
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {/* Exam Rows List (Hairline-divided rows, no cards-within-cards) */}
              {visibleExamRecords.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <Award className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto" />
                  <div className="text-sm font-bold text-slate-700 dark:text-slate-300">
                    {examRecords.length === 0
                      ? isEn
                        ? 'No exams published for this grade yet.'
                        : 'لا توجد امتحانات منشورة لهذا الصف حتى الآن.'
                      : isEn
                      ? 'No exams match this filter.'
                      : 'لا توجد امتحانات مطابقة لهذا التصنيف.'}
                  </div>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {visibleExamRecords.map(({ quiz, passThreshold, score, violations, status }) => {
                    const effectiveScore = status === 'cancelled' ? 0 : score ?? 0;

                    return (
                      <div key={quiz.id} className="py-4 first:pt-1 last:pb-1 space-y-2.5">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                          <div className="min-w-0 space-y-1">
                            <div className="font-extrabold text-sm text-slate-900 dark:text-white truncate">
                              {quiz.title}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                              <span>{quiz.chapter}</span>
                              <span aria-hidden="true">·</span>
                              <span>
                                {quiz.questions.length} {isEn ? 'Q' : 'سؤال'}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>
                                {isEn ? `Pass ${passThreshold}%` : `النجاح ${passThreshold}%`}
                              </span>
                              {violations && violations.count > 0 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-amber-600 dark:text-amber-400 font-bold">
                                    {isEn
                                      ? `${violations.count} proctor alerts`
                                      : `${violations.count} مخالفات مرصودة`}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>

                          {/* Right Side: Numeric Score + Explicit Icon+Text Status */}
                          <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                            {status === 'pending' ? (
                              <>
                                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-700 dark:text-amber-400">
                                  <Clock className="w-4 h-4 shrink-0" />
                                  <span>{isEn ? 'Available' : 'متاح للدخول'}</span>
                                </span>
                                {onStartQuiz && (
                                  <button
                                    type="button"
                                    onClick={() => onStartQuiz(quiz)}
                                    className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                                  >
                                    {isEn ? 'Start Exam' : 'دخول الامتحان'}
                                  </button>
                                )}
                              </>
                            ) : (
                              <div className="flex items-center gap-3">
                                <div className="text-end">
                                  <div
                                    className={`text-lg font-mono font-extrabold tabular-nums leading-none ${
                                      status === 'passed'
                                        ? 'text-emerald-600 dark:text-emerald-400'
                                        : 'text-rose-600 dark:text-rose-400'
                                    }`}
                                  >
                                    {effectiveScore}%
                                  </div>
                                  <div
                                    className={`text-[11px] font-bold flex items-center justify-end gap-1 mt-1 ${
                                      status === 'passed'
                                        ? 'text-emerald-700 dark:text-emerald-300'
                                        : 'text-rose-600 dark:text-rose-400'
                                    }`}
                                  >
                                    {status === 'passed' ? (
                                      <>
                                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                        <span>{isEn ? 'Passed (Locked)' : 'ناجح ومجتاز'}</span>
                                      </>
                                    ) : status === 'cancelled' ? (
                                      <>
                                        <Ban className="w-3.5 h-3.5 shrink-0" />
                                        <span>
                                          {isEn
                                            ? 'Cancelled — Admin Approval'
                                            : 'ملغى (غش) — بموافقة الأدمن'}
                                        </span>
                                      </>
                                    ) : (
                                      <>
                                        <Lock className="w-3.5 h-3.5 shrink-0" />
                                        <span>
                                          {isEn
                                            ? 'Below Pass — Admin Approval'
                                            : 'لم يجتز — إعادة بموافقة الأدمن'}
                                        </span>
                                      </>
                                    )}
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Visual Score Bar with Passing Threshold Marker */}
                        {status !== 'pending' && (
                          <div className="relative w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${
                                status === 'passed' ? 'bg-emerald-500' : 'bg-rose-500'
                              }`}
                              style={{ width: `${Math.max(3, Math.min(100, effectiveScore))}%` }}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* SECTION 2: CURRICULUM UNITS PROGRESS & POINTS HISTORY */}
          {sectionTab === 'progress' && (
            <div className="space-y-5">
              {/* Curriculum Units Breakdown */}
              <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                    <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                      {isEn ? 'Curriculum Progress by Chapter' : 'تقدمك في أبواب ووحدات المنهج'}
                    </h2>
                  </div>
                  <span className="font-mono text-sm font-extrabold text-teal-700 dark:text-teal-300 tabular-nums">
                    {lecturesCompletionPct}%
                  </span>
                </div>

                {gradeUnits.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                    {isEn
                      ? `Watched ${completedLecturesCount} of ${totalLecturesCount} lectures.`
                      : `أتممت مشاهدة ${completedLecturesCount} من أصل ${totalLecturesCount} حصة.`}
                  </p>
                ) : (
                  <div className="space-y-3.5">
                    {gradeUnits.map((unit, idx) => {
                      const unitLecs = getLecturesInUnit(filteredLectures, unit);
                      const watchedInUnit = unitLecs.filter((l) =>
                        currentUser.watchedLectureIds?.includes(l.id)
                      ).length;
                      const pct =
                        unitLecs.length > 0
                          ? Math.round((watchedInUnit / unitLecs.length) * 100)
                          : 0;
                      return (
                        <div key={unit.id} className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-bold text-slate-800 dark:text-slate-200 truncate">
                              {idx + 1}. {unit.titleAr}
                            </span>
                            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                              {watchedInUnit}/{unitLecs.length} ({pct}%)
                            </span>
                          </div>
                          <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-teal-600 dark:bg-teal-500 transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Points Wallet Ledger */}
              <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <Ticket className="w-4 h-4 text-amber-500 shrink-0" />
                    <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                      {isEn ? 'Recent Points Activity' : 'سجل حركة النقاط والأكواد'}
                    </h2>
                  </div>
                  <span className="font-mono text-sm font-extrabold text-amber-600 dark:text-amber-400 tabular-nums">
                    {currentUser.points ?? 0} {isEn ? 'Pts' : 'نقطة'}
                  </span>
                </div>

                {pointsEntries.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                    {isEn
                      ? 'No points transactions recorded yet.'
                      : 'لا توجد حركات نقاط مسجلة على حسابك حتى الآن.'}
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {pointsEntries.map((entry) => {
                      const isPositive = entry.delta >= 0;
                      return (
                        <div
                          key={entry.id}
                          className="py-2.5 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-slate-800 dark:text-slate-200 truncate">
                              {entry.title}
                            </div>
                            <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                              {entry.date}
                            </div>
                          </div>
                          <span
                            dir="ltr"
                            className={`font-mono font-extrabold tabular-nums shrink-0 ${
                              isPositive
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {isPositive ? `+${entry.delta}` : entry.delta}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SECTION 3: EDIT PERSONAL DATA, CARD CUSTOMIZATION & PASSWORD */}
          {sectionTab === 'edit' && (
            <div className="space-y-6">
              <form
                onSubmit={handleSubmit}
                className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 p-6 sm:p-7 shadow-xs space-y-5"
              >
                {errorMsg && (
                  <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-200 text-xs font-bold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                {savedNotice && (
                  <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-200 text-xs font-bold flex items-center gap-2">
                    <Check className="w-4 h-4 shrink-0" />
                    <span>{isEn ? 'Profile saved.' : 'تم حفظ التعديلات.'}</span>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-500 dark:text-slate-400">
                    {isEn ? 'Full Name' : 'الاسم الكامل'}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={200}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full min-h-[46px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 text-sm font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold text-slate-500 dark:text-slate-400">
                    {isEn ? 'Academic Year' : 'السنة الدراسية'}
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {resolvedGrades.map((g) => {
                      const selected = grade === g.id;
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => setGrade(g.id)}
                          className={`min-h-[48px] px-3.5 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                            selected
                              ? 'bg-teal-50 dark:bg-teal-950/60 border-teal-500 text-teal-700 dark:text-teal-300'
                              : 'bg-white dark:bg-slate-800/40 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-teal-400'
                          }`}
                        >
                          <span className="truncate">
                            {isEn ? g.badgeEn || g.badgeAr : g.badgeAr}
                          </span>
                          {selected && (
                            <Check className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-500 dark:text-slate-400">
                      {isEn ? 'Student Phone' : 'هاتف الطالب'}
                    </label>
                    <input
                      type="tel"
                      dir="ltr"
                      maxLength={50}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="010XXXXXXXX"
                      className="w-full min-h-[46px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 text-sm font-mono tabular-nums text-left text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-500 dark:text-slate-400">
                      {isEn ? 'Parent Phone' : 'هاتف ولي الأمر'}
                    </label>
                    <input
                      type="tel"
                      dir="ltr"
                      maxLength={50}
                      value={parentPhone}
                      onChange={(e) => setParentPhone(e.target.value)}
                      placeholder="011XXXXXXXX"
                      className="w-full min-h-[46px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 text-sm font-mono tabular-nums text-left text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-500 dark:text-slate-400">
                    {isEn ? 'Governorate' : 'المحافظة'}
                  </label>
                  <select
                    value={governorate}
                    onChange={(e) => setGovernorate(e.target.value)}
                    className="w-full min-h-[46px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 text-sm font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                  >
                    {EGYPT_GOVERNORATES.map((gov) => (
                      <option key={gov.ar} value={gov.ar}>
                        {isEn ? gov.en : gov.ar}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Personalize Card & Study Goal */}
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setCustomizeOpen((prev) => !prev)}
                    className="w-full min-h-[42px] flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300 hover:text-teal-600 dark:hover:text-teal-400 cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <SlidersHorizontal className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                      <span>{isEn ? 'Personalize Pass & Goal' : 'تخصيص البطاقة والهدف الدراسي'}</span>
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">
                      {customizeOpen ? '−' : '+'}
                    </span>
                  </button>

                  {customizeOpen && (
                    <div className="pt-4 space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-slate-500 dark:text-slate-400">
                            {isEn ? 'Title Badge' : 'اللقب المميز'}
                          </label>
                          <input
                            type="text"
                            maxLength={28}
                            value={custom.titleBadge}
                            onChange={(e) =>
                              setCustom((prev) => ({ ...prev, titleBadge: e.target.value }))
                            }
                            placeholder={isEn ? 'Honor Chemist' : 'كيميائي المستقبل'}
                            className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-slate-500 dark:text-slate-400">
                            {isEn ? 'Target Score' : 'الدرجة المستهدفة'}
                          </label>
                          <input
                            type="text"
                            maxLength={16}
                            dir="ltr"
                            value={custom.targetScore}
                            onChange={(e) =>
                              setCustom((prev) => ({ ...prev, targetScore: e.target.value }))
                            }
                            placeholder="60 / 60"
                            className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 text-xs font-mono font-bold text-center text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-xs font-bold text-slate-500 dark:text-slate-400">
                          {isEn ? 'Study Goal / Motto' : 'حلمك أو هدفك الدراسي'}
                        </label>
                        <input
                          type="text"
                          maxLength={60}
                          value={custom.studyGoal}
                          onChange={(e) =>
                            setCustom((prev) => ({ ...prev, studyGoal: e.target.value }))
                          }
                          placeholder={
                            isEn ? 'Top score in Chemistry (60/60)' : 'التقفيل في الكيمياء والوصول لكلية أحلامي'
                          }
                          className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-4">
                        <div className="flex items-center gap-2">
                          {(Object.keys(STUDENT_CARD_THEMES) as StudentCardThemeId[]).map(
                            (themeId) => {
                              const item = STUDENT_CARD_THEMES[themeId];
                              const selected = custom.cardTheme === themeId;
                              return (
                                <button
                                  key={themeId}
                                  type="button"
                                  onClick={() =>
                                    setCustom((prev) => ({ ...prev, cardTheme: themeId }))
                                  }
                                  title={isEn ? item.labelEn : item.label}
                                  aria-label={isEn ? item.labelEn : item.label}
                                  className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition-transform ${
                                    selected
                                      ? 'ring-2 ring-offset-2 ring-teal-500 dark:ring-offset-slate-900 scale-110'
                                      : ''
                                  }`}
                                >
                                  <span className={`w-6 h-6 rounded-full ${item.dotColor}`} />
                                </button>
                              );
                            }
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          {AVATAR_ICON_OPTIONS.map((iconId) => {
                            const selected = custom.avatarIcon === iconId;
                            return (
                              <button
                                key={iconId}
                                type="button"
                                onClick={() =>
                                  setCustom((prev) => ({ ...prev, avatarIcon: iconId }))
                                }
                                className={`w-9 h-9 rounded-xl border flex items-center justify-center cursor-pointer transition-colors ${
                                  selected
                                    ? 'border-teal-500 bg-teal-50 dark:bg-teal-950/60 text-teal-600 dark:text-teal-300'
                                    : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-teal-400'
                                }`}
                              >
                                {renderStudentAvatarIcon(iconId, 'w-4 h-4')}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <div className="pt-2 flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setSectionTab('grades')}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    {isEn ? 'View Grades' : 'عرض الدرجات'}
                  </button>
                  <button
                    type="submit"
                    disabled={uploadingPhoto}
                    className="min-h-[44px] px-7 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-bold shadow-sm flex items-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <Check className="w-4 h-4" />
                    <span>{isEn ? 'Save Changes' : 'حفظ التعديلات'}</span>
                  </button>
                </div>
              </form>

              {auth.currentUser && (
                <LinkPasswordSetup firebaseUser={auth.currentUser} variant="inline" />
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
