import React, { useMemo, useState } from 'react';
import { Trophy, Search, BookOpen, CheckCircle2, Medal, Award, Filter, Users } from 'lucide-react';
import { HonorBoardEntry, Quiz, UserProfile, GradeLevel } from '../types';
import { SiteConfig, getResolvedGrades, getGradeDisplayName } from '../types/siteConfig';
import { useLanguage } from '../context/LanguageContext';

interface HonorBoardSectionProps {
  entries: HonorBoardEntry[];
  quizzes: Quiz[];
  siteConfig?: SiteConfig;
  currentUser?: UserProfile | null;
  variant?: 'landing' | 'portal';
  defaultGrade?: GradeLevel | 'all';
  onJoinOrPortal?: () => void;
}

interface RankedStudentRow {
  entry: HonorBoardEntry;
  displayScore: number;
  hasQuizScore: boolean;
  rank: number;
}

const AvatarBadge: React.FC<{ name: string; avatarUrl?: string; sizeClass?: string }> = ({
  name,
  avatarUrl,
  sizeClass = 'w-10 h-10 text-sm',
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const initial = (name || 'ط').trim().charAt(0).toUpperCase() || 'ط';

  if (avatarUrl && !imgFailed) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${sizeClass} rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-xl bg-teal-600/15 dark:bg-teal-500/20 text-teal-800 dark:text-teal-200 border border-teal-500/25 font-bold flex items-center justify-center shrink-0`}
    >
      {initial}
    </div>
  );
};

export const HonorBoardSection: React.FC<HonorBoardSectionProps> = ({
  entries,
  quizzes,
  siteConfig,
  currentUser,
  variant = 'landing',
  defaultGrade = 'all',
  onJoinOrPortal,
}) => {
  const { lang } = useLanguage();
  const isEn = lang === 'en';
  const resolvedGrades = useMemo(() => getResolvedGrades(siteConfig), [siteConfig]);

  const [selectedGrade, setSelectedGrade] = useState<string>(defaultGrade || 'all');
  const [selectedQuizId, setSelectedQuizId] = useState<string>('overall');
  const [searchQuery, setSearchQuery] = useState('');

  const availableQuizzes = useMemo(() => {
    if (selectedGrade === 'all') return quizzes;
    return quizzes.filter((q) => q.grade === selectedGrade);
  }, [quizzes, selectedGrade]);

  const activeQuizId = useMemo(() => {
    if (selectedQuizId === 'overall') return 'overall';
    const stillValid = availableQuizzes.some((q) => q.id === selectedQuizId);
    return stillValid ? selectedQuizId : 'overall';
  }, [availableQuizzes, selectedQuizId]);

  const rankedList = useMemo<RankedStudentRow[]>(() => {
    const q = searchQuery.trim().toLowerCase();

    const filtered = entries
      .filter((entry) => entry && entry.eligible !== false)
      .filter((entry) => {
        if (selectedGrade !== 'all' && entry.grade !== selectedGrade) return false;
        if (q) {
          const matchName = entry.name.toLowerCase().includes(q);
          const matchGov = (entry.governorate || '').toLowerCase().includes(q);
          if (!matchName && !matchGov) return false;
        }
        return true;
      });

    const mapped = filtered
      .map((entry) => {
        if (activeQuizId === 'overall') {
          return {
            entry,
            displayScore: Math.max(0, Math.min(100, Math.round(Number(entry.score) || 0))),
            hasQuizScore: (entry.attemptedQuizzesCount || 0) > 0 || (entry.score || 0) > 0,
          };
        }
        const rawQuizVal = entry.quizScores?.[activeQuizId];
        const hasQuizScore = typeof rawQuizVal === 'number' && Number.isFinite(rawQuizVal);
        return {
          entry,
          displayScore: hasQuizScore ? Math.max(0, Math.min(100, Math.round(rawQuizVal))) : 0,
          hasQuizScore,
        };
      })
      .filter((row) => {
        if (activeQuizId !== 'overall') {
          return row.hasQuizScore;
        }
        return true;
      });

    mapped.sort((a, b) => {
      if (b.displayScore !== a.displayScore) return b.displayScore - a.displayScore;
      if (b.entry.passedQuizzesCount !== a.entry.passedQuizzesCount) {
        return b.entry.passedQuizzesCount - a.entry.passedQuizzesCount;
      }
      if (b.entry.watchedLecturesCount !== a.entry.watchedLecturesCount) {
        return b.entry.watchedLecturesCount - a.entry.watchedLecturesCount;
      }
      return a.entry.name.localeCompare(b.entry.name, 'ar');
    });

    return mapped.map((item, idx) => ({
      ...item,
      rank: idx + 1,
    }));
  }, [entries, selectedGrade, activeQuizId, searchQuery]);

  const topThree = useMemo(
    () => rankedList.filter((r) => r.displayScore > 0).slice(0, 3),
    [rankedList]
  );

  const currentUserRow = useMemo(() => {
    if (!currentUser || currentUser.role === 'teacher') return null;
    return rankedList.find((r) => r.entry.id === currentUser.id) || null;
  }, [currentUser, rankedList]);

  const activeQuizTitle = useMemo(() => {
    if (activeQuizId === 'overall') return null;
    return quizzes.find((qz) => qz.id === activeQuizId)?.title || null;
  }, [activeQuizId, quizzes]);

  const getScoreColorClass = (score: number) => {
    if (score >= 85) return 'text-emerald-600 dark:text-emerald-400';
    if (score >= 65) return 'text-teal-600 dark:text-teal-400';
    if (score >= 50) return 'text-amber-600 dark:text-amber-400';
    return 'text-slate-500 dark:text-slate-400';
  };

  const getScoreBarClass = (score: number) => {
    if (score >= 85) return 'bg-emerald-500';
    if (score >= 65) return 'bg-teal-500';
    if (score >= 50) return 'bg-amber-500';
    return 'bg-slate-400 dark:bg-slate-600';
  };

  const content = (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <div className="text-xs font-bold tracking-wide text-teal-700 dark:text-teal-400 flex items-center gap-2">
            <Trophy className="w-4 h-4 text-amber-500 shrink-0" />
            <span>
              {isEn
                ? 'Official Student Honor Roll · Live Grades'
                : 'لوحة الشرف الرسمية · درجات جميع الطلاب'}
            </span>
          </div>
          <h2
            className={`${
              variant === 'landing' ? 'text-2xl sm:text-4xl' : 'text-xl sm:text-2xl'
            } font-extrabold font-kufi text-slate-900 dark:text-white tracking-tight`}
          >
            {isEn
              ? 'Top Achievers & Student Exam Standings'
              : 'ترتيب ودرجات طلاب المنصة في الامتحانات'}
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            {isEn
              ? 'Public transparent scoreboard updated automatically after every exam attempt across all secondary grades.'
              : 'ترتيب شفاف ومباشر لدرجات الطلاب في جميع الامتحانات والمعدل التراكمي — يتحدث تلقائياً فور تسليم كل اختبار.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-slate-600 dark:text-slate-400 font-mono tabular-nums">
          <span className="flex items-center gap-1.5">
            <Users className="w-4 h-4 text-teal-600 dark:text-teal-400" />
            {isEn ? `${rankedList.length} Students` : `${rankedList.length} طالب`}
          </span>
          {variant === 'landing' && onJoinOrPortal && (
            <button
              type="button"
              onClick={onJoinOrPortal}
              className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-sans font-bold text-xs cursor-pointer transition-colors"
            >
              {currentUser
                ? isEn
                  ? 'Open My Portal'
                  : 'دخول منصة الطالب'
                : isEn
                ? 'Join & Compete'
                : 'انضم ونافس في الترتيب'}
            </button>
          )}
        </div>
      </div>

      {/* Current Logged-in Student Rank Spotlight */}
      {currentUserRow && (
        <div className="p-4 sm:p-5 rounded-2xl bg-teal-50/80 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-teal-600 text-white font-mono font-extrabold text-base flex items-center justify-center shrink-0 tabular-nums">
              #{currentUserRow.rank}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                {currentUserRow.entry.name}
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300">
                {isEn
                  ? `Your rank: #${currentUserRow.rank} of ${rankedList.length} · ${getGradeDisplayName(
                      currentUserRow.entry.grade,
                      siteConfig,
                      'en'
                    )}`
                  : `ترتيبك الحالي: المركز ${currentUserRow.rank} من ${rankedList.length} · ${getGradeDisplayName(
                      currentUserRow.entry.grade,
                      siteConfig,
                      'ar'
                    )}`}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-5 font-mono tabular-nums text-xs sm:text-sm shrink-0">
            <div>
              <span className="text-slate-500 dark:text-slate-400 font-sans block text-[11px]">
                {activeQuizTitle
                  ? isEn
                    ? 'Exam Score'
                    : 'درجة الامتحان'
                  : isEn
                  ? 'Cumulative GPA'
                  : 'المعدل التراكمي'}
              </span>
              <span className="font-extrabold text-lg text-teal-700 dark:text-teal-300">
                {currentUserRow.displayScore}%
              </span>
            </div>
            <div className="h-8 w-px bg-teal-200 dark:bg-teal-800" />
            <div>
              <span className="text-slate-500 dark:text-slate-400 font-sans block text-[11px]">
                {isEn ? 'Exams Passed' : 'امتحانات مجتازة'}
              </span>
              <span className="font-extrabold text-lg text-slate-900 dark:text-white">
                {currentUserRow.entry.passedQuizzesCount}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Filter Bar: Grade Tabs + Exam Filter + Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        {/* Grade Filter Segmented Tabs */}
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setSelectedGrade('all')}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
              selectedGrade === 'all'
                ? 'bg-white dark:bg-slate-800 text-teal-700 dark:text-teal-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {isEn ? 'All Grades' : 'كل الصفوف'}
          </button>
          {resolvedGrades.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => setSelectedGrade(g.id)}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                selectedGrade === g.id
                  ? 'bg-white dark:bg-slate-800 text-teal-700 dark:text-teal-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {isEn ? g.badgeEn || g.badgeAr : g.badgeAr}
            </button>
          ))}
        </div>

        {/* Exam Selector + Name Search */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          {availableQuizzes.length > 0 && (
            <div className="relative flex items-center">
              <Filter className="w-4 h-4 text-slate-400 absolute start-3 pointer-events-none" />
              <select
                value={activeQuizId}
                onChange={(e) => setSelectedQuizId(e.target.value)}
                aria-label={isEn ? 'Filter by Exam' : 'عرض درجات امتحان محدد'}
                className="min-h-[42px] w-full sm:w-56 ps-9 pe-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200 focus:outline-hidden focus:border-teal-500 cursor-pointer"
              >
                <option value="overall">
                  {isEn ? 'Cumulative Score (All Exams)' : 'المعدل العام (جميع الامتحانات)'}
                </option>
                {availableQuizzes.map((qz) => (
                  <option key={qz.id} value={qz.id}>
                    {qz.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isEn ? 'Search student or city...' : 'ابحث باسم الطالب أو المحافظة...'}
              className="min-h-[42px] w-full sm:w-60 ps-9 pe-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100 focus:outline-hidden focus:border-teal-500"
            />
          </div>
        </div>
      </div>

      {/* Top 3 Honor Podium */}
      {topThree.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {topThree.map((row) => {
            const isFirst = row.rank === 1;
            const isSecond = row.rank === 2;
            const gradeLabel = getGradeDisplayName(
              row.entry.grade,
              siteConfig,
              isEn ? 'en' : 'ar'
            );
            const isSelf = currentUser?.id === row.entry.id;

            return (
              <div
                key={row.entry.id}
                className={`p-5 rounded-2xl border flex flex-col justify-between gap-4 transition-colors ${
                  isFirst
                    ? 'bg-amber-50/70 dark:bg-amber-950/25 border-amber-300 dark:border-amber-700/70'
                    : isSecond
                    ? 'bg-slate-50/90 dark:bg-slate-900 border-slate-300 dark:border-slate-700'
                    : 'bg-orange-50/50 dark:bg-orange-950/20 border-orange-200 dark:border-orange-900/60'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <AvatarBadge
                      name={row.entry.name}
                      avatarUrl={row.entry.avatarUrl}
                      sizeClass="w-12 h-12 text-base"
                    />
                    <div className="min-w-0">
                      <div className="text-[11px] font-mono font-bold text-slate-500 dark:text-slate-400 uppercase tabular-nums">
                        {isEn
                          ? `Rank #${row.rank}`
                          : row.rank === 1
                          ? 'المركز الأول'
                          : row.rank === 2
                          ? 'المركز الثاني'
                          : 'المركز الثالث'}
                        {isSelf ? (isEn ? ' · You' : ' · أنت') : ''}
                      </div>
                      <h3 className="text-base font-extrabold text-slate-900 dark:text-white truncate">
                        {row.entry.name}
                      </h3>
                      <div className="text-xs text-slate-600 dark:text-slate-400 truncate">
                        {gradeLabel}
                        {row.entry.governorate ? ` · ${row.entry.governorate}` : ''}
                      </div>
                    </div>
                  </div>

                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      isFirst
                        ? 'bg-amber-400 text-slate-950'
                        : isSecond
                        ? 'bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-100'
                        : 'bg-orange-200 dark:bg-orange-900/70 text-orange-900 dark:text-orange-200'
                    }`}
                  >
                    {isFirst ? <Trophy className="w-5 h-5" /> : <Medal className="w-5 h-5" />}
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs text-slate-600 dark:text-slate-400">
                      {activeQuizTitle
                        ? activeQuizTitle
                        : isEn
                        ? `${row.entry.passedQuizzesCount} exams passed`
                        : `اجتاز ${row.entry.passedQuizzesCount} امتحان`}
                    </span>
                    <span
                      className={`text-2xl font-extrabold font-mono tabular-nums ${getScoreColorClass(
                        row.displayScore
                      )}`}
                    >
                      {row.displayScore}%
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${getScoreBarClass(row.displayScore)}`}
                      style={{ width: `${row.displayScore}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Full Ranked Students Directory */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        {rankedList.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-start border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                  <th className="py-3.5 px-4 text-start w-20">{isEn ? 'Rank' : 'الترتيب'}</th>
                  <th className="py-3.5 px-4 text-start">{isEn ? 'Student' : 'الطالب'}</th>
                  <th className="py-3.5 px-4 text-start hidden sm:table-cell">
                    {isEn ? 'Lectures' : 'الحصص'}
                  </th>
                  <th className="py-3.5 px-4 text-start hidden md:table-cell">
                    {isEn ? 'Exams Passed' : 'الامتحانات'}
                  </th>
                  <th className="py-3.5 px-4 text-end w-44">
                    {activeQuizTitle ? (isEn ? 'Exam Score' : 'درجة الامتحان') : isEn ? 'Score' : 'النسبة'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rankedList.map((row) => {
                  const gradeLabel = getGradeDisplayName(
                    row.entry.grade,
                    siteConfig,
                    isEn ? 'en' : 'ar'
                  );
                  const isSelf = currentUser?.id === row.entry.id;

                  return (
                    <tr
                      key={row.entry.id}
                      className={`transition-colors ${
                        isSelf
                          ? 'bg-teal-50/70 dark:bg-teal-950/35'
                          : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="py-3.5 px-4 font-mono tabular-nums font-extrabold text-sm">
                        <span
                          className={`inline-flex items-center justify-center w-8 h-8 rounded-lg ${
                            row.rank === 1
                              ? 'bg-amber-400 text-slate-950'
                              : row.rank === 2
                              ? 'bg-slate-200 dark:bg-slate-700 text-slate-900 dark:text-white'
                              : row.rank === 3
                              ? 'bg-orange-200 dark:bg-orange-900/70 text-orange-950 dark:text-orange-100'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          #{row.rank}
                        </span>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3 min-w-0">
                          <AvatarBadge
                            name={row.entry.name}
                            avatarUrl={row.entry.avatarUrl}
                            sizeClass="w-9 h-9 text-xs"
                          />
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-slate-900 dark:text-white truncate flex items-center gap-1.5">
                              <span className="truncate">{row.entry.name}</span>
                              {isSelf && (
                                <span className="text-[11px] font-bold text-teal-600 dark:text-teal-400 shrink-0">
                                  {isEn ? '(You)' : '(أنت)'}
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {gradeLabel}
                              {row.entry.governorate ? ` · ${row.entry.governorate}` : ''}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 hidden sm:table-cell text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        <span className="inline-flex items-center gap-1.5">
                          <BookOpen className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                          {row.entry.watchedLecturesCount}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 hidden md:table-cell text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        <span className="inline-flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          {row.entry.passedQuizzesCount}
                          {row.entry.attemptedQuizzesCount > row.entry.passedQuizzesCount
                            ? ` / ${row.entry.attemptedQuizzesCount}`
                            : ''}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-end">
                        <div className="inline-flex flex-col items-end gap-1 min-w-[92px]">
                          <span
                            className={`text-sm sm:text-base font-extrabold font-mono tabular-nums ${getScoreColorClass(
                              row.displayScore
                            )}`}
                          >
                            {row.displayScore}%
                          </span>
                          <div className="w-24 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${getScoreBarClass(row.displayScore)}`}
                              style={{ width: `${row.displayScore}%` }}
                            />
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-10 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/50 text-amber-500 flex items-center justify-center mx-auto">
              <Award className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold font-kufi text-slate-900 dark:text-white">
              {activeQuizTitle
                ? isEn
                  ? 'No scores recorded for this exam yet'
                  : 'لم يتم تسجيل درجات لهذا الامتحان حتى الآن'
                : isEn
                ? 'Honor Roll updates automatically as students complete exams'
                : 'ستظهر درجات وترتيب الطلاب هنا تلقائياً فور إتمامهم للامتحانات'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {isEn
                ? 'Try clearing filters or selecting All Grades to see all enrolled students.'
                : 'جرّب مسح البحث أو اختيار "كل الصفوف" لعرض جميع الطلاب المسجلين ونتائجهم.'}
            </p>
          </div>
        )}
      </div>
    </div>
  );

  if (variant === 'portal') {
    return content;
  }

  return (
    <section
      id="honor-board"
      className="py-16 sm:py-24 bg-[#fafffb] dark:bg-slate-950 border-t border-slate-200/70 dark:border-slate-800/80 transition-colors"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">{content}</div>
    </section>
  );
};
