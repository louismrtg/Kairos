import type { Category, CategorizationRule, DailyGoal, VaultSettings } from './types';

export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'prepa', name: 'Travail / Prépa', color: '#4F46E5', kind: 'productive', icon: 'book' },
  { id: 'notes', name: 'Cours & Prise de notes', color: '#0EA5E9', kind: 'productive', icon: 'pen' },
  { id: 'code', name: 'Code & TIPE', color: '#10B981', kind: 'productive', icon: 'code' },
  { id: 'orga', name: 'Organisation', color: '#8B5CF6', kind: 'neutral', icon: 'calendar' },
  { id: 'comm', name: 'Communication', color: '#F59E0B', kind: 'neutral', icon: 'message' },
  { id: 'social', name: 'Distraction / Réseaux', color: '#EF4444', kind: 'distraction', icon: 'flame' },
  { id: 'media', name: 'Vidéos & Jeux', color: '#EC4899', kind: 'distraction', icon: 'play' },
  { id: 'other', name: 'Autre', color: '#64748B', kind: 'neutral', icon: 'circle' },
];

export const DEFAULT_RULES: CategorizationRule[] = [
  // Browser title-based rules (high priority so YouTube != Overleaf in Chrome!)
  { id: 'r-overleaf', categoryId: 'prepa', platform: 'windows', titlePattern: 'overleaf', priority: 100 },
  { id: 'r-bibmath', categoryId: 'prepa', platform: 'windows', titlePattern: 'bibmath', priority: 100 },
  { id: 'r-cahier-prepa', categoryId: 'prepa', platform: 'windows', titlePattern: 'cahier-de-prepa', priority: 100 },
  { id: 'r-wolfram', categoryId: 'prepa', platform: 'windows', titlePattern: 'wolfram', priority: 95 },
  { id: 'r-youtube', categoryId: 'media', platform: 'windows', titlePattern: 'youtube', priority: 90 },
  { id: 'r-twitch', categoryId: 'media', platform: 'windows', titlePattern: 'twitch', priority: 95 },
  { id: 'r-netflix', categoryId: 'media', platform: 'windows', titlePattern: 'netflix', priority: 95 },
  { id: 'r-insta-web', categoryId: 'social', platform: 'windows', titlePattern: 'instagram', priority: 95 },
  { id: 'r-tiktok-web', categoryId: 'social', platform: 'windows', titlePattern: 'tiktok', priority: 95 },
  { id: 'r-gemini-web', categoryId: 'social', platform: 'windows', titlePattern: 'gemini', priority: 92 },

  // Dedicated Prépa / Notes / Code apps (Windows + Android)
  { id: 'r-anki', categoryId: 'prepa', platform: 'all', appPattern: 'anki', priority: 80 },
  { id: 'r-samsung-notes', categoryId: 'notes', platform: 'android', appPattern: 'samsung.android.app.notes', priority: 85 },
  { id: 'r-onenote', categoryId: 'notes', platform: 'all', appPattern: 'onenote', priority: 80 },
  { id: 'r-obsidian', categoryId: 'notes', platform: 'all', appPattern: 'obsidian', priority: 80 },
  { id: 'r-notion', categoryId: 'orga', platform: 'all', appPattern: 'notion', priority: 75 },
  { id: 'r-acrobat', categoryId: 'prepa', platform: 'windows', appPattern: 'acrobat', priority: 70 },
  { id: 'r-sumatra', categoryId: 'prepa', platform: 'windows', appPattern: 'sumatrapdf', priority: 70 },
  { id: 'r-vscode', categoryId: 'code', platform: 'windows', appPattern: 'code.exe', priority: 85 },
  { id: 'r-pycharm', categoryId: 'code', platform: 'windows', appPattern: 'pycharm', priority: 85 },
  { id: 'r-terminal', categoryId: 'code', platform: 'windows', appPattern: 'windowsterminal', priority: 75 },
  { id: 'r-geogebra', categoryId: 'prepa', platform: 'all', appPattern: 'geogebra', priority: 80 },

  // Communication
  { id: 'r-whatsapp', categoryId: 'comm', platform: 'all', appPattern: 'whatsapp', priority: 70 },
  { id: 'r-discord', categoryId: 'comm', platform: 'all', appPattern: 'discord', priority: 70 },
  { id: 'r-messages', categoryId: 'comm', platform: 'android', appPattern: 'messaging', priority: 65 },

  // Distractions & Media (Android + Windows)
  { id: 'r-instagram', categoryId: 'social', platform: 'android', appPattern: 'com.instagram.android', priority: 90 },
  { id: 'r-tiktok', categoryId: 'social', platform: 'android', appPattern: 'musically', priority: 90 },
  { id: 'r-snapchat', categoryId: 'social', platform: 'android', appPattern: 'snapchat', priority: 90 },
  { id: 'r-x-twitter', categoryId: 'social', platform: 'all', appPattern: 'twitter', priority: 85 },
  { id: 'r-reddit', categoryId: 'social', platform: 'all', appPattern: 'reddit', priority: 85 },
  { id: 'r-yt-android', categoryId: 'media', platform: 'android', appPattern: 'com.google.android.youtube', priority: 90 },
  { id: 'r-gemini-android', categoryId: 'social', platform: 'android', appPattern: 'com.google.android.apps.bard', priority: 92 },
  { id: 'r-gemini-app', categoryId: 'social', platform: 'all', appPattern: 'gemini', priority: 91 },
  { id: 'r-steam', categoryId: 'media', platform: 'windows', appPattern: 'steam', priority: 85 },
];

export const DEFAULT_GOALS: DailyGoal[] = [
  {
    id: 'goal-prepa-min',
    label: 'Travail / Prépa (minimum)',
    targetType: 'kind',
    targetValue: 'productive',
    mode: 'min',
    targetMinutes: 240, // 4h/jour par défaut
    enabled: true,
  },
  {
    id: 'goal-distraction-max',
    label: 'Distractions & Réseaux (limite)',
    targetType: 'kind',
    targetValue: 'distraction',
    mode: 'max',
    targetMinutes: 45, // max 45 min/jour par défaut
    enabled: true,
  },
];

export function createDefaultVaultSettings(): VaultSettings {
  return {
    version: 1,
    timeZone: 'Europe/Paris',
    categories: DEFAULT_CATEGORIES,
    rules: DEFAULT_RULES,
    goals: DEFAULT_GOALS,
    privacy: {
      maskTitleKeywords: ['navigation privée', 'inprivate', 'incognito', 'banque', 'impots.gouv'],
      ignoredAppIds: ['LockApp.exe', 'SearchHost.exe', 'com.sec.android.app.launcher'],
      afkThresholdSec: 180,
    },
    dailyRecap: {
      enabled: true,
      time: '21:30',
    },
  };
}
