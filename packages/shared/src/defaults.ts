import type {
  Category,
  CategorizationRule,
  DailyGoal,
  ScheduleRule,
  VaultSettings,
} from './types';

export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'prepa', name: 'Travail / Prépa', color: '#3B82F6', kind: 'productive', icon: 'book' },
  { id: 'notes', name: 'Cours & Notes', color: '#06B6D4', kind: 'productive', icon: 'pen' },
  { id: 'code', name: 'Code & TIPE', color: '#10B981', kind: 'productive', icon: 'code' },
  { id: 'orga', name: 'Organisation', color: '#A855F7', kind: 'neutral', icon: 'calendar' },
  { id: 'comm', name: 'Communication', color: '#F59E0B', kind: 'neutral', icon: 'message' },
  { id: 'social', name: 'Distraction / Réseaux', color: '#EF4444', kind: 'distraction', icon: 'flame' },
  { id: 'media', name: 'Vidéos & Jeux', color: '#F97316', kind: 'distraction', icon: 'play' },
  { id: 'other', name: 'Autre', color: '#71717A', kind: 'neutral', icon: 'circle' },
];

export const DEFAULT_RULES: CategorizationRule[] = [
  // Manual Kairos Focus Sessions (always Prépa)
  { id: 'r-focus-session', categoryId: 'prepa', platform: 'all', appPattern: 'kairos.focus.session', priority: 200 },

  // Browser title-based rules (high priority so Overleaf != YouTube/Gemini in Chrome/Brave/Edge)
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
  { id: 'r-chatgpt-web', categoryId: 'social', platform: 'windows', titlePattern: 'chatgpt', priority: 92 },

  // Travail / Prépa & SI / CAO (Windows + Android)
  { id: 'r-anki', categoryId: 'prepa', platform: 'all', appPattern: 'anki', priority: 85 },
  { id: 'r-pdfxchange', categoryId: 'prepa', platform: 'windows', appPattern: 'pdfxedit', priority: 85 },
  { id: 'r-inventor', categoryId: 'prepa', platform: 'windows', appPattern: 'inventor', priority: 85 },
  { id: 'r-word', categoryId: 'prepa', platform: 'windows', appPattern: 'winword', priority: 80 },
  { id: 'r-excel', categoryId: 'prepa', platform: 'windows', appPattern: 'excel', priority: 80 },
  { id: 'r-powerpnt', categoryId: 'prepa', platform: 'windows', appPattern: 'powerpnt', priority: 80 },
  { id: 'r-acrobat', categoryId: 'prepa', platform: 'windows', appPattern: 'acrobat', priority: 75 },
  { id: 'r-sumatra', categoryId: 'prepa', platform: 'windows', appPattern: 'sumatrapdf', priority: 75 },
  { id: 'r-geogebra', categoryId: 'prepa', platform: 'all', appPattern: 'geogebra', priority: 85 },
  { id: 'r-calc', categoryId: 'prepa', platform: 'windows', appPattern: 'calculatorapp', priority: 70 },

  // Cours & Prise de notes
  { id: 'r-samsung-notes', categoryId: 'notes', platform: 'android', appPattern: 'samsung.android.app.notes', priority: 85 },
  { id: 'r-onenote', categoryId: 'notes', platform: 'all', appPattern: 'onenote', priority: 85 },
  { id: 'r-obsidian', categoryId: 'notes', platform: 'all', appPattern: 'obsidian', priority: 85 },
  { id: 'r-gdocs', categoryId: 'notes', platform: 'android', appPattern: 'com.google.android.apps.docs.editors', priority: 84 },
  { id: 'r-gkeep', categoryId: 'notes', platform: 'android', appPattern: 'com.google.android.keep', priority: 80 },

  // Code & TIPE (Lenovo Legion)
  { id: 'r-vscode', categoryId: 'code', platform: 'windows', appPattern: 'code.exe', priority: 88 },
  { id: 'r-antigravity', categoryId: 'code', platform: 'windows', appPattern: 'antigravity', priority: 88 },
  { id: 'r-pycharm', categoryId: 'code', platform: 'windows', appPattern: 'pycharm', priority: 85 },
  { id: 'r-notepadpp', categoryId: 'code', platform: 'windows', appPattern: 'notepad++', priority: 80 },
  { id: 'r-github-desktop', categoryId: 'code', platform: 'windows', appPattern: 'githubdesktop', priority: 80 },
  { id: 'r-terminal', categoryId: 'code', platform: 'windows', appPattern: 'windowsterminal', priority: 80 },
  { id: 'r-virtualbox', categoryId: 'code', platform: 'windows', appPattern: 'virtualbox', priority: 80 },
  { id: 'r-wireshark', categoryId: 'code', platform: 'windows', appPattern: 'wireshark', priority: 80 },
  { id: 'r-python', categoryId: 'code', platform: 'windows', appPattern: 'python', priority: 75 },

  // Organisation & Outils
  { id: 'r-notion', categoryId: 'orga', platform: 'all', appPattern: 'notion', priority: 78 },
  { id: 'r-bitwarden', categoryId: 'orga', platform: 'all', appPattern: 'bitwarden', priority: 75 },
  { id: 'r-spark', categoryId: 'orga', platform: 'windows', appPattern: 'spark', priority: 75 },
  { id: 'r-outlook', categoryId: 'orga', platform: 'all', appPattern: 'outlook', priority: 75 },
  { id: 'r-gmail', categoryId: 'orga', platform: 'android', appPattern: 'com.google.android.gm', priority: 75 },
  { id: 'r-gcalendar', categoryId: 'orga', platform: 'android', appPattern: 'com.google.android.calendar', priority: 75 },
  { id: 'r-gdrive', categoryId: 'orga', platform: 'android', appPattern: 'com.google.android.apps.docs', priority: 74 },
  { id: 'r-gtranslate', categoryId: 'prepa', platform: 'android', appPattern: 'com.google.android.apps.translate', priority: 76 },
  { id: 'r-kdrive', categoryId: 'orga', platform: 'all', appPattern: 'kdrive', priority: 75 },
  { id: 'r-everything', categoryId: 'orga', platform: 'windows', appPattern: 'everything', priority: 70 },

  // Communication
  { id: 'r-beeper', categoryId: 'comm', platform: 'all', appPattern: 'beeper', priority: 80 },
  { id: 'r-whatsapp', categoryId: 'comm', platform: 'all', appPattern: 'whatsapp', priority: 75 },
  { id: 'r-discord', categoryId: 'comm', platform: 'all', appPattern: 'discord', priority: 75 },
  { id: 'r-messages', categoryId: 'comm', platform: 'all', appPattern: 'messaging', priority: 70 },
  { id: 'r-phone-link', categoryId: 'comm', platform: 'windows', appPattern: 'phoneexperiencehost', priority: 70 },

  // Distractions, Réseaux & IA
  { id: 'r-instagram', categoryId: 'social', platform: 'all', appPattern: 'instagram', priority: 90 },
  { id: 'r-tiktok', categoryId: 'social', platform: 'android', appPattern: 'musically', priority: 90 },
  { id: 'r-snapchat', categoryId: 'social', platform: 'android', appPattern: 'snapchat', priority: 90 },
  { id: 'r-x-twitter', categoryId: 'social', platform: 'all', appPattern: 'twitter', priority: 85 },
  { id: 'r-reddit', categoryId: 'social', platform: 'all', appPattern: 'reddit', priority: 85 },
  { id: 'r-gemini-android', categoryId: 'social', platform: 'android', appPattern: 'com.google.android.apps.bard', priority: 92 },
  { id: 'r-gemini-app', categoryId: 'social', platform: 'all', appPattern: 'gemini', priority: 91 },
  { id: 'r-gdiscover', categoryId: 'social', platform: 'android', appPattern: 'googlequicksearchbox.discover', priority: 90 },
  { id: 'r-chatgpt-app', categoryId: 'social', platform: 'all', appPattern: 'chatgpt', priority: 90 },

  // Vidéos, Musique & Jeux (Lenovo Legion + Android)
  { id: 'r-yt-android', categoryId: 'media', platform: 'android', appPattern: 'com.google.android.youtube', priority: 90 },
  { id: 'r-steam', categoryId: 'media', platform: 'windows', appPattern: 'steam', priority: 88 },
  { id: 'r-epic', categoryId: 'media', platform: 'windows', appPattern: 'epicgameslauncher', priority: 88 },
  { id: 'r-ets2', categoryId: 'media', platform: 'windows', appPattern: 'eurotrucks2', priority: 95 },
  { id: 'r-fs22', categoryId: 'media', platform: 'windows', appPattern: 'farmingsimulator', priority: 95 },
  { id: 'r-supermarket', categoryId: 'media', platform: 'windows', appPattern: 'supermarket', priority: 95 },
  { id: 'r-spotify', categoryId: 'media', platform: 'all', appPattern: 'spotify', priority: 75 },
  { id: 'r-vlc', categoryId: 'media', platform: 'windows', appPattern: 'vlc', priority: 75 },
  { id: 'r-obs', categoryId: 'media', platform: 'windows', appPattern: 'obs64', priority: 75 },
];

export const DEFAULT_GOALS: DailyGoal[] = [
  {
    id: 'goal-prepa-min',
    label: 'Travail / Prépa (PC + Tab)',
    targetType: 'kind',
    targetValue: 'productive',
    deviceScope: 'all',
    mode: 'min',
    targetMinutes: 240,
    enabled: true,
  },
  {
    id: 'goal-phone-distraction-max',
    label: 'Distractions Téléphone',
    targetType: 'kind',
    targetValue: 'distraction',
    deviceScope: 'phone',
    mode: 'max',
    targetMinutes: 45,
    enabled: true,
  },
  {
    id: 'goal-pc-distraction-max',
    label: 'Distractions PC',
    targetType: 'kind',
    targetValue: 'distraction',
    deviceScope: 'windows',
    mode: 'max',
    targetMinutes: 45,
    enabled: true,
  },
];

export const DEFAULT_SCHEDULE_RULES: ScheduleRule[] = [
  {
    id: 'sched-late-distraction',
    label: 'Distractions tardives (après 22h30)',
    type: 'too_late',
    cutoffTime: '22:30',
    kindFilter: 'distraction',
    deviceScope: 'all',
    thresholdMinutes: 5,
    enabled: true,
  },
  {
    id: 'sched-early-distraction',
    label: 'Distractions trop tôt (avant 08h00)',
    type: 'too_early',
    cutoffTime: '08:00',
    kindFilter: 'distraction',
    deviceScope: 'phone',
    thresholdMinutes: 5,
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
    scheduleRules: DEFAULT_SCHEDULE_RULES,
    privacy: {
      maskTitleKeywords: ['navigation privée', 'inprivate', 'incognito', 'banque', 'impots.gouv', 'bitwarden'],
      ignoredAppIds: ['LockApp.exe', 'SearchHost.exe', 'ShellExperienceHost.exe', 'com.sec.android.app.launcher'],
      afkThresholdSec: 180,
    },
    dailyRecap: {
      enabled: true,
      time: '21:30',
    },
  };
}
