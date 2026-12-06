export type TournamentFormat = 'league' | 'knockout' | 'groups_knockout';
export type TournamentStatus = 'draft' | 'ongoing' | 'finished';
export type MatchStatus = 'scheduled' | 'pending_confirmation' | 'disputed' | 'finished';
export type NextSlot = 'p1' | 'p2';
export type FormResult = 'V' | 'N' | 'D';

export interface Profile {
  id: string;
  pseudo: string;
  avatar_url: string | null;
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
}

export interface Player {
  id: string;
  tournament_id: string;
  user_id: string | null;
  pseudo: string;
  team_name: string;
  photo_url: string | null;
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
