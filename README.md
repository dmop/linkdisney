# linkdisney — scraper + viewer de vagas do LinkedIn

Raspa posts de vagas do LinkedIn e te dá uma interface web para revisar,
marcar (interessante / apliquei) e anotar. Roda 100% local/offline.

    linkdisney/
    ├─ server.ts            ← servidor: UI + API + roda o scraper
    ├─ scraper.ts           ← o scraper do LinkedIn
    ├─ index.html
    ├─ src/                 ← app React
    ├─ config.example.json  ← copie para config.json e ajuste
    └─ (posts_store.json, status.json, config.json, li-profile/ são criados ao rodar)

Precisa do Bun: https://bun.com

    curl -fsSL https://bun.sh/install | bash

## Setup (uma vez)

    bun install
    bunx playwright install chromium
    cp config.example.json config.json   # depois ajuste a query

## Rodar

    bun run server.ts

Abra http://localhost:5757 e clique **▶ Rodar scraper**.

- Na 1ª vez abre o Chrome: faça login no LinkedIn na janela; o scraper
  detecta o login sozinho e continua (não precisa de terminal).
- Os logs aparecem ao vivo na página; ao terminar, a lista atualiza sozinha.
- Marque/anote conforme aplica. O status fica em `status.json` e sobrevive
  a novas raspagens.

## Controles na página

- **Período do scrape** (24h / semana / mês / sem filtro): seletor no topo.
  Afeta a PRÓXIMA raspagem — é salvo em config.json na hora.
- **▶ Rodar scraper**: dispara a raspagem (logs ao vivo).
- **🗑 Limpar**: apaga todos os posts raspados (posts_store.json).
  O status/notas são mantidos — se o mesmo post reaparecer, volta marcado.
- **Abas / busca / ordenação**: filtram o que já está na tela (não re-raspam).

## Ajustar a busca

Na página, clique no **⚙** para editar query, período e máx. de posts.
As configurações ficam em `config.json` (criado na 1ª vez). O próximo
"Rodar scraper" usa os valores salvos. Também dá pra editar o JSON à mão:

    {
      "query": "\"engineer\" + \"remote\" + \"latam\" - \"anywhere in us\" - \"401k\"",
      "datePosted": "past-24h",   // past-24h | past-week | past-month | ""
      "maxPosts": 1000,
      "headless": false
    }

## Rodar o scraper direto (sem UI), se quiser

    bun run scraper.ts

## Notas

- Raspar o LinkedIn viola os Termos de Uso; rodando poucas vezes ao dia o
  risco é baixo, mas não é zero. Use por sua conta.
- Tudo offline: o React é empacotado localmente pelo Bun, sem CDN.
- A sessão do navegador (`li-profile/`) contém seus cookies logados do
  LinkedIn e **nunca** deve ser commitada — já está no `.gitignore`.

## Licença

[Apache License 2.0](LICENSE) © Danilo Pedrosa
