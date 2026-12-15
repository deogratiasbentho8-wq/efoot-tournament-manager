import { supabase } from './supabase';
import type { ChatTarget, PlatformMessage } from '../types/database';

function requireSupabase() {
  if (!supabase) {
    throw new Error('Supabase non configuré.');
  }
  return supabase;
}

export interface PlatformMessageWithSender extends PlatformMessage {
  sender_pseudo: string;
  sender_avatar_url: string | null;
}

export interface ChatFetchResult {
  messages: PlatformMessageWithSender[];
  setupMissing: boolean;
}

export type ChatValidationReason =
  | 'empty'
  | 'too_long'
  | 'phone'
  | 'link_or_email'
  | 'contact_keyword';

export type ChatValidationResult =
  | { ok: true; cleaned: string }
  | { ok: false; reason: ChatValidationReason };

const ZERO_WIDTH_RE = /[\u200B-\u200D\uFEFF]/g;
const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;
const HANDLE_RE = /(^|[^a-z0-9_])@[a-z0-9_.-]{2,}/i;
const URL_RE =
  /(https?:\/\/|www\.|wa\.me|t\.me|discord\.gg|discord\.com|instagram\.com|facebook\.com|fb\.com|tiktok\.com|snapchat\.com|youtu\.be|bit\.ly)/i;
const DOMAIN_RE =
  /\b[a-z0-9-]{2,}\.(com|fr|net|org|io|me|gg|ly|bj|ci|sn|cm|tg|bf|ml|ne|gn|co|uk|de|app|xyz)\b/i;
const PHONE_DIGITS_RE = /(?:\+|00)?\d(?:[\s.\-_/()]*\d){6,}/;
const PHONE_INTL_RE = /(?:\+|00)[\s.\-_]*\d(?:[\s.\-_/()]*\d){4,}/;
const CONTACT_KEYWORD_RE =
  /(?:^|[^a-z0-9À-ÿ])(whatsapp|watsap|wathsapp|whatsap|whats\s*app|telegram|télégram|téléphone|telephone|numéro|numero|phone|contact|contacte|contactez|snapchat|snap|instagram|insta|facebook|messenger|discord|signal|viber|imo|wechat|tiktok|inbox)(?:$|[^a-z0-9À-ÿ])/i;

export function validateChatMessageContent(rawText: string): ChatValidationResult {
  const cleaned = rawText.replace(ZERO_WIDTH_RE, '').trim();
  if (!cleaned) {
    return { ok: false, reason: 'empty' };
  }
  if (cleaned.length > 500) {
    return { ok: false, reason: 'too_long' };
  }
  if (
    EMAIL_RE.test(cleaned) ||
    HANDLE_RE.test(cleaned) ||
    URL_RE.test(cleaned) ||
    DOMAIN_RE.test(cleaned)
  ) {
    return { ok: false, reason: 'link_or_email' };
  }
  if (PHONE_DIGITS_RE.test(cleaned) || PHONE_INTL_RE.test(cleaned)) {
    return { ok: false, reason: 'phone' };
  }
  if (CONTACT_KEYWORD_RE.test(cleaned)) {
    return { ok: false, reason: 'contact_keyword' };
  }
  return { ok: true, cleaned };
}

function getTargetColumnAndId(target: ChatTarget): { column: string; id: string } {
  switch (target.scope) {
    case 'tournament':
      return { column: 'tournament_id', id: target.tournamentId };
    case 'match':
      return { column: 'match_id', id: target.matchId };
    case 'season_match':
      return { column: 'season_match_id', id: target.seasonMatchId };
    case 'friendly_match':
      return { column: 'friendly_match_id', id: target.friendlyMatchId };
  }
}

function isMissingChatTableError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: string }).code ?? '';
  const msg = (err as { message?: string }).message ?? '';
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('platform_messages')
  );
}

export async function fetchChatMessages(target: ChatTarget): Promise<ChatFetchResult> {
  if (!supabase) {
    return { messages: [], setupMissing: false };
  }

  const { column, id } = getTargetColumnAndId(target);
  const { data, error } = await supabase
    .from('platform_messages')
    .select('*')
    .eq('scope', target.scope)
    .eq(column, id)
    .order('created_at', { ascending: true })
    .limit(150);

  if (error) {
    if (isMissingChatTableError(error)) {
      return { messages: [], setupMissing: true };
    }
    throw error;
  }

  const rows = (data ?? []) as PlatformMessage[];
  if (rows.length === 0) {
    return { messages: [], setupMissing: false };
  }

  const senderIds = Array.from(new Set(rows.map((r) => r.sender_id)));
  const { data: profilesData } = await supabase
    .from('profiles')
    .select('id, pseudo, avatar_url')
    .in('id', senderIds);

  const profileMap = new Map<string, { pseudo: string; avatar_url: string | null }>();
  (profilesData ?? []).forEach((p: { id: string; pseudo: string; avatar_url: string | null }) => {
    profileMap.set(p.id, { pseudo: p.pseudo, avatar_url: p.avatar_url });
  });

  const enriched: PlatformMessageWithSender[] = rows.map((row) => {
    const sender = profileMap.get(row.sender_id);
    return {
      ...row,
      sender_pseudo: sender?.pseudo ?? 'Joueur',
      sender_avatar_url: sender?.avatar_url ?? null,
    };
  });

  return { messages: enriched, setupMissing: false };
}

export async function sendChatMessage(input: {
  target: ChatTarget;
  userId: string;
  content: string;
}): Promise<void> {
  const client = requireSupabase();
  const validation = validateChatMessageContent(input.content);
  if (!validation.ok) {
    throw new Error(`CHAT_BLOCKED:${validation.reason}`);
  }

  const payload = {
    scope: input.target.scope,
    tournament_id: input.target.scope === 'tournament' ? input.target.tournamentId : null,
    match_id: input.target.scope === 'match' ? input.target.matchId : null,
    season_match_id: input.target.scope === 'season_match' ? input.target.seasonMatchId : null,
    friendly_match_id:
      input.target.scope === 'friendly_match' ? input.target.friendlyMatchId : null,
    sender_id: input.userId,
    content: validation.cleaned,
  };

  const { error } = await client.from('platform_messages').insert(payload);
  if (error) throw error;
}

export async function deleteChatMessage(messageId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('platform_messages').delete().eq('id', messageId);
  if (error) throw error;
}

export function subscribeToChatMessages(
  target: ChatTarget,
  onChange: () => void
): () => void {
  if (!supabase) return () => {};
  const client = supabase;
  const { column, id } = getTargetColumnAndId(target);

  const channel = client
    .channel(`chat:${target.scope}:${id}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'platform_messages',
        filter: `${column}=eq.${id}`,
      },
      () => {
        onChange();
      }
    )
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}
