import { useMemo, useState, type FormEvent } from 'react';
import {
  ExternalLink,
  Eye,
  EyeOff,
  Newspaper,
  Plus,
  RefreshCw,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useSelectedGame } from '../contexts/GameContext';
import { interpolate, translateErrorMessage, useTranslation } from '../contexts/LanguageContext';
import { isSuperAdminEmail } from '../lib/admin';
import { formatCalendarDate } from '../lib/formatters';
import { getRecordGame } from '../lib/games';
import {
  cleanNewsText,
  createManualNews,
  sanitizeExternalHttpUrl,
  toggleNewsVisibility,
  triggerServerNewsSync,
} from '../lib/newsApi';
import efootFuturisticArena from '../assets/images/efoot_futuristic_arena_1796589922023.jpg';
import type { EfootballNewsItem, NewsCategory } from '../types/database';

interface NewsViewProps {
  items: EfootballNewsItem[];
  loading: boolean;
  onRefreshNews: () => Promise<void>;
}

type CategoryFilter = 'all' | NewsCategory;

export function NewsView({ items, loading, onRefreshNews }: NewsViewProps) {
  const { user } = useAuth();
  const { selectedGame } = useSelectedGame();
  const { lang, t } = useTranslation();
  const isSuperAdmin = isSuperAdminEmail(user?.email);
  const isEfootball = selectedGame === 'efootball';

  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [syncing, setSyncing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [showManualForm, setShowManualForm] = useState(false);
  const [titleFr, setTitleFr] = useState('');
  const [titleEn, setTitleEn] = useState('');
  const [summaryFr, setSummaryFr] = useState('');
  const [summaryEn, setSummaryEn] = useState('');
  const [manualCategory, setManualCategory] = useState<NewsCategory>('update');
  const [sourceUrl, setSourceUrl] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [savingManual, setSavingManual] = useState(false);

  const visibleItems = useMemo(() => {
    return items.filter((item) => {
      if (getRecordGame(item) !== selectedGame) return false;
      if (!isSuperAdmin && item.is_hidden) return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      return true;
    });
  }, [items, isSuperAdmin, categoryFilter, selectedGame]);

  const handleSync = async () => {
    setSyncing(true);
    setError(null);
    setFeedback(null);
    try {
      const result = await triggerServerNewsSync();
      await onRefreshNews();
      if (result.failed > 0) {
        setFeedback(
          interpolate(t.news.syncPartialWarning, {
            added: result.added,
            failed: result.failed,
          })
        );
      } else {
        setFeedback(interpolate(t.news.syncSuccess, { added: result.added }));
      }
    } catch (err) {
      setError(translateErrorMessage(err, t, t.errors.newsSyncFailed));
    } finally {
      setSyncing(false);
    }
  };

  const handleToggleHidden = async (item: EfootballNewsItem) => {
    setBusyId(item.id);
    setError(null);
    try {
      await toggleNewsVisibility(item.id, !item.is_hidden);
      await onRefreshNews();
    } catch (err) {
      setError(translateErrorMessage(err, t, t.errors.newsSaveFailed));
    } finally {
      setBusyId(null);
    }
  };

  const handleManualSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!titleFr.trim() || !summaryFr.trim()) return;
    setSavingManual(true);
    setError(null);
    setFeedback(null);
    try {
      await createManualNews({
        game: selectedGame,
        title_fr: titleFr,
        title_en: titleEn || titleFr,
        summary_fr: summaryFr,
        summary_en: summaryEn || summaryFr,
        category: manualCategory,
        source_url: sourceUrl,
        image_url: imageUrl,
      });
      setTitleFr('');
      setTitleEn('');
      setSummaryFr('');
      setSummaryEn('');
      setSourceUrl('');
      setImageUrl('');
      setShowManualForm(false);
      await onRefreshNews();
    } catch (err) {
      setError(translateErrorMessage(err, t, t.errors.newsSaveFailed));
    } finally {
      setSavingManual(false);
    }
  };

  const filterOptions: { id: CategoryFilter; label: string }[] = [
    { id: 'all', label: t.news.categories.all },
    { id: 'update', label: t.news.categories.update },
    { id: 'new_players', label: t.news.categories.new_players },
    { id: 'event', label: t.news.categories.event },
    { id: 'maintenance', label: t.news.categories.maintenance },
  ];

  const categoryColorClass = (cat: NewsCategory) => {
    switch (cat) {
      case 'update':
        return 'text-[#FFE600] border-[#FFE600]/35 bg-[#FFE600]/10';
      case 'new_players':
        return 'text-[#34D399] border-[#34D399]/35 bg-[#34D399]/10';
      case 'event':
        return 'text-[#C084FC] border-[#A855F7]/35 bg-[#A855F7]/12';
      case 'maintenance':
        return 'text-[#FCA5A5] border-[#EF4444]/35 bg-[#EF4444]/12';
    }
  };

  return (
    <div className="space-y-6 animate-enter">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold uppercase tracking-wider text-white">
            {interpolate(t.news.titleGame, { game: t.games[selectedGame] })}
          </h1>
          <p className="text-sm text-[#B8C4E0] mt-1">
            {isEfootball
              ? t.news.subtitleEfootball
              : interpolate(t.news.subtitleManualOnly, { game: t.games[selectedGame] })}
          </p>
        </div>

        {isSuperAdmin && (
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {isEfootball && (
              <button
                type="button"
                onClick={handleSync}
                disabled={syncing}
                className="min-h-[48px] px-4 rounded-xl hud-btn-primary disabled:opacity-50 text-[#050B24] text-xs sm:text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap"
              >
                <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
                <span>{syncing ? t.news.syncing : t.news.syncNow}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowManualForm((v) => !v)}
              className="min-h-[48px] px-4 rounded-xl bg-white/10 hover:bg-white/15 border border-white/12 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap"
            >
              <Plus className="w-4 h-4 text-[#FFE600]" />
              <span>{t.news.addManualBtn}</span>
            </button>
          </div>
        )}
      </div>

      {isSuperAdmin && !isEfootball && (
        <div className="p-3.5 rounded-xl bg-[#38BDF8]/10 border border-[#38BDF8]/30 text-xs sm:text-sm text-[#BAE6FD]">
          {interpolate(t.news.manualSourceHint, { game: t.games[selectedGame] })}
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/35 text-sm text-[#FCA5A5]">
          {error}
        </div>
      )}

      {feedback && (
        <div className="p-3.5 rounded-xl bg-[#34D399]/15 border border-[#34D399]/35 text-sm text-[#86EFAC]">
          {feedback}
        </div>
      )}

      {/* Formulaire d'ajout manuel admin */}
      {isSuperAdmin && showManualForm && (
        <form onSubmit={handleManualSubmit} className="hud-card rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-white uppercase tracking-wide">
              {t.news.manualTitle}
            </h2>
            <button
              type="button"
              onClick={() => setShowManualForm(false)}
              aria-label={t.common.close}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#B8C4E0] hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#B8C4E0] mb-1.5">
                {t.news.titleFrLabel}
              </label>
              <input
                type="text"
                required
                value={titleFr}
                onChange={(e) => setTitleFr(e.target.value)}
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#050B24]/85 border border-white/10 text-white text-sm focus:outline-none focus:border-[#FFE600]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#B8C4E0] mb-1.5">
                {t.news.titleEnLabel}
              </label>
              <input
                type="text"
                required
                value={titleEn}
                onChange={(e) => setTitleEn(e.target.value)}
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#050B24]/85 border border-white/10 text-white text-sm focus:outline-none focus:border-[#FFE600]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#B8C4E0] mb-1.5">
                {t.news.summaryFrLabel}
              </label>
              <textarea
                rows={3}
                required
                value={summaryFr}
                onChange={(e) => setSummaryFr(e.target.value)}
                className="w-full p-3.5 rounded-xl bg-[#050B24]/85 border border-white/10 text-white text-sm focus:outline-none focus:border-[#FFE600]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#B8C4E0] mb-1.5">
                {t.news.summaryEnLabel}
              </label>
              <textarea
                rows={3}
                required
                value={summaryEn}
                onChange={(e) => setSummaryEn(e.target.value)}
                className="w-full p-3.5 rounded-xl bg-[#050B24]/85 border border-white/10 text-white text-sm focus:outline-none focus:border-[#FFE600]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#B8C4E0] mb-1.5">
                {t.news.categoryLabel}
              </label>
              <select
                value={manualCategory}
                onChange={(e) => setManualCategory(e.target.value as NewsCategory)}
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#050B24]/85 border border-white/10 text-white text-sm focus:outline-none focus:border-[#FFE600]"
              >
                <option value="update">{t.news.categories.update}</option>
                <option value="new_players">{t.news.categories.new_players}</option>
                <option value="event">{t.news.categories.event}</option>
                <option value="maintenance">{t.news.categories.maintenance}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#B8C4E0] mb-1.5">
                {isEfootball ? t.news.sourceUrlLabel : t.news.sourceUrlRequiredManual}
              </label>
              <input
                type="url"
                required={!isEfootball}
                value={sourceUrl}
                onChange={(e) => setSourceUrl(e.target.value)}
                placeholder={isEfootball ? 'https://store.steampowered.com/...' : 'https://...'}
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#050B24]/85 border border-white/10 text-white text-sm focus:outline-none focus:border-[#FFE600]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#B8C4E0] mb-1.5">
                {t.news.imageUrlLabel}
              </label>
              <input
                type="url"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="https://..."
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#050B24]/85 border border-white/10 text-white text-sm focus:outline-none focus:border-[#FFE600]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={savingManual}
            className="min-h-[48px] px-6 rounded-xl hud-btn-primary disabled:opacity-50 text-[#050B24] text-sm font-bold"
          >
            {savingManual ? t.common.saving : t.news.publishBtn}
          </button>
        </form>
      )}

      {/* Filtres par catégorie */}
      <div className="hud-card rounded-xl p-1.5 overflow-x-auto no-scrollbar">
        <div className="flex gap-1.5 min-w-max">
          {filterOptions.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setCategoryFilter(opt.id)}
              className={`min-h-[44px] px-4 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                categoryFilter === opt.id
                  ? 'bg-[#FFE600] text-[#050B24] font-bold shadow-[0_6px_20px_-6px_rgba(255,230,0,0.45)]'
                  : 'text-[#B8C4E0] hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Liste des actualités avec photo */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-72 rounded-2xl hud-card animate-pulse" />
          ))}
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="hud-card rounded-2xl p-10 text-center space-y-2">
          <Newspaper className="w-9 h-9 text-[#FFE600] mx-auto" />
          <h2 className="text-base font-bold text-white">{t.news.emptyTitle}</h2>
          <p className="text-sm text-[#94A3B8] max-w-md mx-auto">
            {isEfootball
              ? t.news.emptySubtitle
              : interpolate(t.news.emptySubtitleManual, { game: t.games[selectedGame] })}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleItems.map((item) => {
            const title = cleanNewsText(lang === 'en' ? item.title_en : item.title_fr);
            const summary = cleanNewsText(lang === 'en' ? item.summary_en : item.summary_fr);
            const safeUrl = sanitizeExternalHttpUrl(item.source_url);
            const photoSrc = sanitizeExternalHttpUrl(item.image_url) || efootFuturisticArena;
            const catLabel = t.news.categories[item.category];

            return (
              <article
                key={item.id}
                className={`hud-card rounded-2xl overflow-hidden flex flex-col justify-between transition-colors ${
                  item.is_hidden ? 'opacity-60 border-[#EF4444]/35' : 'hover:border-[#FFE600]/35'
                }`}
              >
                <div>
                  <div className="relative aspect-[16/9] w-full bg-[#050B24] overflow-hidden">
                    <img
                      src={photoSrc}
                      alt={title}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        if (e.currentTarget.dataset.fallbackApplied) return;
                        e.currentTarget.dataset.fallbackApplied = '1';
                        e.currentTarget.src = efootFuturisticArena;
                      }}
                      className="w-full h-full object-cover object-center"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#070D26] via-transparent to-transparent" />
                  </div>

                  <div className="p-5 pb-3 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2.5 py-1 rounded-md border text-[11px] font-bold uppercase tracking-wider ${categoryColorClass(
                            item.category
                          )}`}
                        >
                          {catLabel}
                        </span>
                        {item.is_manual && (
                          <span className="px-2 py-0.5 rounded-md bg-white/10 text-[11px] font-semibold text-[#E2E8F0]">
                            {t.news.manualBadge}
                          </span>
                        )}
                        {item.is_hidden && (
                          <span className="px-2 py-0.5 rounded-md bg-[#EF4444]/20 text-[11px] font-semibold text-[#FCA5A5]">
                            {t.news.hiddenBadge}
                          </span>
                        )}
                      </div>

                      <time className="text-xs text-[#94A3B8] font-mono-num">
                        {formatCalendarDate(item.published_at, lang)}
                      </time>
                    </div>

                    <h2 className="font-display text-base sm:text-lg font-bold text-white leading-snug">
                      {title}
                    </h2>

                    <p className="text-sm text-[#CBD5E1] leading-relaxed">{summary}</p>
                  </div>
                </div>

                <div className="px-5 pb-5 pt-3 border-t border-white/[0.07] flex items-center justify-between gap-3">
                  {safeUrl ? (
                    <a
                      href={safeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[44px] inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#FFE600] hover:underline"
                    >
                      <span>{t.news.readSource}</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  ) : (
                    <span className="text-xs text-[#94A3B8]">
                      {t.common.brandTop} {t.common.brandBottom}
                    </span>
                  )}

                  {isSuperAdmin && (
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => handleToggleHidden(item)}
                      className="min-h-[44px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-[#E2E8F0] inline-flex items-center gap-1.5"
                    >
                      {item.is_hidden ? (
                        <>
                          <Eye className="w-3.5 h-3.5 text-[#34D399]" />
                          <span>{t.news.showBtn}</span>
                        </>
                      ) : (
                        <>
                          <EyeOff className="w-3.5 h-3.5 text-[#FCA5A5]" />
                          <span>{t.news.hideBtn}</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
