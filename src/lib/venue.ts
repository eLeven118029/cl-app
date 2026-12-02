import { supabase } from './supabase';
import type { Venue } from './types';

export const mapsLink = (v: Pick<Venue, 'maps_url' | 'address' | 'name'>) =>
  v.maps_url || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(v.address || v.name)}`;

export const shuttleImg = (path: string | null) =>
  path ? supabase.storage.from('shuttles').getPublicUrl(path).data.publicUrl : null;

export const loadVenues = async (teamId: string) => {
  const { data, error } = await supabase.from('venues').select('*, venue_prices(*)').eq('team_id', teamId).order('name');
  if (error) throw error;
  return (data as Venue[]).map((v) => ({ ...v, venue_prices: [...v.venue_prices].sort((a, b) => a.start_min - b.start_min) }));
};
