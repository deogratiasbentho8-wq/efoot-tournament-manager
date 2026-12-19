import 'dotenv/config';
import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { createClient } from '@supabase/supabase-js';
import { GoogleGenAI, Type } from '@google/genai';

const PORT = 3000;
const SUPER_ADMIN_EMAIL = 'deogratiasbentho8@gmail.com';
const STEAM_NEWS_URL =
  'https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=1665460&count=20';

type NewsCategory = 'update' | 'new_players' | 'event' | 'maintenance';

interface SteamNewsItem {
  gid: string;
  title: string;
  url: string;
  contents: string;
  date: number;
}

const STEAM_CLAN_IMAGE_BASE = 'https://clan.fastly.steamstatic.com/images';
const EFOOTBALL_HEADER_IMAGE_URL =
  'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1665460/header.jpg';

function stripBbCodeAndClean(raw: string): string {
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
    .replace(/<\/?[^>]+>/g, ' ')
    .replace(/&lt;\/?[^&]+&gt;/gi, ' ')
    .replace(/\r?\n+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function sanitizeExternalHttpUrl(raw?: string | null): string | null {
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

function extractSteamNewsImageUrl(contents: string): string {
  if (contents) {
    const patterns = [
      /\[img\s+src=["']([^"']+)["'][^\]]*\]/i,
      /\[img\]([^[\]]+?)\[\/img\]/i,
      /<img[^>]+src=["']([^"']+)["']/i,
      /(\{STEAM_CLAN_IMAGE\}\/[^\s\]"'<]+)/i,
    ];
    for (const regex of patterns) {
      const match = contents.match(regex);
      if (match?.[1]) {
        const expanded = match[1].trim().replace(/\{STEAM_CLAN_IMAGE\}/gi, STEAM_CLAN_IMAGE_BASE);
        const safe = sanitizeExternalHttpUrl(expanded);
        if (safe) return safe;
      }
    }
  }
  return EFOOTBALL_HEADER_IMAGE_URL;
}

function fallbackCategory(title: string, content: string): NewsCategory {
  const txt = `${title} ${content}`.toLowerCase();
  if (txt.includes('maintenance') || txt.includes('server')) return 'maintenance';
  if (
    txt.includes('player') ||
    txt.includes('show time') ||
    txt.includes('epic') ||
    txt.includes('big time') ||
    txt.includes('potw') ||
    txt.includes('pack')
  ) {
    return 'new_players';
  }
  if (
    txt.includes('campaign') ||
    txt.includes('event') ||
    txt.includes('tour') ||
    txt.includes('championship') ||
    txt.includes('cup')
  ) {
    return 'event';
  }
  return 'update';
}

function normalizeCategory(raw: string | undefined, title: string, content: string): NewsCategory {
  if (
    raw === 'update' ||
    raw === 'new_players' ||
    raw === 'event' ||
    raw === 'maintenance'
  ) {
    return raw;
  }
  return fallbackCategory(title, content);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/news/sync', async (req, res) => {
    const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
    const supabaseAnonKey =
      process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
    const supabaseServiceRole = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const geminiApiKey = process.env.GEMINI_API_KEY;

    if (!supabaseUrl || !supabaseAnonKey) {
      res.status(500).json({ error: 'Supabase configuration is missing on server.' });
      return;
    }

    const authHeader = req.headers.authorization;
    const bearerToken = authHeader?.startsWith('Bearer ')
      ? authHeader.slice('Bearer '.length).trim()
      : '';

    if (!bearerToken) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const authVerifier = createClient(supabaseUrl, supabaseAnonKey);
    const {
      data: { user },
      error: authError,
    } = await authVerifier.auth.getUser(bearerToken);

    if (authError || !user || user.email?.toLowerCase() !== SUPER_ADMIN_EMAIL) {
      res.status(403).json({ error: 'Super admin privileges required.' });
      return;
    }

    const dbClient = supabaseServiceRole
      ? createClient(supabaseUrl, supabaseServiceRole)
      : createClient(supabaseUrl, supabaseAnonKey, {
          global: {
            headers: {
              Authorization: `Bearer ${bearerToken}`,
            },
          },
        });

    try {
      const steamRes = await fetch(STEAM_NEWS_URL, {
        headers: { Accept: 'application/json' },
      });

      if (!steamRes.ok) {
        res.status(502).json({
          keptExisting: true,
          error: `Steam API responded with HTTP ${steamRes.status}`,
        });
        return;
      }

      const steamPayload = (await steamRes.json()) as {
        appnews?: { newsitems?: SteamNewsItem[] };
      };
      const rawItems = steamPayload?.appnews?.newsitems ?? [];
      if (!Array.isArray(rawItems) || rawItems.length === 0) {
        res.json({ ok: true, added: 0, skipped: 0, failed: 0 });
        return;
      }

      const gids = rawItems.map((i) => String(i.gid)).filter(Boolean);
      let hasImageColumn = true;
      let existingRows: Array<{
        gid: string;
        title_fr: string;
        title_en: string;
        summary_fr: string;
        summary_en: string;
        image_url?: string | null;
      }> = [];

      const { data: rowsWithImg, error: selectImgErr } = await dbClient
        .from('efootball_news')
        .select('gid, title_fr, title_en, summary_fr, summary_en, image_url')
        .in('gid', gids);

      if (selectImgErr) {
        if (selectImgErr.message?.includes('image_url')) {
          hasImageColumn = false;
          const { data: rowsFallback, error: selectFallbackErr } = await dbClient
            .from('efootball_news')
            .select('gid, title_fr, title_en, summary_fr, summary_en')
            .in('gid', gids);
          if (selectFallbackErr) {
            res.status(500).json({ error: selectFallbackErr.message });
            return;
          }
          existingRows = rowsFallback ?? [];
        } else {
          res.status(500).json({ error: selectImgErr.message });
          return;
        }
      } else {
        existingRows = rowsWithImg ?? [];
      }

      const existingMap = new Map(existingRows.map((r) => [r.gid, r]));

      // Backfill image_url & strip leftover [p]/[/p]/BBCode tags on already-synced Steam news
      for (const item of rawItems) {
        const gid = String(item.gid || '');
        if (!gid) continue;
        const existing = existingMap.get(gid);
        if (!existing) continue;

        const cleanedTitleFr = stripBbCodeAndClean(existing.title_fr);
        const cleanedTitleEn = stripBbCodeAndClean(existing.title_en);
        const cleanedSummaryFr = stripBbCodeAndClean(existing.summary_fr);
        const cleanedSummaryEn = stripBbCodeAndClean(existing.summary_en);
        const extractedImage = extractSteamNewsImageUrl(item.contents);

        const textChanged =
          cleanedTitleFr !== existing.title_fr ||
          cleanedTitleEn !== existing.title_en ||
          cleanedSummaryFr !== existing.summary_fr ||
          cleanedSummaryEn !== existing.summary_en;
        const imageMissing = hasImageColumn && !existing.image_url;

        if (textChanged || imageMissing) {
          const patch: Record<string, string> = {};
          if (textChanged) {
            patch.title_fr = cleanedTitleFr;
            patch.title_en = cleanedTitleEn;
            patch.summary_fr = cleanedSummaryFr;
            patch.summary_en = cleanedSummaryEn;
          }
          if (imageMissing) {
            patch.image_url = extractedImage;
          }
          await dbClient.from('efootball_news').update(patch).eq('gid', gid);
        }
      }

      const freshItems = rawItems.filter(
        (item) => item.gid && !existingMap.has(String(item.gid))
      );

      if (freshItems.length === 0) {
        res.json({ ok: true, added: 0, skipped: rawItems.length, failed: 0 });
        return;
      }

      if (!geminiApiKey) {
        console.error(
          '[news-sync] GEMINI_API_KEY is missing; skipping news save so items retry on next sync.'
        );
        res.status(500).json({
          keptExisting: true,
          added: 0,
          failed: freshItems.length,
          error: 'Gemini configuration missing; news items were not saved and will retry later.',
        });
        return;
      }

      const ai = new GoogleGenAI({
        apiKey: geminiApiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const rowsToInsert = [];
      let failedCount = 0;

      for (const item of freshItems) {
        const cleanTitle = stripBbCodeAndClean(item.title).slice(0, 180) || 'eFootball News';
        const cleanContent = stripBbCodeAndClean(item.contents).slice(0, 2200);
        const publishedAt = new Date((Number(item.date) || 0) * 1000).toISOString();
        const safeSourceUrl = sanitizeExternalHttpUrl(item.url);
        const imageUrl = extractSteamNewsImageUrl(item.contents);

        let titleFr = '';
        let titleEn = '';
        let summaryFr = '';
        let summaryEn = '';
        let category: NewsCategory = fallbackCategory(cleanTitle, cleanContent);

        try {
          const prompt = [
            'Tu es un rédacteur neutre et strict pour une application eFootball.',
            'À partir UNIQUEMENT du texte officiel Steam ci-dessous, rédige sans RIEN inventer (aucun chiffre, date, joueur ou événement absent du texte) :',
            '- title_fr : titre court et fidèle en français (max 90 caractères)',
            '- summary_fr : résumé court en français (1 à 2 phrases, max 240 caractères, sans balise HTML ni BBCode)',
            '- title_en : short faithful title in English (max 90 chars)',
            '- summary_en : short summary in English (1 to 2 sentences, max 240 chars, plain text only, no HTML or BBCode)',
            '- category : exactement une valeur parmi update, new_players, event, maintenance',
            '',
            `TITRE SOURCE : ${cleanTitle}`,
            `CONTENU SOURCE : ${cleanContent || cleanTitle}`,
          ].join('\n');

          const response = await ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: prompt,
            config: {
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  title_fr: { type: Type.STRING },
                  summary_fr: { type: Type.STRING },
                  title_en: { type: Type.STRING },
                  summary_en: { type: Type.STRING },
                  category: {
                    type: Type.STRING,
                    enum: ['update', 'new_players', 'event', 'maintenance'],
                  },
                },
                required: ['title_fr', 'summary_fr', 'title_en', 'summary_en', 'category'],
              },
            },
          });

          const text = response.text;
          if (!text) {
            throw new Error('Empty response text from Gemini');
          }

          const parsed = JSON.parse(text) as {
            title_fr?: string;
            summary_fr?: string;
            title_en?: string;
            summary_en?: string;
            category?: string;
          };

          titleFr = stripBbCodeAndClean(parsed.title_fr ?? '').slice(0, 140);
          summaryFr = stripBbCodeAndClean(parsed.summary_fr ?? '').slice(0, 400);
          titleEn = stripBbCodeAndClean(parsed.title_en ?? '').slice(0, 140);
          summaryEn = stripBbCodeAndClean(parsed.summary_en ?? '').slice(0, 400);
          category = normalizeCategory(parsed.category, cleanTitle, cleanContent);

          if (!titleFr || !summaryFr || !titleEn || !summaryEn) {
            throw new Error('Incomplete Gemini JSON fields');
          }
        } catch (geminiErr) {
          failedCount += 1;
          console.error(
            `[news-sync] Gemini failed for Steam gid=${item.gid}; item skipped for next sync:`,
            geminiErr
          );
          continue;
        }

        const row: Record<string, unknown> = {
          gid: String(item.gid),
          game: 'efootball',
          title_fr: titleFr,
          title_en: titleEn,
          summary_fr: summaryFr,
          summary_en: summaryEn,
          category,
          source_url: safeSourceUrl,
          published_at: publishedAt,
          is_hidden: false,
          is_manual: false,
        };
        if (hasImageColumn) {
          row.image_url = imageUrl;
        }
        rowsToInsert.push(row);
      }

      if (rowsToInsert.length === 0) {
        res.status(502).json({
          keptExisting: true,
          added: 0,
          skipped: rawItems.length - freshItems.length,
          failed: failedCount,
          error:
            'Gemini summarization failed for new Steam articles. Items were skipped and will retry on next sync.',
        });
        return;
      }

      let { error: upsertErr } = await dbClient
        .from('efootball_news')
        .upsert(rowsToInsert, { onConflict: 'gid', ignoreDuplicates: true });

      if (upsertErr && /column .*game/i.test(upsertErr.message ?? '')) {
        const legacyRows = rowsToInsert.map(({ game: _g, ...rest }) => rest);
        const retry = await dbClient
          .from('efootball_news')
          .upsert(legacyRows, { onConflict: 'gid', ignoreDuplicates: true });
        upsertErr = retry.error;
      }

      if (upsertErr) {
        res.status(500).json({ keptExisting: true, error: upsertErr.message });
        return;
      }

      res.json({
        ok: true,
        added: rowsToInsert.length,
        skipped: rawItems.length - freshItems.length,
        failed: failedCount,
      });
    } catch (err) {
      console.error('[news-sync] Unexpected sync failure:', err);
      res.status(500).json({
        keptExisting: true,
        error: err instanceof Error ? err.message : 'Unexpected sync failure.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
