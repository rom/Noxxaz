// The server API: configuration, high score tables and round tokens.

async function req(method, path, body) {
  const r = await fetch(path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
    cache: 'no-store',
  });
  let data = null;
  try { data = await r.json(); } catch { /* empty */ }
  if (!r.ok && r.status !== 201) {
    const e = new Error((data && data.error) || r.statusText);
    e.status = r.status;
    throw e;
  }
  return data;
}

export const api = {
  config: () => req('GET', '/api/config'),
  scores: (difficulty) => req('GET', '/api/scores?difficulty=' + encodeURIComponent(difficulty)),
  round: (difficulty, level) => req('POST', '/api/round', { difficulty, level }),
  submit: (s) => req('POST', '/api/scores', s),
};
