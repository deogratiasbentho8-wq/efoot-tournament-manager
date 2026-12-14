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

export async function fetchEfootballNews(limit = 40): Promise<EfootballNewsItem[]> {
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
  title_fr: string;
  title_en: string;
  summary_fr: string;
  summary_en: string;
  category: NewsCategory;
  source_url?: string;
}): Promise<EfootballNewsItem> {
  const client = requireSupabase();
  const safeUrl = sanitizeExternalHttpUrl(input.source_url);
  const gid = `manual-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const { data, error } = await client
    .from('efootball_news')
    .insert({
      gid,
      title_fr: input.title_fr.trim(),
      title_en: input.title_en.trim() || input.title_fr.trim(),
      summary_fr: input.summary_fr.trim(),
      summary_en: input.summary_en.trim() || input.summary_fr.trim(),
      category: input.category,
      source_url: safeUrl,
      published_at: new Date().toISOString(),
      is_hidden: false,
      is_manual: true,
    })
    .select()
    .single();

  if (error) throw error;
  return data as EfootballNewsItem;
}
