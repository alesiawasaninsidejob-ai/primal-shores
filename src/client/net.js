// WebSocket client for online rooms.
(function () {
  'use strict';
  const N = { ws: null, handlers: {}, connected: false, id: null, url: '', DEFAULT: 'https://primal-shores.onrender.com' };
  N.on = (t, fn) => { N.handlers[t] = fn; };
  N.resolve = (custom) => { let u = (custom || '').trim();
    // served by the game server itself (Render or a local test server with a port) -> same origin; otherwise (file://, app WebView) -> the public server
    if (!u && /^https?:/.test(location.protocol) && (location.port || !/^(localhost|127\.0\.0\.1)$/.test(location.hostname))) u = location.origin;
    if (!u) u = N.DEFAULT;
    if (!u) return '';
    if (!/^[a-z]+:\/\//i.test(u)) u = 'https://' + u;
    u = u.replace(/^http/i, 'ws').replace(/\/+$/, ''); return u + '/ws'; };
  N.connect = (url) => new Promise((res, rej) => { N.close(); if (!url) return rej(new Error('No server address')); let ws; try { ws = new WebSocket(url); } catch (e) { return rej(e); } N.ws = ws; N.url = url; let done = false;
    const to = setTimeout(() => { if (!done) { done = true; try { ws.close(); } catch (e) {} rej(new Error('Connection timed out')); } }, 8000);
    ws.onopen = () => { N.connected = true; };
    ws.onmessage = (ev) => { let m; try { m = JSON.parse(ev.data); } catch (e) { return; } if (m.t === 'welcome') { N.id = m.id; if (!done) { done = true; clearTimeout(to); res(m); } } const h = N.handlers[m.t]; if (h) h(m); };
    ws.onclose = () => { const was = N.connected; N.connected = false; if (!done) { done = true; clearTimeout(to); rej(new Error('Could not reach server')); } if (was && N.ws === ws && N.handlers.close) N.handlers.close(); };
    ws.onerror = () => {}; });
  N.send = (m) => { if (N.ws && N.ws.readyState === 1) N.ws.send(JSON.stringify(m)); };
  N.close = () => { if (N.ws) { const w = N.ws; N.ws = null; N.connected = false; try { w.close(); } catch (e) {} } };
  window.PS_NET = N;
})();
