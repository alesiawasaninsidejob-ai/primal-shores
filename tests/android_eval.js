// Evaluates JS in the Android app's WebView via the debug DevTools socket (after: adb forward tcp:9333 localabstract:webview_devtools_remote_<pid>)
const WebSocket = require('ws'); const http = require('http');
http.get('http://localhost:9333/json', res => { let b = ''; res.on('data', d => b += d); res.on('end', () => { const pg = JSON.parse(b).find(p => p.type === 'page'); const ws = new WebSocket(pg.webSocketDebuggerUrl);
  ws.on('open', () => ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: process.argv[2], returnByValue: true, awaitPromise: true } })));
  ws.on('message', m => { const r = JSON.parse(m); if (r.id === 1) { console.log(JSON.stringify(r.result.result.value !== undefined ? r.result.result.value : r.result)); ws.close(); process.exit(0); } }); }); });
