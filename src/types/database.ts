import type { GameId } from '../lib/games';

export type { GameId };
export type TournamentFormat = 'league' | 'knockout' | 'groups_knockout';
export type TournamentStatus = 'draft' | 'ongoing' | 'finished';
export type RegistrationMode = 'automatic' | 'on_request';
export type RegistrationStatus = 'pending' | 'approved' | 'rejected';
export type MatchStatus =
  | 'scheduled'
  | 'pending_confirmation'
  | 'disputed'
  | 'finished'
  | 'cancelled';
export type ExtensionOrCancelStatus = 'none' | 'pending' | 'accepted' | 'rejected';
export type AppealStatus = 'none' | 'pending' | 'resolved';
export type NextSlot = 'p1' | 'p2';
export type FormResult = 'V' | 'N' | 'D';

export type NewsCategory = 'update' | 'new_players' | 'event' | 'maintenance';
export type SeasonStatus = 'registration' | 'ongoing' | 'finished';
export type CompetitionCategory = 'university' | 'inter_state' | 'friendly';
export type SeasonCategory = 'university' | 'inter_state' | 'open';

export interface Profile {
  id: string;
  pseudo: string;
  pseudo_efootball?: string | null;
  pseudo_dls?: string | null;
  pseudo_fc_mobile?: string | null;
  avatar_url: string | null;
  city?: string | null;
  university?: string | null;
  country?: string | null;
  is_banned?: boolean;
  banned_reason?: string | null;
  banned_at?: string | null;
  created_at?: string;
}

export interface Tournament {
  id: string;
  name: string;
  format: TournamentFormat;
  status: TournamentStatus;
  max_players: number;
  created_by: string;
  created_at: string;
  start_date?: string | null;
  rules_text?: string | null;
  reward_text?: string | null;
  registration_mode?: RegistrationMode;
  game?: GameId;
  is_official?: boolean;
  competition_category?: CompetitionCategory;
}

export interface TournamentRoundDeadline {
  id: string;
  tournament_id: string;
  round: number;
  group_label: string;
  deadline_at: string;
  updated_at?: string;
}

export interface Player {
  id: string;
  tournament_id: string;
  user_id: string | null;
  pseudo: string;
  team_name: string;
  photo_url: string | null;
  registration_status?: RegistrationStatus;
  referred_by?: string | null;
  created_at?: string;
}

export interface Match {
  id: string;
  tournament_id: string;
  round: number;
  group_label: string | null;
  match_order: number;
  player1_id: string | null;
  player2_id: string | null;
  score1: number | null;
  score2: number | null;
  penalties1: number | null;
  penalties2: number | null;
  status: MatchStatus;
  next_match_id: string | null;
  next_slot: NextSlot | null;
  proof_image_url: string | null;
  submitted_by: string | null;
  confirmed_by: string | null;
  // Étape B : dates limites & demandes
  deadline_at?: string | null;
  ready_claimed_by?: string | null;
  ready_claimed_at?: string | null;
  extension_requested_by?: string | null;
  extension_status?: ExtensionOrCancelStatus;
  cancel_requested_by?: string | null;
  cancel_status?: ExtensionOrCancelStatus;
  is_forfeit?: boolean;
  forfeit_winner_player_id?: string | null;
  // Étape C : double déclaration avec preuve & recours
  p1_score1?: number | null;
  p1_score2?: number | null;
  p1_pen1?: number | null;
  p1_pen2?: number | null;
  p1_proof_url?: string | null;
  p1_submitted_at?: string | null;
  p2_score1?: number | null;
  p2_score2?: number | null;
  p2_pen1?: number | null;
  p2_pen2?: number | null;
  p2_proof_url?: string | null;
  p2_submitted_at?: string | null;
  admin_decided_at?: string | null;
  appeal_used?: boolean;
  appeal_requested_by?: string | null;
  appeal_reason?: string | null;
  appeal_proof_url?: string | null;
  appeal_requested_at?: string | null;
  appeal_status?: AppealStatus;
  proofs_cleaned_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface StandingRow {
  tournament_id: string;
  group_label: string | null;
  player_id: string;
  user_id: string | null;
  pseudo: string;
  team_name: string;
  photo_url: string | null;
  mj: number;
  g: number;
  n: number;
  p: number;
  bp: number;
  bc: number;
  db: number;
  pts: number;
}

export interface EfootballNewsItem {
  id: string;
  gid: string;
  game?: GameId;
  title_fr: string;
  title_en: string;
  summary_fr: string;
  summary_en: string;
  category: NewsCategory;
  source_url: string | null;
  image_url?: string | null;
  published_at: string;
  is_hidden: boolean;
  is_manual: boolean;
  created_at?: string;
}

export interface Season {
  id: string;
  slug: string;
  season_number: number;
  title: string;
  game?: GameId;
  competition_category?: SeasonCategory;
  status: SeasonStatus;
  min_players: number;
  max_players: number;
  rules_text?: string | null;
  reward_text?: string | null;
  champion_player_id?: string | null;
  runner_up_player_id?: string | null;
  third_player_id?: string | null;
  created_by?: string | null;
  started_at?: string | null;
  finished_at?: string | null;
  created_at?: string;
}

export interface SeasonPlayer {
  id: string;
  season_id: string;
  user_id: string | null;
  pseudo: string;
  team_name: string;
  city: string;
  university: string;
  country?: string | null;
  registration_status: RegistrationStatus;
  created_at?: string;
}

export interface SeasonMatch {
  id: string;
  season_id: string;
  round: number;
  match_order: number;
  player1_id: string;
  player2_id: string;
  score1: number | null;
  score2: number | null;
  status: MatchStatus;
  p1_score1?: number | null;
  p1_score2?: number | null;
  p1_proof_url?: string | null;
  p1_submitted_at?: string | null;
  p2_score1?: number | null;
  p2_score2?: number | null;
  p2_proof_url?: string | null;
  p2_submitted_at?: string | null;
  dispute_reason?: string | null;
  disputed_by?: string | null;
  submitted_by?: string | null;
  confirmed_by?: string | null;
  admin_resolution_note?: string | null;
  admin_decided_at?: string | null;
  deadline_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

export type FriendlyLeagueMatchStatus =
  | 'pending_acceptance'
  | 'declined'
  | 'cancelled'
  | 'accepted'
  | 'pending_confirmation'
  | 'disputed'
  | 'finished';

export interface FriendlyLeaguePlayer {
  user_id: string;
  game?: GameId;
  city: string;
  university: string;
  elo_rating: number;
  matches_played: number;
  wins: number;
  draws: number;
  losses: number;
  created_at?: string;
  updated_at?: string;
}

export interface FriendlyLeagueMatch {
  id: string;
  game?: GameId;
  challenger_id: string;
  challenged_id: string;
  status: FriendlyLeagueMatchStatus;
  score1: number | null;
  score2: number | null;
  p1_score1?: number | null;
  p1_score2?: number | null;
  p1_proof_url?: string | null;
  p1_submitted_at?: string | null;
  p2_score1?: number | null;
  p2_score2?: number | null;
  p2_proof_url?: string | null;
  p2_submitted_at?: string | null;
  submitted_by?: string | null;
  confirmed_by?: string | null;
  disputed_by?: string | null;
  dispute_reason?: string | null;
  admin_resolution_note?: string | null;
  admin_decided_at?: string | null;
  p1_elo_before?: number | null;
  p1_elo_after?: number | null;
  p1_elo_delta?: number | null;
  p2_elo_before?: number | null;
  p2_elo_after?: number | null;
  p2_elo_delta?: number | null;
  elo_applied: boolean;
  match_day?: string;
  accepted_at?: string | null;
  finished_at?: string | null;
  created_at: string;
  updated_at?: string;
}

export type ChatScope = 'tournament' | 'match' | 'season_match' | 'friendly_match';

export type ChatTarget =
  | { scope: 'tournament'; tournamentId: string }
  | { scope: 'match'; matchId: string }
  | { scope: 'season_match'; seasonMatchId: string }
  | { scope: 'friendly_match'; friendlyMatchId: string };

export interface PlatformMessage {
  id: string;
  scope: ChatScope;
  tournament_id: string | null;
  match_id: string | null;
  season_match_id: string | null;
  friendly_match_id: string | null;
  sender_id: string;
  content: string;
  created_at: string;
}


