# Caderno de Receitas (app instalável)

Livro de receitas instalável (PWA) do Andrey, hospedado no GitHub Pages:
https://andrey-luz.github.io/

## Instalar
- **Android (Chrome):** abrir o link, tocar em “Instalar app” (ou ⋮ → Instalar app).
- **iPhone (Safari):** Compartilhar → Adicionar à Tela de Início.

## Como receita nova chega no app
As receitas moram em `recipes.json`. O app busca esse arquivo toda vez que abre
(com internet) e avisa quando aparece receita nova; sem internet, usa a cópia
guardada pelo service worker.

Para adicionar uma receita: acrescentar um objeto em `recipes` no
`recipes.json` (mesmos campos das existentes; `image` pode ser data URI
JPEG base64 ou ficar vazio) e commitar na branch `main`. Em alguns minutos o
GitHub Pages publica e todos os aparelhos instalados veem a receita nova na
próxima abertura com internet — sem reinstalar nada.

Campos: `id`, `title`, `category` (lanches-salgados, pratos-principais,
massas, sopas-caldos, doces-sobremesas, bebidas, molhos-acompanhamentos),
`difficulty` (facil, media, complexa), `cost` (barata, media, cara),
`totalMinutes`, `servings`, `baseAmount`, `portionKind` (volume, pessoas ou
unidades), `description`, `ingredients`, `steps`, `tip`, `variations`
(lista de `{name, changes}`) ou `classicNote`, `image`.
