# Concur — regras Codex (curto de propósito)

JS ES modules + Vite + Supabase. Sem React/TS. Uma tela por vez, exatamente como gerado; commit pelo que foi feito, sem número.

## Modelos (economia)
Luna: volume/simples/inventário. Terra: visual/screenshot/correção focada. 6.2 Sol médio: padrão implementar tela. 6.3 Astra: só fundação, bug difícil ou escalação após 1 ciclo sem convergir. Standard, nunca Fast.

## Contexto
- Extrair spec do PDF uma vez e reusar texto; nunca reenviar PDF inteiro nem telas já feitas.
- Nomear arquivo/símbolo no prompt; ler trecho, não arquivo inteiro. Nunca ler `package-lock.json`, `dist/`, `node_modules/`.
- Graphify pontual (path/explain), rtk no terminal, ponytail sem omitir estados visuais (loading/erro/vazio/foco).
- QA local primeiro: `npm run build` + diff; screenshot só crop divergente, não 3 telas cheias por iteração.
- Sessão nova por tela; decisões duráveis neste arquivo, não no chat.

## Mapa (não reler tudo)
`src/main.js` entrada/auth/render · `src/style.css` tokens/estilos · `src/account.js` conta/perfil · `src/study-dashboard.js` painel · `src/study-practice.js` prática/questões · `src/pdf-reader.js`/`pdf-import.js` PDF · `supabase/migrations/` schema/RLS · `netlify/functions/` API · `scripts/import-materials.mjs` importação.

## Leis visuais
Azul #0A5CFF, laranja #FF6B2B só ação principal à esquerda, fundo claro fosco macOS, sem gradiente, sem comunidade/chat/ranking/premium. Excluir conta sempre visível em perfil/configurações.

## Segurança
Sem segredo no repo/chat; `.env` fora do git. Não aplicar migration remota nem deploy sem ordem do Antony.
