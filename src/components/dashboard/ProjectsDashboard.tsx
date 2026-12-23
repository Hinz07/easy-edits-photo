'use client';

import React, { useRef, useState } from 'react';
import {
  Copy,
  Database,
  Download,
  FolderOpen,
  ImagePlus,
  Layers,
  Pencil,
  Plus,
  Settings,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useStudioStore } from '@/store/useStudioStore';
import { useTranslation } from '@/i18n';
import { exportProjectAsBackup, importProjectFromBackupFile } from '@/lib/exporter';
import type { Project } from '@/types/project';

export function ProjectsDashboard() {
  const { t, lang, setLang } = useTranslation();
  const projects = useStudioStore((s) => s.projects);
  const openProject = useStudioStore((s) => s.openProject);
  const createProjectFromImageFile = useStudioStore((s) => s.createProjectFromImageFile);
  const createBlankProject = useStudioStore((s) => s.createBlankProject);
  const createAndOpenDemoProject = useStudioStore((s) => s.createAndOpenDemoProject);
  const renameProject = useStudioStore((s) => s.renameProject);
  const duplicateProject = useStudioStore((s) => s.duplicateProject);
  const deleteProject = useStudioStore((s) => s.deleteProject);
  const registerImportedProject = useStudioStore((s) => s.registerImportedProject);
  const setSettingsModalOpen = useStudioStore((s) => s.setSettingsModalOpen);
  const setCanvaModalOpen = useStudioStore((s) => s.setCanvaModalOpen);
  const pushToast = useStudioStore((s) => s.pushToast);

  const imageInputRef = useRef<HTMLInputElement>(null);
  const backupInputRef = useRef<HTMLInputElement>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [renamingProject, setRenamingProject] = useState<Project | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [deletingProject, setDeletingProject] = useState<Project | null>(null);

  const handleImageFiles = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setBusyAction(true);
    try {
      await createProjectFromImageFile(file);
    } finally {
      setBusyAction(false);
      if (imageInputRef.current) imageInputRef.current.value = '';
    }
  };

  const handleBackupImport = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setBusyAction(true);
    try {
      const restored = await importProjectFromBackupFile(file);
      await registerImportedProject(restored);
    } catch {
      pushToast(t.errors.invalidBackup, 'error');
    } finally {
      setBusyAction(false);
      if (backupInputRef.current) backupInputRef.current.value = '';
    }
  };

  const handleDemoOpen = async () => {
    setBusyAction(true);
    try {
      await createAndOpenDemoProject();
    } finally {
      setBusyAction(false);
    }
  };

  const formatTimestamp = (ts: number) => {
    try {
      return new Intl.DateTimeFormat(lang === 'th' ? 'th-TH' : 'en-US', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(ts));
    } catch {
      return new Date(ts).toLocaleString();
    }
  };

  return (
    <div className="min-h-dvh bg-[#0e1015] text-slate-100">
      {/* Hidden inputs */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => void handleImageFiles(e.target.files)}
      />
      <input
        ref={backupInputRef}
        type="file"
        accept=".json,.layermorph.json,application/json"
        className="hidden"
        onChange={(e) => void handleBackupImport(e.target.files)}
      />

      {/* Top Studio Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#121620]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 via-pink-500 to-indigo-500 shadow-lg shadow-amber-500/20">
              <Layers className="h-5 w-5 text-white" />
            </div>
            <div className="min-w-0">
              <h1 className="studio-heading truncate text-base font-bold tracking-tight text-white sm:text-lg">
                {t.app.name}
              </h1>
              <p className="hidden text-xs text-slate-400 sm:block">{t.app.tagline}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* TH | EN Toggle */}
            <div
              className="flex items-center rounded-xl border border-slate-700/80 bg-[#181e2a] p-1"
              role="group"
              aria-label={t.nav.languageLabel}
            >
              <button
                type="button"
                onClick={() => setLang('th')}
                className={`min-h-[36px] min-w-[40px] rounded-lg px-2.5 text-xs font-semibold transition ${
                  lang === 'th'
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                TH
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`min-h-[36px] min-w-[40px] rounded-lg px-2.5 text-xs font-semibold transition ${
                  lang === 'en'
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                EN
              </button>
            </div>

            <button
              type="button"
              onClick={() => setCanvaModalOpen(true)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-violet-600 px-3.5 py-2 text-xs font-bold text-white shadow-md shadow-violet-600/20 transition hover:opacity-95 sm:text-sm"
            >
              <Layers className="h-4 w-4" />
              <span>Canva</span>
            </button>

            <button
              type="button"
              onClick={() => setSettingsModalOpen(true)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700/80 bg-[#181e2a] px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-amber-500/50 hover:text-white sm:text-sm"
            >
              <Settings className="h-4 w-4 text-amber-400" />
              <span className="hidden sm:inline">{t.nav.aiSettings}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
        {/* Upload & Quick Start Hero Grid */}
        <section className="grid gap-4 lg:grid-cols-12">
          {/* Primary Upload Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              void handleImageFiles(e.dataTransfer.files);
            }}
            onClick={() => !busyAction && imageInputRef.current?.click()}
            className={`group relative flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-6 text-center transition sm:p-8 lg:col-span-7 ${
              isDragging
                ? 'border-amber-400 bg-amber-500/10'
                : 'border-slate-700/90 bg-gradient-to-br from-[#161b26] via-[#141822] to-[#11141c] hover:border-amber-500/70'
            }`}
          >
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-400 ring-1 ring-amber-500/30 transition group-hover:scale-105">
              <ImagePlus className="h-7 w-7" />
            </div>
            <h2 className="studio-heading text-lg font-bold text-white sm:text-xl">
              {isDragging ? t.dashboard.dropHere : t.dashboard.uploadSourceImage}
            </h2>
            <p className="mt-1.5 max-w-lg text-sm text-slate-400">{t.dashboard.uploadHint}</p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <span className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-semibold text-slate-950 shadow-lg shadow-amber-500/20 transition group-hover:bg-amber-400">
                <Upload className="h-4 w-4" />
                {busyAction ? t.common.processing : t.dashboard.uploadSourceImage}
              </span>
            </div>
          </div>

          {/* Demo Sample + Utility Actions */}
          <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-800 bg-[#141822] p-5 sm:p-6 lg:col-span-5">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-300">
                <Sparkles className="h-3.5 w-3.5" />
                {t.common.recommended}
              </div>
              <h3 className="studio-heading mt-3 text-base font-bold text-white sm:text-lg">
                {t.dashboard.openDemoProject}
              </h3>
              <p className="mt-1.5 text-sm text-slate-400">{t.dashboard.demoHint}</p>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void handleDemoOpen()}
                className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-500/20 transition hover:bg-indigo-400 active:scale-[0.99] disabled:opacity-50"
              >
                <Sparkles className="h-4 w-4" />
                {t.dashboard.openDemoProject}
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2.5 border-t border-slate-800/80 pt-4 sm:grid-cols-2">
              <button
                type="button"
                disabled={busyAction}
                onClick={() => backupInputRef.current?.click()}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-700 bg-[#1a202e] px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-500 hover:text-white"
              >
                <FolderOpen className="h-4 w-4 text-sky-400" />
                {t.dashboard.importBackup}
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void createBlankProject()}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-700 bg-[#1a202e] px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-500 hover:text-white"
              >
                <Plus className="h-4 w-4 text-emerald-400" />
                {t.dashboard.newBlankCanvas}
              </button>
            </div>
          </div>
        </section>

        {/* Projects Grid Section */}
        <section className="mt-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="studio-heading text-lg font-bold text-white sm:text-xl">
                {t.dashboard.title}
              </h2>
              <p className="text-xs text-slate-400 sm:text-sm">{t.dashboard.subtitle}</p>
            </div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300">
              <Database className="h-3.5 w-3.5" />
              {t.dashboard.storageBadge}
            </div>
          </div>

          {projects.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-[#131720] px-6 py-12 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-800 text-slate-400">
                <Layers className="h-6 w-6" />
              </div>
              <h3 className="studio-heading text-base font-semibold text-white">
                {t.dashboard.emptyTitle}
              </h3>
              <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-400">
                {t.dashboard.emptyDesc}
              </p>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {projects.map((project) => (
                <article
                  key={project.id}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-slate-800 bg-[#151923] transition hover:border-amber-500/50"
                >
                  <button
                    type="button"
                    onClick={() => void openProject(project.id)}
                    className="relative aspect-[4/3] w-full overflow-hidden bg-[#0e1118] text-left"
                  >
                    {project.thumbnailDataUrl ? (
                      <img
                        src={project.thumbnailDataUrl}
                        alt={project.name}
                        className="h-full w-full object-contain transition duration-300 group-hover:scale-[1.03]"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center text-slate-500">
                        <Layers className="h-8 w-8" />
                        <span className="mt-1 text-xs">
                          {project.width} × {project.height}
                        </span>
                      </div>
                    )}
                    <span className="absolute right-2.5 top-2.5 rounded-lg bg-slate-950/80 px-2.5 py-1 text-[11px] font-medium text-slate-200 backdrop-blur-sm">
                      {project.layers.length} {t.dashboard.layersCount}
                    </span>
                  </button>

                  <div className="flex flex-1 flex-col justify-between p-4">
                    <div>
                      <button
                        type="button"
                        onClick={() => void openProject(project.id)}
                        className="studio-heading block w-full truncate text-left text-sm font-semibold text-white hover:text-amber-300"
                        title={project.name}
                      >
                        {project.name}
                      </button>
                      <p className="mt-1 text-xs text-slate-400">
                        {project.width} × {project.height} • {t.dashboard.lastEdited}:{' '}
                        {formatTimestamp(project.updatedAt)}
                      </p>
                    </div>

                    <div className="mt-4 flex items-center justify-between gap-1.5 border-t border-slate-800/80 pt-3">
                      <button
                        type="button"
                        onClick={() => void openProject(project.id)}
                        className="inline-flex min-h-[40px] flex-1 items-center justify-center rounded-xl bg-amber-500/15 px-3 text-xs font-semibold text-amber-300 transition hover:bg-amber-500 hover:text-slate-950"
                      >
                        {t.dashboard.openProject}
                      </button>
                      <button
                        type="button"
                        title={t.common.rename}
                        aria-label={t.common.rename}
                        onClick={() => {
                          setRenamingProject(project);
                          setRenameValue(project.name);
                        }}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-700/80 bg-[#1b2230] text-slate-300 transition hover:text-white"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        title={t.common.duplicate}
                        aria-label={t.common.duplicate}
                        onClick={() => void duplicateProject(project.id)}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-700/80 bg-[#1b2230] text-slate-300 transition hover:text-white"
                      >
                        <Copy className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        title={t.dashboard.backupProject}
                        aria-label={t.dashboard.backupProject}
                        onClick={async () => {
                          await exportProjectAsBackup(project);
                          pushToast(t.toast.exportedBackup, 'success');
                        }}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-700/80 bg-[#1b2230] text-slate-300 transition hover:text-sky-300"
                      >
                        <Download className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        title={t.common.delete}
                        aria-label={t.common.delete}
                        onClick={() => setDeletingProject(project)}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-700/80 bg-[#1b2230] text-slate-300 transition hover:border-rose-500/50 hover:text-rose-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </main>

      {/* Rename Modal */}
      {renamingProject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-[#161b26] p-6 shadow-2xl">
            <h3 className="studio-heading text-base font-bold text-white">
              {t.dashboard.renamePrompt}
            </h3>
            <input
              type="text"
              value={renameValue}
              autoFocus
              onChange={(e) => setRenameValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && renameValue.trim()) {
                  void renameProject(renamingProject.id, renameValue);
                  setRenamingProject(null);
                }
              }}
              className="mt-4 w-full rounded-xl border border-slate-700 bg-[#0f131b] px-4 py-3 text-sm text-white outline-none focus:border-amber-500"
            />
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenamingProject(null)}
                className="min-h-[44px] rounded-xl border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:text-white"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (renameValue.trim()) {
                    void renameProject(renamingProject.id, renameValue);
                  }
                  setRenamingProject(null);
                }}
                className="min-h-[44px] rounded-xl bg-amber-500 px-5 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-400"
              >
                {t.common.save}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingProject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-rose-500/40 bg-[#161b26] p-6 shadow-2xl">
            <h3 className="studio-heading text-base font-bold text-white">
              {t.dashboard.deleteConfirmTitle}
            </h3>
            <p className="mt-2 text-sm text-slate-300">{t.dashboard.deleteConfirmDesc}</p>
            <p className="mt-2 rounded-lg bg-slate-900/80 px-3 py-2 text-xs font-semibold text-amber-300">
              {deletingProject.name}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingProject(null)}
                className="min-h-[44px] rounded-xl border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:text-white"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                onClick={() => {
                  void deleteProject(deletingProject.id);
                  setDeletingProject(null);
                }}
                className="min-h-[44px] rounded-xl bg-rose-500 px-5 py-2 text-sm font-semibold text-white hover:bg-rose-400"
              >
                {t.common.delete}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
