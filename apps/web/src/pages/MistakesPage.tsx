import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Check,
  Download,
  FileWarning,
  Loader2,
  Plus,
  Trash2,
} from "lucide-react";
import type { Domain, MistakeLogItem } from "@learnforge/shared";
import { apiClient } from "../api/client";
import { InlineMarkdown } from "../components/LessonMarkdown";
import { useI18n } from "../context/I18nContext";

export function MistakesPage() {
  const { locale, t } = useI18n();
  const [items, setItems] = useState<MistakeLogItem[]>([]);
  const [domainFilter, setDomainFilter] = useState<"all" | Domain>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  const [moduleId, setModuleId] = useState("sample-http");
  const [domain, setDomain] = useState<Domain>("web");
  const [topicTag, setTopicTag] = useState("");
  const [symptom, setSymptom] = useState("");
  const [rootCause, setRootCause] = useState("");
  const [takeaway, setTakeaway] = useState("");
  const [saving, setSaving] = useState(false);

  const domainOptions: Array<{ value: "all" | Domain; label: string }> = [
    { value: "all", label: t.domains.all },
    { value: "web", label: t.domains.short.web },
    { value: "network", label: t.domains.short.network },
    { value: "ml", label: t.domains.short.ml },
  ];

  const loadMistakes = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.listMistakes(
        domainFilter === "all" ? undefined : { domain: domainFilter },
      );
      setItems(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.mistakesPage.loadFailed);
    } finally {
      setLoading(false);
    }
  }, [domainFilter, t.mistakesPage.loadFailed]);

  useEffect(() => {
    void loadMistakes();
  }, [loadMistakes]);

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiClient.createMistake({
        moduleId: moduleId.trim(),
        domain,
        topicTag: topicTag.trim(),
        symptom: symptom.trim(),
        rootCause: rootCause.trim(),
        takeaway: takeaway.trim(),
      });
      setTopicTag("");
      setSymptom("");
      setRootCause("");
      setTakeaway("");
      setFormOpen(false);
      await loadMistakes();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.mistakesPage.saveFailed);
    } finally {
      setSaving(false);
    }
  };

  const handleReview = async (id: number) => {
    try {
      const updated = await apiClient.updateMistake(id, { markReviewed: true });
      setItems((prev) => prev.map((item) => (item.id === id ? updated : item)));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t.mistakesPage.updateFailed,
      );
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await apiClient.deleteMistake(id);
      setItems((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t.mistakesPage.deleteFailed,
      );
    }
  };

  const exportParams = new URLSearchParams();
  if (domainFilter !== "all") {
    exportParams.set("domain", domainFilter);
  }
  exportParams.set("lang", locale);
  const exportUrl = `/api/mistakes/export.md?${exportParams.toString()}`;

  return (
    <div className="space-y-6 voxel-enter">
      <header className="voxel-card p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1.5">
          <span className="voxel-eyebrow bg-lava-coral-tint text-lava-coral-text border border-lava-coral-border">
            <FileWarning className="h-3.5 w-3.5" />
            {t.mistakesPage.badge}
          </span>
          <h1 className="font-heading text-2xl font-extrabold text-ink-primary">
            {t.mistakesPage.title}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={exportUrl}
            download="learnforge-mistakes.md"
            className="voxel-btn-secondary px-3.5 py-2 text-xs"
          >
            <Download className="h-3.5 w-3.5 text-cube-blue" />
            {t.mistakesPage.exportMd}
          </a>
          <button
            type="button"
            onClick={() => setFormOpen((prev) => !prev)}
            className={
              formOpen
                ? "voxel-btn-secondary px-3.5 py-2 text-xs"
                : "voxel-btn-primary px-3.5 py-2 text-xs"
            }
          >
            <Plus className="h-3.5 w-3.5" />
            {formOpen ? t.common.cancel : t.mistakesPage.logMistake}
          </button>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        {domainOptions.map((opt) => (
          <button
            key={opt.value}
            type="button"
            onClick={() => setDomainFilter(opt.value)}
            className={`rounded-control border-[1.5px] px-3.5 py-1.5 text-xs font-semibold transition-all ${
              domainFilter === opt.value
                ? "border-voxel-green-border bg-voxel-green-tint text-voxel-green-text shadow-[0_2px_0_var(--green-border)]"
                : "border-border-voxel bg-surface text-ink-secondary hover:text-ink-primary hover:bg-surface-muted shadow-[0_2px_0_var(--shadow-voxel)]"
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-control border-[1.5px] border-lava-coral-border bg-lava-coral-tint px-4 py-3 text-xs font-medium text-lava-coral-text"
        >
          {error}
        </div>
      )}

      {formOpen && (
        <form
          onSubmit={(e) => void handleCreate(e)}
          className="voxel-card p-5 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-ink-primary mb-1.5">
                {t.mistakesPage.moduleIdLabel}
              </label>
              <input
                type="text"
                required
                value={moduleId}
                onChange={(e) => setModuleId(e.target.value)}
                className="voxel-input text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-ink-primary mb-1.5">
                {t.mistakesPage.domainLabel}
              </label>
              <select
                value={domain}
                onChange={(e) => setDomain(e.target.value as Domain)}
                className="voxel-input text-xs font-mono"
              >
                <option value="web">{t.domains.short.web}</option>
                <option value="network">{t.domains.short.network}</option>
                <option value="ml">{t.domains.short.ml}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-ink-primary mb-1.5">
                {t.mistakesPage.topicTagLabel}
              </label>
              <input
                type="text"
                required
                value={topicTag}
                onChange={(e) => setTopicTag(e.target.value)}
                placeholder={t.mistakesPage.topicTagPlaceholder}
                className="voxel-input text-xs font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-ink-primary mb-1.5">
                {t.mistakesPage.symptomLabel}
              </label>
              <textarea
                rows={2}
                required
                value={symptom}
                onChange={(e) => setSymptom(e.target.value)}
                className="voxel-input text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-ink-primary mb-1.5">
                {t.mistakesPage.rootCauseLabel}
              </label>
              <textarea
                rows={2}
                required
                value={rootCause}
                onChange={(e) => setRootCause(e.target.value)}
                className="voxel-input text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-ink-primary mb-1.5">
                {t.mistakesPage.takeawayLabel}
              </label>
              <textarea
                rows={2}
                required
                value={takeaway}
                onChange={(e) => setTakeaway(e.target.value)}
                className="voxel-input text-xs"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="voxel-btn-primary px-4 py-2 text-xs"
            >
              {saving ? t.common.saving : t.mistakesPage.saveEntry}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="voxel-card p-12 flex items-center justify-center text-ink-secondary gap-2 text-sm font-medium">
          <Loader2 className="h-4 w-4 animate-spin text-voxel-green" />
          {t.mistakesPage.loading}
        </div>
      ) : items.length === 0 ? (
        <div className="voxel-card p-8 text-center text-sm text-ink-secondary">
          {t.mistakesPage.empty}
        </div>
      ) : (
        <div className="space-y-3.5">
          {items.map((item) => (
            <article key={item.id} className="voxel-card p-4 sm:p-5 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs font-metric">
                  <span className="rounded-badge border border-cube-blue-border bg-cube-blue-tint px-2 py-0.5 font-bold text-cube-blue-text uppercase">
                    {t.domains.short[item.domain]}
                  </span>
                  <span className="font-semibold text-ink-primary">
                    {item.moduleId}
                  </span>
                  <span className="rounded-badge border border-sunny-amber-border bg-sunny-amber-tint px-2 py-0.5 font-semibold text-sunny-amber-text">
                    #{item.topicTag}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-metric text-ink-muted">
                    {t.mistakesPage.reviewsCount(item.reviewCnt)}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleReview(item.id)}
                    className="inline-flex items-center gap-1 rounded-control border-[1.5px] border-voxel-green-border bg-voxel-green-tint px-2.5 py-1 text-[11px] font-bold text-voxel-green-text hover:brightness-95 transition-all"
                  >
                    <Check className="h-3 w-3" />
                    {t.mistakesPage.markReviewed}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(item.id)}
                    aria-label={t.mistakesPage.deleteAria(item.id)}
                    className="voxel-btn-secondary p-1.5 hover:border-lava-coral-border hover:bg-lava-coral-tint hover:text-lava-coral-text"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div className="rounded-control border-[1.5px] border-border-voxel bg-surface-subtle p-3">
                  <div className="font-heading font-extrabold text-[10px] uppercase text-ink-muted mb-1">
                    {t.mistakesPage.symptomLabel}
                  </div>
                  <p className="text-ink-primary leading-relaxed">
                    <InlineMarkdown text={item.symptom} />
                  </p>
                </div>
                <div className="rounded-control border-[1.5px] border-lava-coral-border bg-lava-coral-tint/40 p-3">
                  <div className="font-heading font-extrabold text-[10px] uppercase text-lava-coral-text mb-1">
                    {t.mistakesPage.rootCauseLabel}
                  </div>
                  <p className="text-ink-primary leading-relaxed">
                    <InlineMarkdown text={item.rootCause} />
                  </p>
                </div>
                <div className="rounded-control border-[1.5px] border-voxel-green-border bg-voxel-green-tint/40 p-3">
                  <div className="font-heading font-extrabold text-[10px] uppercase text-voxel-green-text mb-1">
                    {t.mistakesPage.takeawayLabel}
                  </div>
                  <p className="text-ink-primary leading-relaxed">
                    <InlineMarkdown text={item.takeaway} />
                  </p>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
