import { getSupabaseAdmin } from './_supabaseAdmin.js';

function extractBearerToken(req: any): string | null {
  const header = req.headers?.authorization || req.headers?.Authorization;
  if (typeof header !== 'string') return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'DELETE') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const token = extractBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Missing or invalid authorization token.' });
  }

  const supabaseAdmin = getSupabaseAdmin();
  if (!supabaseAdmin) {
    return res.status(503).json({ error: 'Account deletion service is not configured on this server.' });
  }

  try {
    const { data: userData, error: userError } = await supabaseAdmin.auth.getUser(token);
    if (userError || !userData?.user?.id) {
      return res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    }

    const userId = userData.user.id;
    const { error: deleteError } = await supabaseAdmin.auth.admin.deleteUser(userId);
    if (deleteError) {
      console.error('[api/account] Failed to delete user:', deleteError);
      return res.status(500).json({ error: 'Unable to delete account. Please try again.' });
    }

    return res.status(200).json({ ok: true, deletedUserId: userId });
  } catch (err: any) {
    console.error('[api/account] Unexpected error:', err);
    return res.status(500).json({ error: 'Internal Server Error' });
  }
}
