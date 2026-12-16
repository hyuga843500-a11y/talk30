"""index.html・マニフェスト・サービスワーカー雛形・アイコンを作る（初回のみ）。"""
import json, os
from PIL import Image, ImageDraw
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
w = lambda p, s: open(os.path.join(root, p), 'w', encoding='utf8', newline='\n').write(s)

w('app/index.html', '''<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; media-src 'self' blob:; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'">
<meta name="robots" content="noindex">
<meta name="theme-color" content="#f3f5f4" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#101514" media="(prefers-color-scheme: dark)">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="会話30">
<title>会話30 英語・中国語</title>
<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon" href="icons/icon-180.png">
<link rel="icon" href="icons/icon-192.png">
<link rel="stylesheet" href="style.css">
</head>
<body>
<div id="view"><p class="note">読み込んでいます</p></div>
<nav id="nav" aria-label="メニュー" hidden></nav>
<script type="module" src="js/app.js"></script>
</body>
</html>
''')
w('app/manifest.webmanifest', json.dumps({
    'name': '会話30 英語・中国語', 'short_name': '会話30', 'lang': 'ja', 'start_url': './', 'scope': './', 'id': './',
    'display': 'standalone', 'orientation': 'portrait', 'background_color': '#f3f5f4', 'theme_color': '#0b6b5c',
    'icons': [{'src': f'icons/icon-{s}.png', 'sizes': f'{s}x{s}', 'type': 'image/png', 'purpose': 'any maskable'} for s in (192, 512)]}, ensure_ascii=False, indent=1))
w('tools/sw.template.js', '''// 自動生成（tools/build.mjs）。編集は tools/sw.template.js で行う。
const CACHE = 'talk30-__VERSION__', FILES = __FILES__;
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('talk30-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
// 全ファイルを端末に置き、通信なしで起動する。更新は次回起動時に一括で切り替わる。
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
''')
os.makedirs(os.path.join(root, 'app/icons'), exist_ok=True)
S = 1024
im = Image.new('RGB', (S, S), '#0b6b5c'); d = ImageDraw.Draw(im)
# 四声の動きを線で描いたマーク
L = 52; c = '#ffffff'
def line(pts):
    d.line(pts, fill=c, width=L, joint='curve')
    for x, y in (pts[0], pts[-1]): d.ellipse((x - L/2, y - L/2, x + L/2, y + L/2), fill=c)
line([(230, 300), (450, 300)]); line([(590, 440), (800, 270)])
import math
line([(230 + 220*t/20, 600 + 130*math.sin(math.pi*min(1, t/20*.8+.05))) for t in range(21)])
line([(590, 590), (800, 760)])
for s in (180, 192, 512): im.resize((s, s), Image.LANCZOS).save(os.path.join(root, f'app/icons/icon-{s}.png'))
print('ok')
