import React from 'react';
import { Sparkles, Atom, FlaskConical, Crown, Award, Flame } from 'lucide-react';

export type StudentCardThemeId = 'teal' | 'amber' | 'indigo' | 'emerald';
export type StudentAvatarIconId = 'atom' | 'flask' | 'crown' | 'award' | 'sparkles' | 'flame';

export interface StudentCustomProfile {
  titleBadge: string;
  studyGoal: string;
  targetScore: string;
  cardTheme: StudentCardThemeId;
  avatarIcon: StudentAvatarIconId;
}

export const DEFAULT_CUSTOM_PROFILE: StudentCustomProfile = {
  titleBadge: 'Honor Chemist',
  studyGoal: '60 / 60',
  targetScore: '60 / 60',
  cardTheme: 'teal',
  avatarIcon: 'atom',
};

export const STUDENT_CARD_THEMES: Record<
  StudentCardThemeId,
  {
    label: string;
    labelEn: string;
    cardBg: string;
    ringColor: string;
    accentText: string;
    dotColor: string;
  }
> = {
  teal: {
    label: 'فيروزي',
    labelEn: 'Obsidian Teal',
    cardBg: 'bg-gradient-to-br from-slate-950 via-slate-900 to-teal-950',
    ringColor: 'border-teal-500/30',
    accentText: 'text-teal-300',
    dotColor: 'bg-teal-500',
  },
  amber: {
    label: 'ذهبي',
    labelEn: 'Royal Gold',
    cardBg: 'bg-gradient-to-br from-slate-950 via-stone-900 to-amber-950',
    ringColor: 'border-amber-400/30',
    accentText: 'text-amber-300',
    dotColor: 'bg-amber-400',
  },
  indigo: {
    label: 'نيلي',
    labelEn: 'Midnight Indigo',
    cardBg: 'bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950',
    ringColor: 'border-indigo-400/30',
    accentText: 'text-indigo-300',
    dotColor: 'bg-indigo-500',
  },
  emerald: {
    label: 'زمردي',
    labelEn: 'Deep Emerald',
    cardBg: 'bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950',
    ringColor: 'border-emerald-400/30',
    accentText: 'text-emerald-300',
    dotColor: 'bg-emerald-500',
  },
};

export function renderStudentAvatarIcon(iconId: StudentAvatarIconId, className = 'w-6 h-6') {
  switch (iconId) {
    case 'flask':
      return <FlaskConical className={className} />;
    case 'crown':
      return <Crown className={className} />;
    case 'award':
      return <Award className={className} />;
    case 'sparkles':
      return <Sparkles className={className} />;
    case 'flame':
      return <Flame className={className} />;
    case 'atom':
    default:
      return <Atom className={className} />;
  }
}

export function loadStudentCustomProfile(studentId?: string): StudentCustomProfile {
  if (!studentId) return DEFAULT_CUSTOM_PROFILE;
  try {
    const raw = localStorage.getItem(`mm_profile_custom_${studentId}`);
    if (!raw) return DEFAULT_CUSTOM_PROFILE;
    const parsed = JSON.parse(raw);
    return {
      titleBadge: parsed.titleBadge || DEFAULT_CUSTOM_PROFILE.titleBadge,
      studyGoal: parsed.studyGoal || DEFAULT_CUSTOM_PROFILE.studyGoal,
      targetScore: parsed.targetScore || DEFAULT_CUSTOM_PROFILE.targetScore,
      cardTheme: STUDENT_CARD_THEMES[parsed.cardTheme as StudentCardThemeId]
        ? parsed.cardTheme
        : 'teal',
      avatarIcon: parsed.avatarIcon || 'atom',
    };
  } catch {
    return DEFAULT_CUSTOM_PROFILE;
  }
}

export function saveStudentCustomProfile(studentId: string, custom: StudentCustomProfile): void {
  try {
    localStorage.setItem(`mm_profile_custom_${studentId}`, JSON.stringify(custom));
  } catch {
    // ignore storage limits
  }
}
