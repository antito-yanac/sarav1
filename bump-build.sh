#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")"
python3 - "${1:-$(date +%Y%m%d-%H%M%S)}" <<'PY'
import re,sys,json
from pathlib import Path
build=sys.argv[1]
if not re.fullmatch(r"[A-Za-z0-9._-]+",build): raise SystemExit("Build inválido")
for p in [*Path('.').glob('*.html'),*Path('admin').glob('*.html'),*Path('adminkeraunos').glob('*.html'),*Path('js').rglob('*.js'),*Path('js').rglob('*.mjs')]:
    s=p.read_text()
    s=re.sub(r'((?:from\s+|import\s*\(\s*|import\s+)["\'])(\./[^"\'?]+\.(?:m?js))(?:\?v=[^"\']+)?(["\'])',lambda m:m[1]+m[2]+'?v='+build+m[3],s)
    if p.suffix=='.html':
        s=re.sub(r'((?:src|href)=["\'])((?:\./|\.\./)?(?:js/[^"\'?]+\.js|css/[^"\'?]+\.css|style\.css|notifications\.css))(?:\?v=[^"\']+)?(["\'])',lambda m:m[1]+m[2]+'?v='+build+m[3],s)
    if p.name=='version-check.js':s=re.sub(r'BUILD_INSTALLED = "[^"]+"','BUILD_INSTALLED = "'+build+'"',s)
    p.write_text(s)
p=Path('firebase-messaging-sw.js');p.write_text(re.sub(r'BUILD_SW = "[^"]+"','BUILD_SW = "'+build+'"',p.read_text()))
Path('version.json').write_text(json.dumps({'build':build,'nota':'Versión de software; las alertas usan Firestore en tiempo real.'},indent=2,ensure_ascii=False)+'\n')
PY
