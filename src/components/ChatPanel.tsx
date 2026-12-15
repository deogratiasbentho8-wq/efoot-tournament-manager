import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  MessageSquare,
  RefreshCw,
  Send,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { translateErrorMessage, useTranslation } from '../contexts/LanguageContext';
import { isSuperAdminEmail } from '../lib/admin';
import {
  deleteChatMessage,
  fetchChatMessages,
  sendChatMessage,
  subscribeToChatMessages,
  validateChatMessageContent,
  type PlatformMessageWithSender,
} from '../lib/chatApi';
import type { ChatTarget } from '../types/database';
import { Avatar } from './ui/Avatar';

interface ChatPanelProps {
  target: ChatTarget;
  title?: string;
  subtitle?: string;
  organizerUserId?: string | null;
  onRequireAuth?: () => void;
  compact?: boolean;
}

export function ChatPanel({
  target,
  title,
  subtitle,
  organizerUserId,
  onRequireAuth,
  compact = false,
}: ChatPanelProps) {
  const { user, profile } = useAuth();
  const { lang, t } = useTranslation();
  const isSuperAdmin = isSuperAdminEmail(user?.email);

  const [messages, setMessages] = useState<PlatformMessageWithSender[]>([]);
  const [loading, setLoading] = useState(true);
  const [setupMissing, setSetupMissing] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const listRef = useRef<HTMLDivElement | null>(null);
  const targetKey =
    target.scope === 'tournament'
      ? `t:${target.tournamentId}`
      : target.scope === 'match'
      ? `m:${target.matchId}`
      : target.scope === 'season_match'
      ? `sm:${target.seasonMatchId}`
      : `fm:${target.friendlyMatchId}`;

  const loadMessages = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetchChatMessages(target);
      setMessages(res.messages);
      setSetupMissing(res.setupMissing);
      setError((prev) => (prev && !prev.startsWith('BLOCKED:') ? null : prev));
    } catch (err) {
      if (!silent) {
        setError(translateErrorMessage(err, t, t.errors.generic));
      }
    } finally {
      if (!silent) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetKey]);

  useEffect(() => {
    void loadMessages(false);
    const unsubscribe = subscribeToChatMessages(target, () => {
      void loadMessages(true);
    });
    const poll = window.setInterval(() => {
      void loadMessages(true);
    }, 8000);
    return () => {
      unsubscribe();
      window.clearInterval(poll);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetKey, loadMessages]);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages.length]);

  const getValidationErrorMessage = (
    reason: 'empty' | 'too_long' | 'phone' | 'link_or_email' | 'contact_keyword'
  ): string => {
    switch (reason) {
      case 'phone':
        return t.chat.blockedPhone;
      case 'link_or_email':
        return t.chat.blockedLinkOrEmail;
      case 'contact_keyword':
        return t.chat.blockedKeyword;
      case 'too_long':
        return t.chat.tooLong;
      default:
        return t.errors.generic;
    }
  };

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth?.();
      return;
    }
    setError(null);
    const check = validateChatMessageContent(draft);
    if (!check.ok) {
      if (check.reason !== 'empty') {
        setError(getValidationErrorMessage(check.reason));
      }
      return;
    }

    setSending(true);
    try {
      await sendChatMessage({
        target,
        userId: user.id,
        content: check.cleaned,
      });
      setDraft('');
      await loadMessages(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.startsWith('CHAT_BLOCKED:')) {
        const reason = msg.replace('CHAT_BLOCKED:', '') as
          | 'phone'
          | 'link_or_email'
          | 'contact_keyword'
          | 'too_long';
        setError(getValidationErrorMessage(reason));
      } else {
        setError(translateErrorMessage(err, t, t.errors.actionFailed));
      }
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async (messageId: string) => {
    setDeletingId(messageId);
    setError(null);
    try {
      await deleteChatMessage(messageId);
      await loadMessages(true);
    } catch (err) {
      setError(translateErrorMessage(err, t, t.errors.actionFailed));
    } finally {
      setDeletingId(null);
    }
  };

  const formatMsgTime = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return t.chat.justNow;
    return d.toLocaleTimeString(lang === 'en' ? 'en-US' : 'fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const resolvedTitle =
    title ?? (target.scope === 'tournament' ? t.chat.tournamentTitle : t.chat.matchTitle);
  const resolvedSubtitle =
    subtitle ??
    (target.scope === 'tournament' ? t.chat.tournamentSubtitle : t.chat.matchSubtitle);

  const canDeleteMessage = (msg: PlatformMessageWithSender) => {
    if (!user) return false;
    if (msg.sender_id === user.id) return true;
    if (isSuperAdmin) return true;
    if (organizerUserId && organizerUserId === user.id) return true;
    return false;
  };

  return (
    <div
      className={`rounded-2xl border border-white/10 bg-[#050B24]/80 flex flex-col ${
        compact ? 'p-3.5 space-y-3' : 'p-4 sm:p-5 space-y-3.5'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <MessageSquare className="w-4 h-4 text-[#FFE600] shrink-0" />
            <span className="truncate">{resolvedTitle}</span>
          </div>
          <p className="text-xs text-[#94A3B8] mt-0.5">{resolvedSubtitle}</p>
        </div>

        <button
          type="button"
          onClick={() => void loadMessages(false)}
          aria-label={t.chat.refreshAria}
          className="min-h-[36px] min-w-[36px] rounded-lg bg-white/5 hover:bg-white/10 text-[#CBD5E1] flex items-center justify-center shrink-0 transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <div className="rounded-xl bg-[#FFE600]/10 border border-[#FFE600]/30 px-3 py-2 flex items-start gap-2 text-[11px] sm:text-xs text-[#FEF08A]">
        <ShieldAlert className="w-4 h-4 text-[#FFE600] shrink-0 mt-0.5" />
        <span>{t.chat.antiContactNotice}</span>
      </div>

      {setupMissing ? (
        <div className="rounded-xl bg-[#EF4444]/10 border border-[#EF4444]/30 p-4 text-xs text-[#FCA5A5] text-center">
          {t.chat.setupMissing}
        </div>
      ) : (
        <>
          <div
            ref={listRef}
            className={`overflow-y-auto space-y-2.5 pr-1 ${
              compact ? 'max-h-52 min-h-[120px]' : 'max-h-80 min-h-[160px]'
            }`}
          >
            {loading && messages.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#94A3B8]">{t.common.loading}</div>
            ) : messages.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#94A3B8]">
                {t.chat.emptyMessages}
              </div>
            ) : (
              messages.map((msg) => {
                const isOwn = user?.id === msg.sender_id;
                const isOrg = Boolean(organizerUserId && msg.sender_id === organizerUserId);
                return (
                  <div
                    key={msg.id}
                    className={`flex items-start gap-2.5 ${isOwn ? 'flex-row-reverse' : ''}`}
                  >
                    <Avatar
                      name={msg.sender_pseudo}
                      src={msg.sender_avatar_url}
                      size="sm"
                    />
                    <div
                      className={`max-w-[82%] rounded-2xl px-3.5 py-2 border text-xs sm:text-sm space-y-1 ${
                        isOwn
                          ? 'bg-[#FFE600]/15 border-[#FFE600]/35 text-white rounded-tr-sm'
                          : 'bg-[#091540]/90 border-white/10 text-[#E2E8F0] rounded-tl-sm'
                      }`}
                    >
                      <div
                        className={`flex items-center gap-2 text-[11px] ${
                          isOwn ? 'justify-end' : 'justify-start'
                        }`}
                      >
                        <span className="font-bold text-white truncate max-w-[140px]">
                          {msg.sender_pseudo}
                        </span>
                        {isOrg && (
                          <span className="px-1.5 py-0.5 rounded bg-[#FFE600]/20 text-[#FFE600] text-[10px] font-bold uppercase">
                            {t.chat.organizerBadge}
                          </span>
                        )}
                        <span className="text-[#94A3B8]">{formatMsgTime(msg.created_at)}</span>
                        {canDeleteMessage(msg) && (
                          <button
                            type="button"
                            disabled={deletingId === msg.id}
                            onClick={() => void handleDelete(msg.id)}
                            aria-label={t.chat.deleteMessageAria}
                            className="text-[#94A3B8] hover:text-[#FCA5A5] transition-colors disabled:opacity-40"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                      <p className="whitespace-pre-wrap break-words leading-relaxed">
                        {msg.content}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {error && (
            <div className="p-2.5 rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/35 text-xs text-[#FCA5A5]">
              {error}
            </div>
          )}

          {!user ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
              <span className="text-xs text-[#B8C4E0]">{t.chat.signInToChat}</span>
              {onRequireAuth && (
                <button
                  type="button"
                  onClick={onRequireAuth}
                  className="min-h-[40px] px-4 rounded-xl hud-btn-primary text-[#050B24] text-xs font-bold shrink-0"
                >
                  {t.myMatches.signInBtn}
                </button>
              )}
            </div>
          ) : profile?.is_banned && !isSuperAdmin ? (
            <div className="p-2.5 rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/35 text-xs text-[#FCA5A5] text-center">
              {t.chat.bannedCannotChat}
            </div>
          ) : (
            <form onSubmit={handleSend} className="flex items-center gap-2 pt-1">
              <input
                type="text"
                maxLength={500}
                value={draft}
                onChange={(e) => {
                  setDraft(e.target.value);
                  if (error) setError(null);
                }}
                placeholder={t.chat.placeholder}
                className="flex-1 min-w-0 min-h-[44px] px-3.5 rounded-xl bg-[#091540] border border-white/12 text-white placeholder-[#94A3B8] text-xs sm:text-sm focus:outline-none focus:border-[#FFE600]"
              />
              <button
                type="submit"
                disabled={sending || !draft.trim()}
                className="min-h-[44px] px-4 rounded-xl hud-btn-primary disabled:opacity-45 text-[#050B24] text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">
                  {sending ? t.chat.sending : t.chat.sendBtn}
                </span>
              </button>
            </form>
          )}
        </>
      )}
    </div>
  );
}
