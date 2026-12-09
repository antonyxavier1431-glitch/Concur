# Gateways do Concur no Render

O `render.yaml` declara dois Web Services Docker com plano **Free**. Os
Dockerfiles usam as imagens oficiais pedidas. As rotas de saúde são
`/api/ping` para FreeLLMAPI e `/healthz` para OmniRoute.

## Criar os serviços

1. Entre no dashboard do Render com a conta do Antony. Abra **New + → Blueprint**.
2. Conecte o GitHub e selecione o repositório Concur na revisão que contém
   `render.yaml`. Revise os dois serviços como **Free** e clique em
   **Deploy Blueprint**. Se o Render exigir cartão ou plano pago, interrompa
   o fluxo.
3. Abra cada URL HTTPS atribuída pelo Render e confirme que sua rota de saúde
   responde. O plano gratuito pode suspender o serviço quando ocioso.

O Render gera `ENCRYPTION_KEY` para FreeLLMAPI e `INITIAL_PASSWORD`,
`JWT_SECRET` e `API_KEY_SECRET` para OmniRoute. Os Dockerfiles convertem o
segredo de criptografia para o formato hexadecimal exigido pela imagem,
sem registrar o valor nos logs. O segredo `API_KEY_SECRET` do OmniRoute é
interno e a chave de acesso à API é criada separadamente no dashboard.

## Ativar os endpoints

- **FreeLLMAPI.** Abra o dashboard. No primeiro acesso público, conclua o
  cadastro com o código de configuração exibido nos logs privados do
  serviço. Adicione apenas provedores em contas sem cobrança. Em **Keys**,
  obtenha a chave unificada do gateway.
- **OmniRoute.** Abra o dashboard e entre com a senha inicial gerada no Render.
  Conecte apenas provedores gratuitos e, em **API Keys**, gere uma chave para
  o Concur. Gere outra para o OpenCode, se quiser poder revogá-las
  independentemente. O blueprint exige autenticação para as rotas `/v1`.

Use as origens HTTPS reais dos serviços, sem barra ao final, e mantenha os
valores das chaves em **Edge Functions → Secrets** no projeto Supabase.
Use o backend de cada gateway para conferir `/v1/models` com autenticação.
Faça chamadas de inferência somente depois de confirmar que o provedor e
a conta estão limitados ao plano gratuito.

| Secret no Supabase | Configuração |
| --- | --- |
| `FREELLMAPI_BASE_URL` | Origem HTTPS do FreeLLMAPI |
| `FREELLMAPI_API_KEY` | Chave unificada do FreeLLMAPI |
| `FREELLMAPI_MODEL` | Opcional. Modelo ou rota gratuita. O padrão é `auto` |
| `OMNIROUTE_BASE_URL` | Origem HTTPS do OmniRoute |
| `OMNIROUTE_API_KEY` | Chave de acesso emitida pelo OmniRoute |
| `OMNIROUTE_MODEL` | Opcional. Modelo ou combo gratuito. O padrão é `auto` |
| `GEMINI_API_KEY` | Opcional. Reserva direta do Google Gemini |
| `GROQ_API_KEY` | Opcional. Reserva direta do Groq |
| `OPENROUTER_API_KEY` | Opcional. Reserva direta do OpenRouter, com modelo `:free` |

Com uma URL e uma chave válidas, a função tenta FreeLLMAPI, OmniRoute e
depois os provedores diretos configurados. Se um serviço gratuito ainda
estiver iniciando, a função pode recorrer ao próximo provedor disponível.

## Dados e OpenCode

O plano Free do Render permite armazenamento efêmero. O blueprint usa
`/app/server/data` para FreeLLMAPI e `/app/data` para OmniRoute, sem anexar
discos pagos. Reinícios e novos deploys podem apagar configurações e chaves
emitidas pelos gateways. Nesse caso, restaure os dados pelo mecanismo
privado de backup da ferramenta ou refaça a configuração e atualize os
secrets consumidores. Mantenha os backups fora do repositório.

O arquivo `opencode.json` usa o provedor OpenAI-compatível do OmniRoute.
No ambiente do OpenCode, configure `OMNIROUTE_BASE_URL` com a origem HTTPS
do serviço, sem barra final ou sufixo `/v1`, e injete
`OMNIROUTE_API_KEY` pelo seu gerenciador de segredos. Abra o OpenCode no
diretório do Concur e selecione o modelo `omniroute/auto`.

[Render Free](https://render.com/docs/free) · [FreeLLMAPI](https://github.com/tashfeenahmed/freellmapi) · [OmniRoute no OpenCode](https://github.com/cheaper-inference/OmniRoute/blob/main/docs/frameworks/OPENCODE.md)
