# linkdisney

**Scraper + viewer local de vagas do LinkedIn.** Raspa posts de vagas da
busca do LinkedIn e te dá uma interface web pra revisar, marcar
(⭐ interessante / ✅ apliquei) e anotar. Roda 100% local e offline — nada
sai da sua máquina.

[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
![Bun](https://img.shields.io/badge/runtime-Bun-black)
![Playwright](https://img.shields.io/badge/browser-Playwright-2EAD33)

> ⚠️ **Aviso:** raspar o LinkedIn viola os Termos de Uso da plataforma e pode
> levar a restrições na sua conta. Use com moderação e por sua conta e risco.
> Veja [Aviso legal](#aviso-legal).

---

## Como funciona

O linkdisney abre um **navegador real** (Playwright/Chromium), vai até a página
de busca de conteúdo do LinkedIn logado com a **sua** sessão, rola a lista e lê
os posts direto do DOM renderizado. Ele **não** toca na API interna do LinkedIn
(`/voyager`), então não há token/queryId pra fazer engenharia reversa.

- A sessão fica salva num perfil de navegador local (`li-profile/`) e é reusada
  entre rodadas — você loga **uma vez**.
- Os posts se acumulam em `posts_store.json`; suas marcações/notas em
  `status.json`. Ambos sobrevivem a novas raspagens.

## Requisitos

- [Bun](https://bun.com) — instale com:

  ```sh
  curl -fsSL https://bun.sh/install | bash
  ```

- Chromium (instalado via Playwright no setup abaixo).

## Instalação

```sh
git clone git@github.com:dmop/linkdisney.git
cd linkdisney

bun install
bunx playwright install chromium
cp config.example.json config.json    # depois ajuste a query (veja abaixo)
```

## Uso

```sh
bun run server.ts
```

Abra **http://localhost:5757** e clique **▶ Rodar scraper**.

- Na **1ª vez** abre uma janela do Chrome: faça login no LinkedIn ali. O scraper
  detecta o login sozinho e continua — não precisa mexer no terminal.
- Os logs aparecem ao vivo na página; ao terminar, a lista atualiza sozinha.
- Marque e anote conforme for aplicando.

Rodar só o scraper, sem a interface:

```sh
bun run scraper.ts
```

## Como a query do LinkedIn funciona

Essa é a parte que mais confunde, então leia com atenção. 👇

A **query inteira é enviada exatamente como você digitou** para o campo de busca
de conteúdo do LinkedIn (`keywords`). Quem interpreta aspas e operadores é o
**próprio LinkedIn**. Em cima disso, o linkdisney aplica **uma única regra
local**: termos **entre aspas** prefixados com `-` são **removidos** dos
resultados depois da raspagem.

| Trecho na query        | Enviado ao LinkedIn | Filtro local do linkdisney                    |
| ---------------------- | ------------------- | --------------------------------------------- |
| `"engineer"`           | ✅ (frase exata)     | —                                             |
| `+ "remote"`           | ✅ (o `+` vai junto) | — (`+` não tem tratamento especial no script) |
| `- "anywhere in us"`   | ✅                   | ✅ remove posts que contenham esse texto       |
| `remote` (sem aspas)   | ✅                   | — (só termos **entre aspas** são reconhecidos) |

Na prática:

- Use `"aspas"` pra buscar **frase exata** no LinkedIn.
- Use `-"frase"` pra **excluir** posts que contenham essa frase (funciona mesmo
  se o LinkedIn ignorar o `-`, porque o filtro é seu, local).
- O `+` é opcional/cosmético: serve só pra você ler "isto deve aparecer". Ele
  vai junto no texto enviado ao LinkedIn, mas o script não faz nada especial
  com ele.

### ⚠️ Pegadinhas (leia antes de reclamar que "não filtrou")

- **O exclude é _substring_, case-insensitive.** `-"us"` remove qualquer post que
  contenha "us" em **qualquer palavra** — "stat**us**", "foc**us**",
  "disc**us**s". Prefira frases específicas: `-"anywhere in the us"`.
- **Exclude só funciona com aspas.** `-remote` (sem aspas) **não** exclui nada
  localmente — vira só texto solto na busca do LinkedIn.
- **Ordenação e data são automáticas.** O scraper sempre pede os mais recentes
  primeiro (`sortBy=date_posted`) e aplica o filtro de período do `datePosted`.

### Exemplos de query

```jsonc
// Vagas remote de engenharia p/ LATAM, fora vagas US-only e menções a 401k
"\"engineer\" + \"remote\" + \"latam\" - \"anywhere in us\" - \"401k\""

// Frontend júnior remoto, em português, sem sênior/pleno
"\"desenvolvedor\" + \"frontend\" + \"remoto\" - \"sênior\" - \"pleno\""

// Data/ML remoto, sem estágio
"\"data engineer\" + \"remote\" - \"internship\" - \"estágio\""
```

## Configuração

As configs ficam em `config.json` (criado a partir do `config.example.json`).
Dá pra editar pela interface (ícone **⚙**) ou na mão:

```jsonc
{
  "query": "\"engineer\" + \"remote\" + \"latam\" - \"anywhere in us\" - \"401k\"",
  "datePosted": "past-24h",   // past-24h | past-week | past-month | ""  (vazio = sem filtro)
  "maxPosts": 1000,           // teto de posts por rodada (1–5000)
  "headless": false           // true = navegador invisível (só depois do 1º login)
}
```

O próximo **▶ Rodar scraper** usa os valores salvos.

## Controles da interface

- **Período do scrape** (24h / semana / mês / sem filtro): seletor no topo.
  Afeta a **próxima** raspagem — é salvo em `config.json` na hora.
- **▶ Rodar scraper**: dispara a raspagem (com logs ao vivo).
- **🗑 Limpar**: apaga os posts raspados (`posts_store.json`). Suas marcações/notas
  são **mantidas** — se o mesmo post reaparecer, volta marcado.
- **Abas / busca / ordenação**: filtram o que já está na tela, **sem** re-raspar.

## Solução de problemas

- **"0 posts extraídos".** O scraper salva o HTML da página em `debug_page.html`.
  Confira se havia posts visíveis na janela; se o LinkedIn mudou o layout, os
  seletores em `scraper.ts` (`extractPosts`) precisam de ajuste.
- **Login não detectado.** Rode de novo e faça o login na janela do Chrome até o
  feed carregar. A sessão fica salva em `li-profile/` pras próximas.
- **Nada abre / trava no login em `headless`.** O primeiro login **sempre** roda
  com janela visível; só ative `headless: true` depois de já ter logado uma vez.

## Aviso legal

- Raspar o LinkedIn **viola os Termos de Uso** e pode gerar restrição/bloqueio
  da conta. Rodando poucas vezes por dia, com scroll "humano", o risco é baixo —
  mas **não é zero**. Use por sua conta e risco.
- Este projeto é fornecido "no estado em que se encontra", sem garantias. Os
  autores não se responsabilizam por uso indevido ou por qualquer dano.
- A sessão do navegador (`li-profile/`) contém **seus cookies logados** do
  LinkedIn e **nunca** deve ser commitada — já está no `.gitignore`.

## Contribuindo

Issues e PRs são bem-vindos. Como o LinkedIn muda o HTML com frequência, a
manutenção mais comum é atualizar os seletores em `scraper.ts`. Ao abrir uma
issue de "não extrai posts", anexe o `outerHTML` de **um** card de post.

## Licença

[Apache License 2.0](LICENSE) © Danilo Pedrosa
