import { DEFAULT_GAME, type GameId } from './games';
import { supabase } from './supabase';
import type { EfootballNewsItem, NewsCategory } from '../types/database';

function requireSupabase() {
  if (!supabase) {
    throw new Error('Supabase non configuré.');
  }
  return supabase;
}

export function sanitizeExternalHttpUrl(raw?: string | null): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function cleanNewsText(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .replace(/\{STEAM_CLAN_IMAGE\}[^\s\]"']*/gi, ' ')
    .replace(/\[img[^\]]*\][\s\S]*?\[\/img\]/gi, ' ')
    .replace(/\[url=([^\]]*)\]([\s\S]*?)\[\/url\]/gi, '$2')
    .replace(/\\?\[\/?p(?:\s+[^\]]*|=[^\]]*)?\\?\]/gi, ' ')
    .replace(
      /\\?\[\/?(?:b|i|u|s|strike|h1|h2|h3|h4|h5|h6|list|\*|olist|quote|code|spoiler|table|tr|td|th|url|noparse|img|center|left|right|color|size|font|hr|br)(?:[\s=][^\]]*)?\\?\]/gi,
      ' '
    )
    .replace(/<\/?(?:p|br|div|span|strong|em|b|i|ul|ol|li|a|img|h[1-6])(?:\s+[^>]*)?>/gi, ' ')
    .replace(/&lt;\/?(?:p|br|div|span|strong|em|b|i|a|img)(?:\s+[^&]*)?&gt;/gi, ' ')
    .replace(/\r?\n+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export async function fetchEfootballNews(limit = 60): Promise<EfootballNewsItem[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('efootball_news')
    .select('*')
    .order('published_at', { ascending: false })
    .limit(limit);

  if (error) {
    if (
      error.code === '42P01' ||
      error.code === 'PGRST205' ||
      error.message.includes('efootball_news')
    ) {
      return [];
    }
    throw error;
  }

  return (data ?? []) as EfootballNewsItem[];
}

export async function triggerServerNewsSync(): Promise<{
  added: number;
  skipped: number;
  failed: number;
}> {
  const client = requireSupabase();
  const { data: sessionData } = await client.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  if (!accessToken) {
    throw new Error('Session administrateur requise.');
  }

  const res = await fetch('/api/news/sync', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
  });

  const body = (await res.json().catch(() => ({}))) as {
    added?: number;
    skipped?: number;
    failed?: number;
    error?: string;
  };

  if (!res.ok) {
    throw new Error(body.error || 'Steam sync failed.');
  }

  return {
    added: Number(body.added ?? 0),
    skipped: Number(body.skipped ?? 0),
    failed: Number(body.failed ?? 0),
  };
}

export async function toggleNewsVisibility(newsId: string, isHidden: boolean): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('efootball_news')
    .update({ is_hidden: isHidden })
    .eq('id', newsId);
  if (error) throw error;
}

export async function createManualNews(input: {
  game?: GameId;
  title_fr: string;
  title_en: string;
  summary_fr: string;
  summary_en: string;
  category: NewsCategory;
  source_url?: string;
  image_url?: string;
}): Promise<EfootballNewsItem> {
  const client = requireSupabase();
  const safeUrl = sanitizeExternalHttpUrl(input.source_url);
  const safeImageUrl = sanitizeExternalHttpUrl(input.image_url);
  const gid = `manual-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const game: GameId = input.game ?? DEFAULT_GAME;

  const basePayload = {
    gid,
    title_fr: cleanNewsText(input.title_fr),
    title_en: cleanNewsText(input.title_en || input.title_fr),
    summary_fr: cleanNewsText(input.summary_fr),
    summary_en: cleanNewsText(input.summary_en || input.summary_fr),
    category: input.category,
    source_url: safeUrl,
    image_url: safeImageUrl,
    published_at: new Date().toISOString(),
    is_hidden: false,
    is_manual: true,
  };

  const { data, error } = await client
    .from('efootball_news')
    .insert({ ...basePayload, game })
    .select()
    .single();

  if (error) {
    const msg = error.message ?? '';
    if (
      (error.code === 'PGRST204' || error.code === '42703' || /column .*game/i.test(msg)) &&
      game === 'efootball'
    ) {
      const { data: legacyData, error: legacyErr } = await client
        .from('efootball_news')
        .insert(basePayload)
        .select()
        .single();
      if (legacyErr) throw legacyErr;
      return legacyData as EfootballNewsItem;
    }
    throw error;
  }
  return data as EfootballNewsItem;
}
