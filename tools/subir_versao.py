#!/usr/bin/env python3
"""Sobe a versão do app em todos os lugares certos, de uma vez.

Uso:
    python3 tools/subir_versao.py

Toda mudança no app precisa aumentar o número da versão, senão algum
celular pode ficar preso numa cópia antiga. Este script lê a versão atual
e atualiza os três lugares: styles.css?v=N e app.js?v=N no index.html, e
caderno-vN no sw.js. Rode antes de publicar uma mudança no app.
"""

from __future__ import annotations

import re
from pathlib import Path

RAIZ = Path(__file__).parent.parent


def main() -> int:
    index = RAIZ / "index.html"
    sw = RAIZ / "sw.js"
    html = index.read_text(encoding="utf-8")
    achado = re.search(r"app\.js\?v=(\d+)", html)
    if not achado:
        raise SystemExit("Não achei app.js?v=N no index.html.")
    atual, nova = int(achado.group(1)), int(achado.group(1)) + 1

    html = html.replace(f"app.js?v={atual}", f"app.js?v={nova}")
    html = html.replace(f"styles.css?v={atual}", f"styles.css?v={nova}")
    index.write_text(html, encoding="utf-8")

    codigo = sw.read_text(encoding="utf-8")
    codigo = codigo.replace(f"caderno-v{atual}", f"caderno-v{nova}")
    sw.write_text(codigo, encoding="utf-8")

    print(f"✓ Versão do app: v{atual} → v{nova} (index.html e sw.js atualizados).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
