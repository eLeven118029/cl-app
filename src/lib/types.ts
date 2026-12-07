// Row shapes mirroring supabase/migrations/0001_init.sql.

export type Role = 'admin' | 'host' | 'member';
export type Status = 'open' | 'locked' | 'closed' | 'cancelled';

export type Profile = {
  id: string; display_name: string; avatar_url: string | null;
  bank_bin: string | null; bank_acc: string | null; bank_holder: string | null;
};
export type Team = { id: string; name: string; avatar_path?: string | null };
export type Member = { team_id: string; user_id: string; role: Role; nickname: string | null; profiles: Profile };
export type Venue = { id: string; team_id: string; name: string; address: string | null; maps_url: string | null; venue_prices: PriceRow[] };
export type PriceRow = { id?: string; venue_id?: string; start_min: number; end_min: number; price_per_hour: number };
export type Shuttle = { id: string; team_id: string; name: string; tube_price: number; image_path: string | null; active: boolean };
export type Court = { id?: string; session_id?: string; label: string; start_min: number; end_min: number; est_price: number; actual_price: number | null };
export type Session = {
  id: string; team_id: string; title: string; play_date: string; venue_id: string | null; host_id: string;
  status: Status; public_token: string; created_at: string; closed_at: string | null;
  start_min: number | null; end_min: number | null; lock_at: string | null; from_option: string | null;
  court_payers?: string[] | null; shuttle_payers?: string[] | null; // migration 0012: who covers it, null = everyone
  pay_user_id?: string | null; pay_bank_bin?: string | null; pay_bank_acc?: string | null; pay_bank_holder?: string | null; // migration 0021: receiving bank account
};
export type Registration = {
  id: string; session_id: string; user_id: string | null; guest_name: string | null; guest_device: string | null;
  device_label: string | null; name_override: string | null; is_walkin: boolean; created_at: string;
};
export type Charge = { registration_id: string; session_id: string; shuttle_amt: number; court_amt: number; total: number };
export type PaymentRow = {
  id: string; session_id: string; registration_id: string; amount: number;
  kind: 'prepay' | 'pay' | 'refund'; method: 'transfer' | 'cash' | 'self'; status: 'claimed' | 'confirmed' | 'rejected'; created_at: string;
};
export type Poll = { id: string; team_id: string; title: string; public_token: string; created_at: string; closed_at: string | null };
export type PollOption = { id: string; poll_id: string; day: string; part: string | null; sort: number };
