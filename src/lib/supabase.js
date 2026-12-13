import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

// When the keys are missing, Wiscape runs in "local mode": everything is
// saved in this browser only. Handy for trying it out before Supabase is set up.
export const supabase = url && key
  ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true } })
  : null;

export const isCloud = !!supabase;
