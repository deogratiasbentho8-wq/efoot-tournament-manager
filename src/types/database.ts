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

export interface Profile {
  id: string;
  pseudo: string;
  avatar_url: string | null;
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
