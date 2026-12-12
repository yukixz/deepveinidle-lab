const encoder = new TextEncoder();

async function matchesToken(token, secret) {
  const [actual, expected] = await Promise.all(
    [token, secret].map(
      async (value) => new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))),
    ),
  );
  let difference = 0;
  for (let i = 0; i < actual.length; i++) difference |= actual[i] ^ expected[i];
  return difference === 0;
}

export async function adminError(request, env) {
  const headers = { 'Cache-Control': 'no-store' };
  const token = request.headers.get('Authorization')?.match(/^Bearer ([^\s]{1,256})$/i)?.[1];
  if (!token) return new Response(null, { status: 401, headers });
  if (!env.USAGE_READ_TOKEN || !env.USAGE_DB) return new Response(null, { status: 503, headers });
  if (!(await matchesToken(token, env.USAGE_READ_TOKEN))) return new Response(null, { status: 401, headers });
  return null;
}
