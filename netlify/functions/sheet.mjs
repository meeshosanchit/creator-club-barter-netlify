// Netlify Function: the only thing the browser talks to (served at /api/sheet).
// It keeps the Apps Script URL and key out of the page and adds the key to every call.
//
// Environment variables (Netlify → Site configuration → Environment variables):
//   APPS_SCRIPT_URL  the web app URL ending in /exec
//   APPS_SCRIPT_KEY  the key printed by setup() in the Apps Script execution log

const ACTIONS = new Set(['bootstrap', 'login', 'me', 'submitOrder', 'submitContent']);

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
  });

export default async (req) => {
  const url = process.env.APPS_SCRIPT_URL;
  const key = process.env.APPS_SCRIPT_KEY;
  if (!url || !key) {
    return json({ ok: false, code: 'NOT_CONFIGURED', error: 'The Google Sheet is not connected yet.' });
  }

  let body;
  if (req.method === 'GET') {
    body = { action: 'bootstrap' };
  } else if (req.method === 'POST') {
    try {
      body = await req.json();
    } catch {
      return json({ ok: false, code: 'BAD_JSON', error: 'Invalid request.' }, 400);
    }
  } else {
    return json({ ok: false, error: 'Method not allowed' }, 405, { Allow: 'GET, POST' });
  }

  if (!body || !ACTIONS.has(body.action)) {
    return json({ ok: false, code: 'BAD_ACTION', error: 'Unknown action.' }, 400);
  }

  try {
    // Apps Script answers POST with a 302 to googleusercontent.com; fetch follows it.
    const upstream = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ ...body, key }),
      redirect: 'follow',
    });
    const text = await upstream.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      console.error('Apps Script returned non-JSON', upstream.status, text.slice(0, 300));
      return json({
        ok: false,
        code: 'BAD_UPSTREAM',
        error: 'The backend sent an unexpected reply. Check the Apps Script deployment is set to "Anyone".',
      }, 502);
    }
    // Guidelines and settings are the same for everyone: let Netlify's CDN cache them for a minute.
    const cache = req.method === 'GET' && data.ok
      ? { 'Cache-Control': 'public, max-age=0, must-revalidate', 'Netlify-CDN-Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' }
      : {};
    return json(data, 200, cache);
  } catch (err) {
    console.error('Apps Script unreachable', err);
    return json({ ok: false, code: 'UPSTREAM_DOWN', error: 'Couldn’t reach the backend. Try again in a minute.' }, 502);
  }
};

export const config = { path: '/api/sheet' };
