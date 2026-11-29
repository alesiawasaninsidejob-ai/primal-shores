# Drives the installed Android app's WebView over the debug DevTools socket (adb forward tcp:9333 localabstract:webview_devtools_remote_<pid>)
import sys, json, time
from playwright.sync_api import sync_playwright
js = sys.argv[1] if len(sys.argv) > 1 else "1"
with sync_playwright() as p:
    b = p.chromium.connect_over_cdp('http://localhost:9333'); pg = b.contexts[0].pages[0]
    print(json.dumps(pg.evaluate(js), default=str))
