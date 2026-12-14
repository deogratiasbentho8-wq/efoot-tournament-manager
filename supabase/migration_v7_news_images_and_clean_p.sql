-- ============================================================================
-- eFoot Manager - Migration V7 : Photos sur les actualités & nettoyage [p]/[/p]
-- Script additif, idempotent et non destructif : ne supprime aucune donnée.
-- Exécutez ce fichier dans l'Éditeur SQL de Supabase.
-- ============================================================================

alter table public.efootball_news
  add column if not exists image_url text;

-- Nettoyage non destructif des balises [p], [/p], [img], [b], [url], <p>, etc.
-- éventuellement présentes dans les actualités déjà enregistrées.
update public.efootball_news
set
  title_fr = btrim(
    regexp_replace(
      regexp_replace(
        regexp_replace(
          regexp_replace(title_fr, '\[img[^]]*\].*?\[/img\]', ' ', 'gi'),
          '\{STEAM_CLAN_IMAGE\}[^[:space:]]*', ' ', 'gi'
        ),
        '\[/?(p|b|i|u|s|strike|h1|h2|h3|h4|h5|h6|list|\*|olist|quote|code|spoiler|table|tr|td|th|url|noparse|img|center|left|right|color|size|font|hr|br)([[:space:]=][^]]*)?\]|<[^>]+>',
        ' ',
        'gi'
      ),
      '[[:space:]]{2,}', ' ', 'g'
    )
  ),
  title_en = btrim(
    regexp_replace(
      regexp_replace(
        regexp_replace(
          regexp_replace(title_en, '\[img[^]]*\].*?\[/img\]', ' ', 'gi'),
          '\{STEAM_CLAN_IMAGE\}[^[:space:]]*', ' ', 'gi'
        ),
        '\[/?(p|b|i|u|s|strike|h1|h2|h3|h4|h5|h6|list|\*|olist|quote|code|spoiler|table|tr|td|th|url|noparse|img|center|left|right|color|size|font|hr|br)([[:space:]=][^]]*)?\]|<[^>]+>',
        ' ',
        'gi'
      ),
      '[[:space:]]{2,}', ' ', 'g'
    )
  ),
  summary_fr = btrim(
    regexp_replace(
      regexp_replace(
        regexp_replace(
          regexp_replace(summary_fr, '\[img[^]]*\].*?\[/img\]', ' ', 'gi'),
          '\{STEAM_CLAN_IMAGE\}[^[:space:]]*', ' ', 'gi'
        ),
        '\[/?(p|b|i|u|s|strike|h1|h2|h3|h4|h5|h6|list|\*|olist|quote|code|spoiler|table|tr|td|th|url|noparse|img|center|left|right|color|size|font|hr|br)([[:space:]=][^]]*)?\]|<[^>]+>',
        ' ',
        'gi'
      ),
      '[[:space:]]{2,}', ' ', 'g'
    )
  ),
  summary_en = btrim(
    regexp_replace(
      regexp_replace(
        regexp_replace(
          regexp_replace(summary_en, '\[img[^]]*\].*?\[/img\]', ' ', 'gi'),
          '\{STEAM_CLAN_IMAGE\}[^[:space:]]*', ' ', 'gi'
        ),
        '\[/?(p|b|i|u|s|strike|h1|h2|h3|h4|h5|h6|list|\*|olist|quote|code|spoiler|table|tr|td|th|url|noparse|img|center|left|right|color|size|font|hr|br)([[:space:]=][^]]*)?\]|<[^>]+>',
        ' ',
        'gi'
      ),
      '[[:space:]]{2,}', ' ', 'g'
    )
  )
where
  title_fr ~* '\[/?(p|b|i|u|s|strike|h[1-6]|list|\*|olist|quote|code|spoiler|table|tr|td|th|url|noparse|img|center|left|right|color|size|font|hr|br)|<[^>]+>|\{STEAM_CLAN_IMAGE\}'
  or title_en ~* '\[/?(p|b|i|u|s|strike|h[1-6]|list|\*|olist|quote|code|spoiler|table|tr|td|th|url|noparse|img|center|left|right|color|size|font|hr|br)|<[^>]+>|\{STEAM_CLAN_IMAGE\}'
  or summary_fr ~* '\[/?(p|b|i|u|s|strike|h[1-6]|list|\*|olist|quote|code|spoiler|table|tr|td|th|url|noparse|img|center|left|right|color|size|font|hr|br)|<[^>]+>|\{STEAM_CLAN_IMAGE\}'
  or summary_en ~* '\[/?(p|b|i|u|s|strike|h[1-6]|list|\*|olist|quote|code|spoiler|table|tr|td|th|url|noparse|img|center|left|right|color|size|font|hr|br)|<[^>]+>|\{STEAM_CLAN_IMAGE\}';
