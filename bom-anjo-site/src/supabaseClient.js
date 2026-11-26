import { createClient } from "@supabase/supabase-js";

const supabaseUrl = "https://vtgylmmufzgajfinlodn.supabase.co";
const supabaseAnonKey = "sb_publishable_AqUXZv3bkCioaL4K75KhaQ_7BP8OhXv";

export const supabase = createClient(supabaseUrl, supabaseAnonKey);