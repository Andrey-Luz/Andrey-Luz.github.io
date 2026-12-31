#!/usr/bin/env python3
"""Valida o recipes.json do Caderno de Receitas.

Uso:
    python3 tools/validar_receitas.py [caminho-do-recipes.json]

Confere estrutura, campos obrigatórios, categorias/dificuldades/custos
válidos, ids únicos e as regras da casa (sem azeitona; tomate só cozido
em molho, nunca cru em pedaços grandes). Sai com código 1 se achar erro.
É o mesmo teste que roda no GitHub Actions a cada publicação.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

CATEGORIAS = {
    "lanches-salgados",
    "pratos-principais",
    "massas",
    "sopas-caldos",
    "doces-sobremesas",
    "bebidas",
    "molhos-acompanhamentos",
}
DIFICULDADES = {"facil", "media", "complexa"}
CUSTOS = {"barata", "media", "cara"}
PORCOES = {"volume", "pessoas", "unidades"}
CAMPOS = [
    "id", "title", "category", "difficulty", "cost", "totalMinutes",
    "servings", "baseAmount", "portionKind", "description",
    "ingredients", "steps", "tip", "variations", "image",
]


def validar(dados: dict) -> list[str]:
    erros: list[str] = []
    receitas = dados.get("recipes")
    if not isinstance(receitas, list) or not receitas:
        return ["recipes.json precisa de uma lista 'recipes' com ao menos uma receita."]

    ids_vistos: set[int] = set()
    for receita in receitas:
        nome = receita.get("title") or f"id {receita.get('id')}"
        for campo in CAMPOS:
            if campo not in receita:
                erros.append(f"{nome}: falta o campo '{campo}'.")
        if receita.get("id") in ids_vistos:
            erros.append(f"{nome}: id duplicado ({receita.get('id')}).")
        ids_vistos.add(receita.get("id"))
        if receita.get("category") not in CATEGORIAS:
            erros.append(f"{nome}: categoria inválida '{receita.get('category')}'.")
        if receita.get("difficulty") not in DIFICULDADES:
            erros.append(f"{nome}: dificuldade inválida '{receita.get('difficulty')}'.")
        if receita.get("cost") not in CUSTOS:
            erros.append(f"{nome}: custo inválido '{receita.get('cost')}'.")
        if receita.get("portionKind") not in PORCOES:
            erros.append(f"{nome}: portionKind inválido '{receita.get('portionKind')}'.")
        if not isinstance(receita.get("ingredients"), list) or not receita["ingredients"]:
            erros.append(f"{nome}: precisa de ao menos um ingrediente.")
        if not isinstance(receita.get("steps"), list) or not receita["steps"]:
            erros.append(f"{nome}: precisa de ao menos um passo de preparo.")
        for variacao in receita.get("variations") or []:
            if not variacao.get("name") or not variacao.get("changes"):
                erros.append(f"{nome}: variação sem 'name' ou 'changes'.")

        texto = json.dumps(receita, ensure_ascii=False).lower()
        if "azeitona" in texto:
            erros.append(f"{nome}: azeitona não entra no caderno (regra da casa).")
        ingredientes = " ".join(receita.get("ingredients") or []).lower()
        if "tomate cru" in ingredientes or "rodelas" in ingredientes:
            erros.append(f"{nome}: tomate só cozido em molho, nunca cru em pedaços.")
    return erros


def main() -> int:
    caminho = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).parent.parent / "recipes.json"
    dados = json.loads(caminho.read_text(encoding="utf-8"))
    erros = validar(dados)
    if erros:
        print(f"✗ {len(erros)} problema(s) em {caminho.name}:")
        for erro in erros:
            print(f"  - {erro}")
        return 1
    print(f"✓ {caminho.name} válido: {len(dados['recipes'])} receitas, nenhuma regra quebrada.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
