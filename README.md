# Régua — rodando localmente

App de orçamento pessoal e simulação de investimentos. Este pacote é a versão
independente do artifact: roda no seu computador, sem depender do Claude.

## O que muda em relação ao artifact

Duas coisas do ambiente do Claude não existem fora dele, e por isso vêm resolvidas aqui:

| No artifact | Aqui |
|---|---|
| `window.storage` (persistência do runtime) | `src/storage.js` recria a mesma API sobre `localStorage` |
| `fetch("https://api.anthropic.com/...")` sem chave | `fetch("/api/anthropic")` → proxy do Vite injeta a sua chave |

O `App.jsx` é o mesmo arquivo, com uma única linha alterada (a URL do fetch).

## Instalação

Requer Node 18 ou superior.

```bash
npm install
cp .env.example .env      # e coloque sua chave em ANTHROPIC_API_KEY
npm run dev
```

Abre em http://localhost:5173

## Sobre a chave da API

A chave fica no `.env`, lida pelo `vite.config.js` no processo do Node. O proxy
adiciona os headers `x-api-key` e `anthropic-version` a caminho da Anthropic, então
a chave **nunca vai para o bundle do navegador**. O `.env` já está no `.gitignore`.

Sem a chave o app funciona normalmente — só a leitura automática da fatura para de
funcionar. Você ainda pode lançar tudo manualmente na aba Fatura.

## Se quiser publicar

`npm run build` gera a pasta `dist/`, mas o proxy do Vite só existe em
desenvolvimento. Para hospedar, o `/api/anthropic` precisa virar um endpoint de
verdade — uma Azure Function, um controller ASP.NET, uma serverless function na
Vercel — que receba o corpo da requisição, acrescente os dois headers e repasse
para `https://api.anthropic.com/v1/messages`. Nunca coloque a chave no front-end.

Alternativa sem backend nenhum: chamar a API direto do navegador exige o header
`anthropic-dangerous-direct-browser-access: true` e expõe a chave a quem abrir o
DevTools. Serve para um teste rápido na sua máquina, não para deixar no ar.

## Estrutura

```
index.html
vite.config.js      proxy + injeção da chave
src/
  main.jsx          ponto de entrada
  storage.js        shim de window.storage
  App.jsx           o app inteiro
```

## Onde mexer

- **Categorias**: constante `CATEGORIAS`, no topo do `App.jsx`. Mudou a lista, o
  prompt de extração acompanha sozinho.
- **Regras de classificação** (essencial / variável / supérfluo): string
  `promptBase`, dentro do componente.
- **Taxas padrão**: `ESTADO_INICIAL`. A Selic estava em 14,25% a.a. em julho de 2026
  — vale conferir depois de cada Copom.
- **Imposto de renda**: `aliquotaIR` e a função `simular`, que aplica a tabela
  regressiva lote a lote.
- **Design tokens**: variáveis CSS no início da constante `CSS`.

## Importação sem chave (CSV / OFX)

A partir desta versão, arquivos **CSV** ou **OFX** exportados do internet
banking são lidos e categorizados inteiramente no navegador — sem IA, sem
`ANTHROPIC_API_KEY`, sem custo. A categorização usa uma tabela de
palavras-chave (`REGRAS_CATEGORIA`, em `App.jsx`) que reconhece nomes de
estabelecimento comuns (IFOOD, UBER, NETFLIX, farmácias, mercados etc.) e
sugere categoria + classificação (essencial/variável/supérfluo). Você
sempre pode corrigir na tabela depois.

PDF, foto e texto solto sem formato reconhecível continuam exigindo leitura
por IA — sem chave configurada, a mensagem de erro te orienta a exportar em
CSV/OFX (funciona sem IA) ou colar o texto da fatura no campo de texto.

## Ajustes feitos a partir de uma fatura real do Nubank

O parser OFX foi calibrado contra um arquivo real. O que mudou:

- **Nome do lojista**: faturas colam o meio de pagamento no nome
  (`Pag*Steam`, `Ec *Melimais`, `Amazonmktplc*Gerlachco`). `limparDescricao()`
  descarta o prefixo curto antes do `*` e os sufixos `- NuPay` e `- Parcela n/n`.
- **Estornos**: um crédito que casa em valor e estabelecimento com um débito
  cancela esse débito, em vez de os dois entrarem na conta. Pagamento da fatura
  anterior (`Pagamento recebido`) continua sendo ignorado.
- **Parcelas**: `extrairParcela()` lê `Parcela 3/10` ou `- 2/3` e alimenta um
  novo bloco no Diagnóstico que projeta quanto já está comprometido nas
  próximas faturas, mês a mês.
- **Regras de categoria**: ampliadas com estabelecimentos brasileiros reais
  (Petlove, Mercado Livre, Shopee, Zé Delivery, 99Food, Rd Saúde, Boticário,
  emporios e frigoríficos). Pets subiu para a primeira regra porque é uma
  categoria de volume alto e o nome colide com outras.
