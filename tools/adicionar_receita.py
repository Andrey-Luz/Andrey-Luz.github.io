#!/usr/bin/env python3
"""Adiciona uma receita ao recipes.json a partir de um arquivo JSON.

Uso:
    python3 tools/adicionar_receita.py receita.json [--imagem foto.jpg]

O arquivo da receita segue os mesmos campos descritos no README, sem o
'id' (ele é gerado aqui) e sem a 'image' quando --imagem é usado: a foto
é reduzida e embutida em base64, do mesmo jeito que as receitas atuais.
Antes de gravar, a receita nova passa pela validação completa; se algo
estiver errado, nada é alterado.
"""

from __future__ import annotations

import argparse
import base64
import io
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from validar_receitas import validar  # noqa: E402

RAIZ = Path(__file__).parent.parent
LARGURA_MAXIMA = 900  # px; o app mostra a imagem em no máximo ~540px de largura


def imagem_para_data_uri(caminho: Path) -> str:
    """Reduz a foto e devolve como data URI JPEG, pronta para o recipes.json."""
    try:
        from PIL import Image
    except ImportError:
        raise SystemExit("Instale o Pillow para embutir imagem: pip install Pillow")
    imagem = Image.open(caminho).convert("RGB")
    if imagem.width > LARGURA_MAXIMA:
        altura = round(imagem.height * LARGURA_MAXIMA / imagem.width)
        imagem = imagem.resize((LARGURA_MAXIMA, altura), Image.LANCZOS)
    buffer = io.BytesIO()
    imagem.save(buffer, format="JPEG", quality=82)
    return "data:image/jpeg;base64," + base64.b64encode(buffer.getvalue()).decode()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("receita", type=Path, help="arquivo JSON com a receita nova")
    parser.add_argument("--imagem", type=Path, help="foto da receita (jpg/png)")
    args = parser.parse_args()

    arquivo = RAIZ / "recipes.json"
    dados = json.loads(arquivo.read_text(encoding="utf-8"))
    nova = json.loads(args.receita.read_text(encoding="utf-8"))

    nova["id"] = max((r["id"] for r in dados["recipes"]), default=0) + 1
    nova.setdefault("tip", "")
    nova.setdefault("variations", [])
    nova["image"] = imagem_para_data_uri(args.imagem) if args.imagem else nova.get("image", "")

    dados["recipes"].append(nova)
    erros = validar(dados)
    if erros:
        print("✗ Receita recusada, nada foi alterado:")
        for erro in erros:
            print(f"  - {erro}")
        return 1

    arquivo.write_text(json.dumps(dados, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"✓ '{nova['title']}' adicionada com id {nova['id']}.")
    print("Agora é só publicar: git add recipes.json && git commit && git push")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
