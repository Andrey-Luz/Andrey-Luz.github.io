# Caderno de Receitas (app instalável)

Livro de receitas do Andrey em forma de app instalável (PWA), hospedado de
graça no GitHub Pages: https://andrey-luz.github.io/

Não tem servidor, banco de dados nem etapa de compilação: são só arquivos
estáticos. O GitHub Pages serve os arquivos deste repositório como um site, e
o navegador do celular instala esse site como app, com ícone na tela inicial
e tela cheia.

## Funcionamento geral

O esquema inteiro cabe numa frase: **o GitHub guarda e serve o app, o celular
instala e lê, e receita nova entra publicando um arquivo.**

```
Receita nova / mudança no app
        │  (publica na branch main)
        ▼
GitHub Pages reconstrói o site (alguns minutos)
        │
        ▼
Celular com o app instalado abre com internet
        │
        ├─ busca a versão mais recente do app e do recipes.json
        ├─ avisa se houver receita nova
        └─ guarda uma cópia para abrir sem internet depois
```

Na prática:

1. **Publicar é lançar.** Não existe loja nem revisão: commitar na `main`
   deste repositório atualiza o site, e todo aparelho que instalou o app
   pega a versão nova ao abrir. Ninguém precisa reinstalar.
2. **As receitas são dados, não código.** Elas moram no `recipes.json`. O app
   lê esse arquivo, monta as páginas do livro na hora e avisa quando aparece
   receita que o aparelho ainda não tinha visto.
3. **O livro é montado no aparelho.** Capa, índice e páginas de cada receita
   são gerados pelo `app.js` a partir dos dados, empacotando o máximo de
   ingredientes e passos que couber na tela de cada celular.
4. **Folhear é arrastar.** A folha gira em 3D acompanhando o dedo; arrastar
   do canto superior esquerdo volta para a capa.
5. **Sem internet, continua abrindo.** O service worker guarda a última
   cópia do app e das receitas no aparelho.
6. **Cada celular guarda o seu.** Favoritas e “já fiz” ficam só naquele
   aparelho, sem conta e sem sincronizar entre pessoas.
7. **É público.** Qualquer pessoa com o link instala e lê; só quem tem
   acesso de escrita neste repositório publica mudança para todo mundo.

## Instalar

- **Android (Chrome):** abrir o link e tocar em “Instalar app”
  (ou menu ⋮ → Instalar app).
- **iPhone (Safari):** Compartilhar → Adicionar à Tela de Início.

Quem instala recebe receita nova e atualização do app sozinho, sem
reinstalar nada. Basta abrir o app com internet.

## Como usar o livro

- **Arrastar para a esquerda:** vira para a próxima página.
- **Arrastar para a direita:** volta uma página.
- **Arrastar começando no canto superior esquerdo:** volta direto para a capa.
- **Índice:** tocar numa categoria pula para a primeira receita dela.
- **Porção:** as etiquetas (300 ml, 500 ml, 1 L / 1–8 pessoas / unidades)
  recalculam as quantidades dos ingredientes.
- **Variação:** as etiquetas de variação mostram como adaptar a receita.
- **Favorita / Já fiz:** ficam guardados só naquele aparelho.

## Arquivos do projeto

| Arquivo                | O que é                                                                                                    |
| ---------------------- | ---------------------------------------------------------------------------------------------------------- |
| `index.html`           | A casca do app: capa, página atual, página de baixo e ajuda de instalação.                                 |
| `styles.css`           | Todo o visual do livro: capa, páginas, etiquetas e a animação da folha.                                    |
| `app.js`               | Toda a lógica: carregar receitas, montar as páginas, folhear arrastando, porções, variações e atualização. |
| `recipes.json`         | Os dados: a lista de receitas que o app lê ao abrir.                                                       |
| `manifest.webmanifest` | A “identidade” do app instalável: nome, ícone, tela cheia e cor do tema.                                   |
| `sw.js`                | O service worker: guarda uma cópia do app para abrir sem internet e confere atualização.                   |
| `icon.svg`             | Ícone do app.                                                                                              |
| `icon-maskable.svg`    | Ícone adaptável (recorte redondo/quadrado do Android).                                                     |
| `.nojekyll`            | Diz ao GitHub Pages para servir os arquivos do jeito que estão.                                            |

O código é formatado para leitura humana, com comentários em português
separando cada parte. O `recipes.json` também é formatado e indentado; só a linha da
imagem de cada receita é longa, porque a foto vai embutida em base64 e o
formato JSON não permite quebrar esse texto em várias linhas.

## Como o código funciona

### 1. Carregamento (`load()` no `app.js`)

Ao abrir, o app busca o `recipes.json` no endereço publicado. Se estiver sem
internet, usa a cópia guardada no aparelho pelo service worker. Ele compara
os ids das receitas com os que já tinha visto e, se houver receita nova,
mostra um aviso no topo.

### 2. Montagem das páginas (`buildPages()`)

O livro é uma lista de páginas gerada a partir das receitas, nesta ordem:

1. capa;
2. índice por categoria;
3. para cada receita: abertura (imagem, porções, variações), ingredientes e
   modo de preparo;
4. contracapa.

Ingredientes e passos são **empacotados pelo espaço real da tela**: o código
mede quanto cada item ocupa (`fitsOnPage()`) e coloca o máximo que couber em
cada página, em vez de usar uma quantidade fixa. Se a tela mudar de tamanho,
as páginas são remontadas mantendo a receita atual.

### 3. Desenho da página (`renderInto()` / `render()`)

Cada página é desenhada como HTML dentro da folha. Existem duas folhas
sobrepostas: a de baixo (`#page-under`), que mostra a página de destino, e a
de cima (`#page`), que é a folha que gira durante a virada.

### 4. Folhear arrastando

Os eventos de ponteiro (`pointerdown`, `pointermove`, `pointerup`) acompanham
o dedo. A folha gira em 3D a partir da lombada (`rotateY`), entorta de leve,
escurece no meio da virada, um brilho corre pela dobra (`#flip-shade`) e a
sombra cai na página de baixo — a ideia é parecer uma folha de papel.

- Arrastar até cerca de um terço da tela, ou dar um empurrão rápido,
  completa a virada.
- Arrastar pouco e soltar faz a folha voltar para o lugar.
- Começar o arrastar no canto superior esquerdo volta para a capa.
- As setas do teclado também folheiam, para testar no computador.

### 5. Porções e variações

Cada receita tem um rendimento base (`baseAmount`). Ao trocar a porção, o
código calcula o fator (porção escolhida ÷ rendimento base) e reescreve a
primeira quantidade de cada ingrediente, entendendo frações como `1/2` e
`1 e 1/2` e intervalos como `2 a 3`.

As variações aparecem como etiquetas na abertura da receita. Receita sem
variação, mas perfeita do jeito original, pode ter `classicNote`, que ganha
uma página com o selo “Clássico intocável”.

### 6. Atualização automática (`sw.js`)

O service worker usa a estratégia **rede primeiro**: ao abrir com internet, o
app busca os arquivos mais recentes e guarda uma cópia; sem internet, abre a
cópia guardada. O app também confere atualização ao abrir e ao voltar para
ele, e se recarrega sozinho uma vez quando uma versão nova assume. É por isso
que publicar neste repositório atualiza todos os celulares que instalaram,
sem ninguém reinstalar.

> Ao publicar uma mudança no app, aumente o número da versão em três
> lugares, para nenhum aparelho ficar preso numa cópia antiga:
> `styles.css?v=N` e `app.js?v=N` no `index.html`, e `caderno-vN` no `sw.js`.

## Como adicionar uma receita

Acrescente um objeto à lista `recipes` do `recipes.json`, seguindo os campos
das receitas existentes, e publique na branch `main`. Em alguns minutos o
GitHub Pages atualiza o site e a receita aparece sozinha nos aparelhos
instalados, na próxima abertura com internet.

Campos de cada receita:

| Campo          | Significado                                                                                                                   |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `id`           | Número único da receita.                                                                                                      |
| `title`        | Nome da receita.                                                                                                              |
| `category`     | `lanches-salgados`, `pratos-principais`, `massas`, `sopas-caldos`, `doces-sobremesas`, `bebidas` ou `molhos-acompanhamentos`. |
| `difficulty`   | `facil`, `media` ou `complexa`.                                                                                               |
| `cost`         | `barata`, `media` ou `cara`.                                                                                                  |
| `totalMinutes` | Tempo total em minutos.                                                                                                       |
| `servings`     | Rendimento em texto, ex.: “cerca de 500 ml” ou “4 pessoas”.                                                                   |
| `baseAmount`   | Rendimento base em número, usado no cálculo das porções.                                                                      |
| `portionKind`  | `volume` (ml), `pessoas` ou `unidades`.                                                                                       |
| `description`  | Descrição curta da receita.                                                                                                   |
| `ingredients`  | Lista de ingredientes, cada um com quantidade e unidade claras.                                                               |
| `steps`        | Lista com o modo de preparo, um passo por item.                                                                               |
| `tip`          | Dica prática (pode ficar vazio).                                                                                              |
| `variations`   | Lista de `{ "name": ..., "changes": ... }` (pode ficar vazia).                                                                |
| `classicNote`  | Texto do selo “Clássico intocável”, quando não há variações.                                                                  |
| `image`        | Imagem em data URI JPEG base64, ou vazio.                                                                                     |

Regras da casa: nada de azeitona, e tomate só cozido/desmanchado em molho —
nunca cru em pedaços grandes.

## Como modificar o app

1. Edite `index.html`, `styles.css` ou `app.js`.
2. Aumente o número da versão (`?v=N` no `index.html` e `caderno-vN` no
   `sw.js`), como explicado acima.
3. Publique na branch `main`.

O GitHub Pages reconstrói o site em alguns minutos (dá para acompanhar na
aba **Actions**, em “pages build and deployment”) e os aparelhos instalados
pegam a versão nova ao abrir.

Para testar no computador antes de publicar, sirva a pasta com qualquer
servidor estático, por exemplo:

```bash
python3 -m http.server 8000
```

e abra http://localhost:8000/ no navegador. Abrir o `index.html` direto do
disco também mostra o livro, mas a instalação e o service worker só
funcionam servidos por HTTP/HTTPS.

## Ferramentas em Python

O app no celular é JavaScript, porque é a linguagem que o navegador executa.
Todo o resto do projeto — conferir, adicionar receita e preparar publicação —
é Python, na pasta `tools/`:

| Ferramenta                   | Para que serve                                                                                  |
| ---------------------------- | ----------------------------------------------------------------------------------------------- |
| `tools/validar_receitas.py`  | Confere o `recipes.json`: campos, categorias, ids únicos e as regras da casa.                   |
| `tools/adicionar_receita.py` | Adiciona receita de um arquivo JSON, gera o id, reduz e embute a foto e valida antes de gravar. |
| `tools/subir_versao.py`      | Sobe o número da versão do app nos três lugares certos, de uma vez.                             |

Exemplos:

```bash
python3 tools/validar_receitas.py
python3 tools/adicionar_receita.py minha-receita.json --imagem foto.jpg
python3 tools/subir_versao.py
```

O arquivo de automação do GitHub Actions (`.github/workflows/validar.yml`)
roda essa mesma validação a cada publicação e proposta de mudança: se uma
receita quebrar alguma regra ou o JavaScript tiver erro de sintaxe, o GitHub
avisa na aba **Actions** antes de aquilo virar problema no celular de
alguém. Criar esse arquivo exige permissão de workflows no GitHub, então ele
precisa ser adicionado uma vez pelo dono do repositório.

## Quem pode mexer

- **Colaborador** (Settings → Collaborators): publica direto na `main` e a
  mudança sobe para todo mundo que instalou. Só para quem é de confiança.
- **Fork + pull request:** a pessoa mexe numa cópia dela e propõe a mudança;
  ela só entra no app depois de aprovada.

O repositório é público: qualquer pessoa com o link vê o código, lê as
receitas e instala o app. Por isso, nenhuma senha, chave ou dado privado
deve entrar nestes arquivos.
