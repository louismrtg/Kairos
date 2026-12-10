import { useState } from 'react';
import {
  formatDurationFr,
  type CategorizationRule,
  type DailyGoal,
  type DailySummary,
  type VaultSettings,
} from '@kairos/shared';
import { Bell, Plus, Shield, Target, Trash2 } from 'lucide-react';
import { configureDailyRecap, sendTestNotification } from '@/lib/nativeBridge';

interface Props {
  settings: VaultSettings;
  summary: DailySummary;
  onSaveSettings: (next: VaultSettings) => Promise<void>;
  saving: boolean;
}

export function GoalsAndRulesTab({ settings, summary, onSaveSettings, saving }: Props) {
  const [newRuleApp, setNewRuleApp] = useState('');
  const [newRuleTitle, setNewRuleTitle] = useState('');
  const [newRulePlatform, setNewRulePlatform] = useState<'all' | 'windows' | 'android'>('all');
  const [newRuleCat, setNewRuleCat] = useState(settings.categories[0]?.id ?? 'prepa');

  const [newGoalLabel, setNewGoalLabel] = useState('');
  const [newGoalMode, setNewGoalMode] = useState<'min' | 'max'>('min');
  const [newGoalMinutes, setNewGoalMinutes] = useState(180);
  const [newGoalKind, setNewGoalKind] = useState('productive');

  const handleToggleRecap = async (enabled: boolean, time: string) => {
    const next: VaultSettings = {
      ...settings,
      dailyRecap: { enabled, time },
    };
    await onSaveSettings(next);
    await configureDailyRecap(enabled, time);
  };

  const handleTestNotif = async () => {
    const focus = summary.focusScore !== null ? `${summary.focusScore} %` : 'N/A';
    await sendTestNotification(
      'Récap Kairos — Aujourd’hui',
      `Prépa : ${formatDurationFr(summary.productiveSec)} • Distractions : ${formatDurationFr(summary.distractionSec)} • Score focus : ${focus}`
    );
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

  const handleAddGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGoalLabel.trim()) return;
    const goal: DailyGoal = {
      id: `goal-${Date.now()}`,
      label: newGoalLabel.trim(),
      targetType: 'kind',
      targetValue: newGoalKind,
      mode: newGoalMode,
      targetMinutes: Math.max(5, Number(newGoalMinutes) || 60),
      enabled: true,
    };
    await onSaveSettings({ ...settings, goals: [...settings.goals, goal] });
    setNewGoalLabel('');
  };

  const handleDeleteGoal = async (id: string) => {
    await onSaveSettings({
      ...settings,
      goals: settings.goals.filter((g) => g.id !== id),
    });
  };

  const catMap = new Map(settings.categories.map((c) => [c.id, c]));

  return (
    <div className="space-y-6">
      {/* Daily Recap Notification */}
      <section className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Bell className="w-5 h-5 text-indigo-400" />
            <div>
              <h2 className="text-sm font-semibold text-white">
                Notification de récapitulatif quotidien
              </h2>
              <p className="text-xs text-slate-400">
                Reçois ton bilan du jour (Prépa, Distractions, Score Focus) directement sur ton PC,
                S21+ et Tab S7+.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleTestNotif}
            className="rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 px-3 py-1.5 text-xs font-medium text-indigo-200 transition"
          >
            Tester la notif
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.dailyRecap.enabled}
              onChange={(e) => handleToggleRecap(e.target.checked, settings.dailyRecap.time)}
              className="rounded border-slate-700 bg-slate-950 text-indigo-500"
            />
            Activer la notification quotidienne
          </label>
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <span>Heure :</span>
            <input
              type="time"
              value={settings.dailyRecap.time}
              onChange={(e) => handleToggleRecap(settings.dailyRecap.enabled, e.target.value)}
              className="rounded-lg bg-slate-950 border border-slate-800 px-2.5 py-1 text-xs text-white"
            />
          </div>
        </div>
      </section>

      {/* Daily Goals */}
      <section className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <Target className="w-5 h-5 text-emerald-400" />
          <div>
            <h2 className="text-sm font-semibold text-white">Objectifs quotidiens Prépa</h2>
            <p className="text-xs text-slate-400">
              Synchronisés et chiffrés automatiquement entre tous tes appareils.
            </p>
          </div>
        </div>

        <div className="space-y-2.5">
          {summary.goalProgress.map((gp) => (
            <div
              key={gp.goal.id}
              className="rounded-xl bg-slate-950/70 border border-slate-800 p-3.5 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white">{gp.goal.label}</span>
                <div className="flex items-center gap-3">
                  <span className="text-xs font-mono text-slate-300">
                    {formatDurationFr(gp.actualMinutes * 60)} /{' '}
                    {gp.goal.mode === 'min' ? '≥' : '≤'}{' '}
                    {formatDurationFr(gp.goal.targetMinutes * 60)}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeleteGoal(gp.goal.id)}
                    className="text-slate-500 hover:text-rose-400 transition"
                    title="Supprimer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                <div
                  style={{ width: `${gp.progressPercent}%` }}
                  className={`h-full rounded-full transition-all ${
                    gp.achieved ? 'bg-emerald-500' : gp.goal.mode === 'max' ? 'bg-rose-500' : 'bg-indigo-500'
                  }`}
                />
              </div>
            </div>
          ))}
        </div>

        <form onSubmit={handleAddGoal} className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-2">
          <input
            type="text"
            placeholder="Ex: Révisions Maths ≥ 3h"
            value={newGoalLabel}
            onChange={(e) => setNewGoalLabel(e.target.value)}
            className="sm:col-span-4 rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white"
          />
          <select
            value={newGoalKind}
            onChange={(e) => setNewGoalKind(e.target.value)}
            className="sm:col-span-3 rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white"
          >
            <option value="productive">Travail / Productif</option>
            <option value="distraction">Distractions</option>
            <option value="neutral">Neutre / Orga</option>
          </select>
          <select
            value={newGoalMode}
            onChange={(e) => setNewGoalMode(e.target.value as 'min' | 'max')}
            className="sm:col-span-2 rounded-xl bg-slate-950 border border-slate-800 px-2.5 py-2 text-xs text-white"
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
            className="sm:col-span-2 rounded-xl bg-slate-950 border border-slate-800 px-2.5 py-2 text-xs text-white"
            title="Durée en minutes"
          />
          <button
            type="submit"
            disabled={saving}
            className="sm:col-span-1 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white flex items-center justify-center py-2"
            title="Ajouter l'objectif"
          >
            <Plus className="w-4 h-4" />
          </button>
        </form>
      </section>

      {/* Categorization Rules */}
      <section className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <Shield className="w-5 h-5 text-sky-400" />
          <div>
            <h2 className="text-sm font-semibold text-white">Règles de catégorisation automatique</h2>
            <p className="text-xs text-slate-400">
              Classe automatiquement une app ou un mot-clé de titre de fenêtre PC (ex.{' '}
              <code>overleaf</code> → Prépa).
            </p>
          </div>
        </div>

        <form onSubmit={handleAddRule} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
          <input
            type="text"
            placeholder="Mot-clé App (ex: anki, instagram)"
            value={newRuleApp}
            onChange={(e) => setNewRuleApp(e.target.value)}
            className="sm:col-span-3 rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white"
          />
          <input
            type="text"
            placeholder="Mot-clé Titre fenêtre PC (ex: overleaf)"
            value={newRuleTitle}
            onChange={(e) => setNewRuleTitle(e.target.value)}
            className="sm:col-span-3 rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white"
          />
          <select
            value={newRulePlatform}
            onChange={(e) => setNewRulePlatform(e.target.value as 'all' | 'windows' | 'android')}
            className="sm:col-span-2 rounded-xl bg-slate-950 border border-slate-800 px-2.5 py-2 text-xs text-white"
          >
            <option value="all">Tous OS</option>
            <option value="windows">Windows</option>
            <option value="android">Android</option>
          </select>
          <select
            value={newRuleCat}
            onChange={(e) => setNewRuleCat(e.target.value)}
            className="sm:col-span-3 rounded-xl bg-slate-950 border border-slate-800 px-2.5 py-2 text-xs text-white"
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
            className="sm:col-span-1 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white flex items-center justify-center py-2"
            title="Ajouter la règle"
          >
            <Plus className="w-4 h-4" />
          </button>
        </form>

        <div className="max-h-72 overflow-y-auto divide-y divide-slate-800/80 border border-slate-800 rounded-xl">
          {settings.rules.map((r) => {
            const cat = catMap.get(r.categoryId);
            return (
              <div
                key={r.id}
                className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs bg-slate-950/40"
              >
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span
                    className="px-2 py-0.5 rounded-md text-[11px] font-medium text-white"
                    style={{ backgroundColor: cat?.color ?? '#64748B' }}
                  >
                    {cat?.name ?? r.categoryId}
                  </span>
                  {r.appPattern && (
                    <span className="text-slate-300">
                      App: <code className="text-indigo-300">{r.appPattern}</code>
                    </span>
                  )}
                  {r.titlePattern && (
                    <span className="text-slate-300">
                      Titre: <code className="text-sky-300">{r.titlePattern}</code>
                    </span>
                  )}
                  <span className="text-[10px] uppercase text-slate-500">({r.platform})</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteRule(r.id)}
                  className="text-slate-500 hover:text-rose-400 transition shrink-0"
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
