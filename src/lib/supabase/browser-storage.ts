"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let storageClient: SupabaseClient | null = null;

/**
 * A browser-only client for uploading to Supabase Storage with a server-issued
 * signed upload token. It deliberately does not persist or refresh an auth
 * session; the object-scoped upload token is the only upload authority used here.
 */
export function createBrowserStorageClient(): SupabaseClient {
  if (storageClient) return storageClient;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !publishableKey) {
    throw new Error("Secure uploads are not configured. Please contact the academy.");
  }

  storageClient = createClient(url, publishableKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });

  return storageClient;
}
