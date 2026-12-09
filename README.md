# Concur

Projeto de um aplicativo para ajudar concurseiros a organizar a rotina de estudos e acompanhar o progresso na preparação para concursos públicos.

## Estado do projeto

O aplicativo inclui cadastro e login, catálogo de concursos, agenda, registro de estudos, tarefas e biblioteca de PDFs.

## Desenvolvimento

Com Node.js 24, instale as dependências com `npm ci` e inicie com
`npm run dev`. Use `.env.example` como referência para configurar a URL
e a chave pública do Supabase. O aplicativo usa as migrações e o seed em
`supabase/`. A API usa o token do usuário e as políticas de acesso do banco.
Configure as URLs de redirecionamento do Auth para os endereços autorizados.

`npm run build` gera `dist/`. O Netlify publica esse diretório e hospeda a
função que atende `/api`. Configure as duas variáveis públicas do exemplo no
ambiente de execução da função. A chave de serviço pertence ao processo de importação.

### Publicação no Netlify

Use um site existente com `NETLIFY_AUTH_TOKEN` e `NETLIFY_SITE_ID`
vinculados ao ambiente de execução. No site, configure `VITE_SUPABASE_URL`
como `https://coibjhsojyojoyzrthdf.supabase.co` e vincule
`VITE_SUPABASE_ANON_KEY` para a função. Em seguida, na raiz do repositório:

```sh
npm ci
npm run build
npx netlify-cli deploy --prod --site "$NETLIFY_SITE_ID" --dir dist --functions netlify/functions
```

Confirme na URL de produção que a página inicial carrega e que
`/api?config` responde com HTTP 200. A própria página usa essa rota para
inicializar o login.

## Importação de materiais

Defina `CONCUR_PDF_DIR` com o diretório que contém os PDFs e
`CONCUR_CONTEST_ID` com o UUID do concurso. O importador busca PDFs nas
subpastas e exige 138 arquivos por padrão. Use `CONCUR_EXPECTED_PDF_COUNT`
para lotes com outra quantidade. Rode `npm run import:materials -- --dry-run`
para verificar o lote sem acesso ao Supabase.

Para o pacote Câmara de Cuiabá, o concurso do seed tem UUID
`c0c0c0c0-2026-1220-0000-000000000001`. Aponte `CONCUR_PDF_DIR` para
o diretório do pacote fora do checkout e mantenha a contagem padrão de 138.

Para importar, vincule `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` ao
ambiente de execução e rode `npm run import:materials`. O destino é o bucket
privado `materiais`. Uma nova execução com os mesmos arquivos retoma a
importação sem duplicar seus registros.

## Leitor de PDFs

Em **Materiais**, escolha **Ler PDF**. Use o campo de página, os controles
de zoom e a busca para navegar pelos resultados. O leitor guarda a última
página e o zoom por material e conta neste navegador. A busca depende da
camada de texto do PDF. Documentos digitalizados sem OCR podem ser lidos
e ampliados.

## Assistente de estudo

A Edge Function `ai-proxy` tenta FreeLLMAPI e OmniRoute quando as respectivas
URLs e chaves estão disponíveis. Em seguida, usa Gemini, Groq e OpenRouter
na ordem, conforme os secrets configurados. O modelo do OpenRouter é
`:free`. Use contas com cobrança desativada e configure somente modelos
gratuitos nos gateways.

Publique a função com `supabase functions deploy ai-proxy --project-ref <ref> --no-verify-jwt`.
A função valida o token em Supabase Auth internamente, inclusive quando
o projeto usa as chaves de assinatura atuais. Sem chaves, o assistente
mostra “configure uma chave” e o restante do aplicativo segue disponível.

O [guia de deploy](deploy/README.md) descreve o Blueprint gratuito do Render,
as variáveis da função e a configuração do OpenCode.

Ptero (opção sem cadastro) é candidato a um teste futuro. A disponibilidade
e a compatibilidade da API ainda precisam ser verificadas antes de qualquer
integração. O Concur funciona com o assistente desativado.
