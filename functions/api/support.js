export async function onRequest({ request, env }) {
  const headers = { 'Cache-Control': 'no-store' };
  if (request.method !== 'GET')
    return new Response(null, { status: 405, headers: { ...headers, Allow: 'GET' } });
  try {
    const { results } = await env.USAGE_DB.prepare(
      `
 SELECT nickname, SUM(amount_cents) AS cents
 FROM donations WHERE supporter_id IS NOT NULL
 GROUP BY supporter_id, nickname
 ORDER BY cents DESC, MAX(donated_at), supporter_id
 `,
    ).all();
    return Response.json({ rows: results }, { headers: { 'Cache-Control': 'public, max-age=300' } });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
