import { useState } from 'react';
import {
  DEFAULT_SCHEDULE_RULES,
  formatDurationFr,
  type CategorizationRule,
  type DailyGoal,
  type DailySummary,
  type GoalDeviceScope,
  type ScheduleRule,
  type VaultSettings,
} from '@kairos/shared';
import { Bell, Clock, Plus, Shield, Target, Trash2 } from 'lucide-react';
import { configureDailyRecap, sendTestNotification } from '@/lib/nativeBridge';

interface Props {
  settings: VaultSettings;
  summary: DailySummary;
  onSaveSettings: (next: VaultSettings) => Promise<void>;
  saving: boolean;
}

const SCOPE_LABELS: Record<GoalDeviceScope, string> = {
  all: 'Tous appareils',
  windows: 'PC (Windows)',
  phone: 'Téléphone',
  tablet: 'Tablette',
};

export function GoalsAndRulesTab({ settings, summary, onSaveSettings, saving }: Props) {
  const [newRuleApp, setNewRuleApp] = useState('');
  const [newRuleTitle, setNewRuleTitle] = useState('');
  const [newRulePlatform, setNewRulePlatform] = useState<'all' | 'windows' | 'android'>('all');
  const [newRuleCat, setNewRuleCat] = useState(settings.categories[0]?.id ?? 'prepa');

  const [newGoalLabel, setNewGoalLabel] = useState('');
  const [newGoalMode, setNewGoalMode] = useState<'min' | 'max'>('max');
  const [newGoalMinutes, setNewGoalMinutes] = useState(45);
  const [newGoalKind, setNewGoalKind] = useState('distraction');
  const [newGoalScope, setNewGoalScope] = useState<GoalDeviceScope>('phone');

  const [newSchedLabel, setNewSchedLabel] = useState('');
  const [newSchedType, setNewSchedType] = useState<'too_late' | 'too_early'>('too_late');
  const [newSchedTime, setNewSchedTime] = useState('22:30');
  const [newSchedKind, setNewSchedKind] = useState<'all' | 'productive' | 'distraction'>('distraction');
  const [newSchedScope, setNewSchedScope] = useState<GoalDeviceScope>('phone');

  const scheduleRules = settings.scheduleRules ?? DEFAULT_SCHEDULE_RULES;

  const handleToggleRecap = async (enabled: boolean, time: string) => {
    const next: VaultSettings = {
      ...settings,
      dailyRecap: { enabled, time },
    };
    await onSaveSettings(next);
    await configureDailyRecap(enabled, time);
  };

  const handleTestNotif = async () => {
    const focus = summary.focusScore !== null ? `${summary.focusScore}%` : 'N/A';
    await sendTestNotification(
      'Récap Kairos — Aujourd’hui',
      `Prépa : ${formatDurationFr(summary.productiveSec)} · Distractions : ${formatDurationFr(summary.distractionSec)} · Focus : ${focus}`
    );
  };

  const handleAddGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGoalLabel.trim()) return;
    const goal: DailyGoal = {
      id: `goal-${Date.now()}`,
      label: newGoalLabel.trim(),
      targetType: 'kind',
      targetValue: newGoalKind,
      deviceScope: newGoalScope,
      mode: newGoalMode,
      targetMinutes: Math.max(5, Number(newGoalMinutes) || 45),
      enabled: true,
    };
    await onSaveSettings({ ...settings, goals: [...settings.goals, goal] });
    setNewGoalLabel('');
  };

  const handleUpdateGoal = async (id: string, patch: Partial<DailyGoal>) => {
    await onSaveSettings({
      ...settings,
      goals: settings.goals.map((g) => (g.id === id ? { ...g, ...patch } : g)),
    });
  };

  const handleDeleteGoal = async (id: string) => {
    await onSaveSettings({
      ...settings,
      goals: settings.goals.filter((g) => g.id !== id),
    });
  };

  const handleAddScheduleRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const label =
      newSchedLabel.trim() ||
      `${newSchedType === 'too_late' ? 'Usage tardif après' : 'Usage trop tôt avant'} ${newSchedTime}`;
    const rule: ScheduleRule = {
      id: `sched-${Date.now()}`,
      label,
      type: newSchedType,
      cutoffTime: newSchedTime,
      kindFilter: newSchedKind,
      deviceScope: newSchedScope,
      thresholdMinutes: 5,
      enabled: true,
    };
    await onSaveSettings({ ...settings, scheduleRules: [...scheduleRules, rule] });
    setNewSchedLabel('');
  };

  const handleUpdateScheduleRule = async (id: string, patch: Partial<ScheduleRule>) => {
    await onSaveSettings({
      ...settings,
      scheduleRules: scheduleRules.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    });
  };

  const handleDeleteScheduleRule = async (id: string) => {
    await onSaveSettings({
      ...settings,
      scheduleRules: scheduleRules.filter((r) => r.id !== id),
    });
  };

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRuleApp.trim() && !newRuleTitle.trim()) return;
    const rule: CategorizationRule = {
      id: `rule-${Date.now()}`,
      categoryId: newRuleCat,
      platform: newRulePlatform,
      appPattern: newRuleApp.trim() || undefined,
      titlePattern: newRuleTitle.trim() || undefined,
      priority: 110,
    };
    await onSaveSettings({ ...settings, rules: [rule, ...settings.rules] });
    setNewRuleApp('');
    setNewRuleTitle('');
  };

  const handleDeleteRule = async (id: string) => {
    await onSaveSettings({
      ...settings,
      rules: settings.rules.filter((r) => r.id !== id),
    });
  };

  const catMap = new Map(settings.categories.map((c) => [c.id, c]));
  const progressByGoalId = new Map(summary.goalProgress.map((gp) => [gp.goal.id, gp]));
  const violationByRuleId = new Map(summary.scheduleViolations.map((sv) => [sv.rule.id, sv]));

  return (
    <div className="space-y-5">
      {/* 1. PER-DEVICE DAILY GOALS (PC / Phone / Tablet / All) */}
      <section className="rounded-xl glass-card p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Target className="w-4 h-4 text-zinc-400" />
          <div>
            <h2 className="text-sm font-semibold text-white">
              Objectifs par appareil (PC, Téléphone, Tablette)
            </h2>
            <p className="text-xs text-zinc-500">
              Active, modifie la durée ou l’appareil de chaque objectif. Utilisé pour colorer le calendrier.
            </p>
          </div>
        </div>

        <div className="space-y-2">
          {settings.goals.map((g) => {
            const gp = progressByGoalId.get(g.id);
            return (
              <div
                key={g.id}
                className="rounded-lg bg-[#050507] border border-zinc-800 p-3 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <input
                      type="checkbox"
                      checked={g.enabled}
                      onChange={(e) => void handleUpdateGoal(g.id, { enabled: e.target.checked })}
                      className="rounded border-zinc-700 bg-zinc-900"
                    />
                    <span className="text-xs font-medium text-zinc-100">{g.label}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={g.deviceScope ?? 'all'}
                      onChange={(e) =>
                        void handleUpdateGoal(g.id, {
                          deviceScope: e.target.value as GoalDeviceScope,
                        })
                      }
                      className="rounded bg-zinc-900 border border-zinc-800 px-2 py-1 text-[11px] text-zinc-300"
                    >
                      {Object.entries(SCOPE_LABELS).map(([k, lbl]) => (
                        <option key={k} value={k}>
                          {lbl}
                        </option>
                      ))}
                    </select>

                    <select
                      value={g.mode}
                      onChange={(e) =>
                        void handleUpdateGoal(g.id, { mode: e.target.value as 'min' | 'max' })
                      }
                      className="rounded bg-zinc-900 border border-zinc-800 px-2 py-1 text-[11px] text-zinc-300"
                    >
                      <option value="min">≥ min</option>
                      <option value="max">≤ max</option>
                    </select>

                    <input
                      type="number"
                      min={5}
                      max={720}
                      value={g.targetMinutes}
                      onChange={(e) =>
                        void handleUpdateGoal(g.id, {
                          targetMinutes: Math.max(5, Number(e.target.value) || 30),
                        })
                      }
                      className="w-16 rounded bg-zinc-900 border border-zinc-800 px-2 py-1 text-[11px] font-mono text-zinc-200 text-right"
                      title="Durée en minutes"
                    />
                    <span className="text-[11px] text-zinc-500">min</span>

                    <button
                      type="button"
                      onClick={() => void handleDeleteGoal(g.id)}
                      className="text-zinc-500 hover:text-red-400 p-1"
                      title="Supprimer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {gp && g.enabled && (
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] font-mono tabular-nums text-zinc-400">
                      <span>Aujourd’hui : {formatDurationFr(gp.actualMinutes * 60)}</span>
                      <span className={gp.achieved ? 'text-emerald-400' : 'text-red-400'}>
                        {gp.achieved ? 'Respecté' : 'Non respecté'}
                      </span>
                    </div>
                    <div className="h-1 rounded-full bg-zinc-900 overflow-hidden">
                      <div
                        style={{ width: `${gp.progressPercent}%` }}
                        className={`h-full ${gp.achieved ? 'bg-emerald-500' : 'bg-red-500'}`}
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <form onSubmit={handleAddGoal} className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-2">
          <input
            type="text"
            placeholder="Nom (ex: Tablette cours ≥ 2h)"
            value={newGoalLabel}
            onChange={(e) => setNewGoalLabel(e.target.value)}
            className="sm:col-span-3 rounded-lg bg-[#050507] border border-zinc-800 px-3 py-2 text-xs text-white"
          />
          <select
            value={newGoalScope}
            onChange={(e) => setNewGoalScope(e.target.value as GoalDeviceScope)}
            className="sm:col-span-2 rounded-lg bg-[#050507] border border-zinc-800 px-2 py-2 text-xs text-zinc-200"
          >
            {Object.entries(SCOPE_LABELS).map(([k, lbl]) => (
              <option key={k} value={k}>
                {lbl}
              </option>
            ))}
          </select>
          <select
            value={newGoalKind}
            onChange={(e) => setNewGoalKind(e.target.value)}
            className="sm:col-span-2 rounded-lg bg-[#050507] border border-zinc-800 px-2 py-2 text-xs text-zinc-200"
          >
            <option value="productive">Travail / Prépa</option>
            <option value="distraction">Distractions</option>
            <option value="neutral">Neutre</option>
          </select>
          <select
            value={newGoalMode}
            onChange={(e) => setNewGoalMode(e.target.value as 'min' | 'max')}
            className="sm:col-span-2 rounded-lg bg-[#050507] border border-zinc-800 px-2 py-2 text-xs text-zinc-200"
          >
            <option value="min">Au moins (≥)</option>
            <option value="max">Maximum (≤)</option>
          </select>
          <input
            type="number"
            min={5}
            max={720}
            value={newGoalMinutes}
            onChange={(e) => setNewGoalMinutes(Number(e.target.value))}
            className="sm:col-span-2 rounded-lg bg-[#050507] border border-zinc-800 px-2.5 py-2 text-xs text-white font-mono"
            title="Minutes"
          />
          <button
            type="submit"
            disabled={saving}
            className="sm:col-span-1 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 flex items-center justify-center py-2"
            title="Ajouter"
          >
            <Plus className="w-4 h-4" />
          </button>
        </form>
      </section>

      {/* 2. SCHEDULE RULES (TOO EARLY / TOO LATE) */}
      <section className="rounded-xl glass-card p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-zinc-400" />
          <div>
            <h2 className="text-sm font-semibold text-white">
              Usages trop tôt & usages tardifs
            </h2>
            <p className="text-xs text-zinc-500">
              Signale automatiquement les usages avant une heure trop matinale ou après une heure tardive.
            </p>
          </div>
        </div>

        <div className="space-y-2">
          {scheduleRules.map((r) => {
            const sv = violationByRuleId.get(r.id);
            return (
              <div
                key={r.id}
                className="rounded-lg bg-[#050507] border border-zinc-800 p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <input
                    type="checkbox"
                    checked={r.enabled}
                    onChange={(e) =>
                      void handleUpdateScheduleRule(r.id, { enabled: e.target.checked })
                    }
                    className="rounded border-zinc-700 bg-zinc-900"
                  />
                  <span className="font-medium text-zinc-100">{r.label}</span>
                  {sv && r.enabled && (
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                        sv.violated
                          ? 'bg-red-500/20 text-red-300'
                          : 'bg-emerald-500/15 text-emerald-400'
                      }`}
                    >
                      {sv.totalMinutes} min
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={r.deviceScope}
                    onChange={(e) =>
                      void handleUpdateScheduleRule(r.id, {
                        deviceScope: e.target.value as GoalDeviceScope,
                      })
                    }
                    className="rounded bg-zinc-900 border border-zinc-800 px-2 py-1 text-[11px] text-zinc-300"
                  >
                    {Object.entries(SCOPE_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                  <input
                    type="time"
                    value={r.cutoffTime}
                    onChange={(e) =>
                      void handleUpdateScheduleRule(r.id, { cutoffTime: e.target.value })
                    }
                    className="rounded bg-zinc-900 border border-zinc-800 px-2 py-1 text-[11px] font-mono text-zinc-200"
                  />
                  <button
                    type="button"
                    onClick={() => void handleDeleteScheduleRule(r.id)}
                    className="text-zinc-500 hover:text-red-400 p-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <form onSubmit={handleAddScheduleRule} className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1">
          <input
            type="text"
            placeholder="Ex: Téléphone tard le soir"
            value={newSchedLabel}
            onChange={(e) => setNewSchedLabel(e.target.value)}
            className="sm:col-span-3 rounded-lg bg-[#050507] border border-zinc-800 px-3 py-2 text-xs text-white"
          />
          <select
            value={newSchedType}
            onChange={(e) => setNewSchedType(e.target.value as 'too_late' | 'too_early')}
            className="sm:col-span-2 rounded-lg bg-[#050507] border border-zinc-800 px-2 py-2 text-xs text-zinc-200"
          >
            <option value="too_late">Trop tard (après)</option>
            <option value="too_early">Trop tôt (avant)</option>
          </select>
          <input
            type="time"
            value={newSchedTime}
            onChange={(e) => setNewSchedTime(e.target.value)}
            className="sm:col-span-2 rounded-lg bg-[#050507] border border-zinc-800 px-2 py-2 text-xs font-mono text-white"
          />
          <select
            value={newSchedKind}
            onChange={(e) =>
              setNewSchedKind(e.target.value as 'all' | 'productive' | 'distraction')
            }
            className="sm:col-span-2 rounded-lg bg-[#050507] border border-zinc-800 px-2 py-2 text-xs text-zinc-200"
          >
            <option value="distraction">Distractions</option>
            <option value="all">Tout usage</option>
            <option value="productive">Travail / PC</option>
          </select>
          <select
            value={newSchedScope}
            onChange={(e) => setNewSchedScope(e.target.value as GoalDeviceScope)}
            className="sm:col-span-2 rounded-lg bg-[#050507] border border-zinc-800 px-2 py-2 text-xs text-zinc-200"
          >
            {Object.entries(SCOPE_LABELS).map(([k, lbl]) => (
              <option key={k} value={k}>
                {lbl}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={saving}
            className="sm:col-span-1 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 flex items-center justify-center py-2"
            title="Ajouter la règle horaire"
          >
            <Plus className="w-4 h-4" />
          </button>
        </form>
      </section>

      {/* 3. DAILY RECAP NOTIFICATION */}
      <section className="rounded-xl glass-card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-zinc-400" />
            <div>
              <h2 className="text-sm font-semibold text-white">Récapitulatif quotidien</h2>
              <p className="text-xs text-zinc-500">Notification le soir sur tes appareils.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleTestNotif}
            className="rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 px-3 py-1.5 text-xs text-zinc-200"
          >
            Tester la notif
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-300">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.dailyRecap.enabled}
              onChange={(e) => handleToggleRecap(e.target.checked, settings.dailyRecap.time)}
              className="rounded border-zinc-700 bg-zinc-900"
            />
            Activer
          </label>
          <input
            type="time"
            value={settings.dailyRecap.time}
            onChange={(e) => handleToggleRecap(settings.dailyRecap.enabled, e.target.value)}
            className="rounded-lg bg-[#050507] border border-zinc-800 px-2.5 py-1 text-xs font-mono text-white"
          />
        </div>
      </section>

      {/* 4. CATEGORIZATION RULES */}
      <section className="rounded-xl glass-card p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-zinc-400" />
          <div>
            <h2 className="text-sm font-semibold text-white">Règles de catégorisation</h2>
            <p className="text-xs text-zinc-500">
              Classe automatiquement une app ou un titre de fenêtre PC.
            </p>
          </div>
        </div>

        <form onSubmit={handleAddRule} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
          <input
            type="text"
            placeholder="App (ex: gemini, anki)"
            value={newRuleApp}
            onChange={(e) => setNewRuleApp(e.target.value)}
            className="sm:col-span-3 rounded-lg bg-[#050507] border border-zinc-800 px-3 py-2 text-xs text-white"
          />
          <input
            type="text"
            placeholder="Titre fenêtre PC (ex: overleaf)"
            value={newRuleTitle}
            onChange={(e) => setNewRuleTitle(e.target.value)}
            className="sm:col-span-3 rounded-lg bg-[#050507] border border-zinc-800 px-3 py-2 text-xs text-white"
          />
          <select
            value={newRulePlatform}
            onChange={(e) => setNewRulePlatform(e.target.value as 'all' | 'windows' | 'android')}
            className="sm:col-span-2 rounded-lg bg-[#050507] border border-zinc-800 px-2 py-2 text-xs text-zinc-200"
          >
            <option value="all">Tous OS</option>
            <option value="windows">Windows</option>
            <option value="android">Android</option>
          </select>
          <select
            value={newRuleCat}
            onChange={(e) => setNewRuleCat(e.target.value)}
            className="sm:col-span-3 rounded-lg bg-[#050507] border border-zinc-800 px-2 py-2 text-xs text-zinc-200"
          >
            {settings.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={saving}
            className="sm:col-span-1 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 flex items-center justify-center py-2"
            title="Ajouter la règle"
          >
            <Plus className="w-4 h-4" />
          </button>
        </form>

        <div className="max-h-64 overflow-y-auto divide-y divide-zinc-900 border border-zinc-800 rounded-lg">
          {settings.rules.map((r) => {
            const cat = catMap.get(r.categoryId);
            return (
              <div
                key={r.id}
                className="px-3.5 py-2 flex items-center justify-between gap-2 text-xs bg-[#050507]"
              >
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span
                    className="w-2 h-2 rounded-xs shrink-0"
                    style={{ backgroundColor: cat?.color ?? '#71717a' }}
                  />
                  <span className="text-zinc-200 font-medium">{cat?.name ?? r.categoryId}</span>
                  {r.appPattern && <code className="text-zinc-400">app:{r.appPattern}</code>}
                  {r.titlePattern && <code className="text-zinc-400">titre:{r.titlePattern}</code>}
                  <span className="text-[10px] text-zinc-600">({r.platform})</span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDeleteRule(r.id)}
                  className="text-zinc-600 hover:text-red-400 shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
