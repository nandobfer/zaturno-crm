# Quickstart: validar o CRM Multiempresa

Guia de execução e validação ponta a ponta. Detalhes de dados e contratos em
[data-model.md](./data-model.md) e [contracts/](./contracts/). Não rode `pnpm build` sem pedido
explícito (AGENTS.md).

## Pré-requisitos

- Node 22 e pnpm 11 (`corepack enable`).
- MongoDB acessível (local ou container).
- Aplicação Clerk de desenvolvimento.
- Opcional para fluxos completos: app Pusher, bucket S3 compatível (MinIO serve), SMTP e um
  orquestrador Assistente ZATURNO de desenvolvimento com o manifest do sistema `crm`.
- Leitura do pacote privado `@zaturno-projetos/permissions` (GitHub Packages): crie um PAT classic
  com escopo `read:packages` (autorize o SSO da organização, se houver) e rode uma vez
  `pnpm config set //npm.pkg.github.com/:_authToken <token>` (fica na configuração do usuário, fora
  do repositório). Na Vercel e no `.env` do Docker usa-se o PAT da conta de máquina em
  `NODE_AUTH_TOKEN`.
- No Clerk: Sessions › Customize session token = `{"zaturno": "{{user.public_metadata.zaturno}}"}`;
  recomendado cadastro restrito (apenas convites).

## Configuração

1. `cp .env.example .env` e preencha (nomes em `.env.example`): `NODE_AUTH_TOKEN` (para o Docker), `MONGODB_URI`, chaves Clerk,
   `INTEGRATIONS_ENCRYPTION_KEY` (qualquer texto; recomendado `openssl rand -base64 32`), `CRON_SECRET`; opcionalmente
   `PUSHER_*`, `S3_*`, `SMTP_*`, `ORCHESTRATOR_MCP_URL`, `ORCHESTRATOR_MCP_TOKEN`,
   `MCP_BEARER_TOKEN`, `MCP_SYSTEM_ID=crm`.
2. `pnpm install` ou `docker compose --profile dev up app-dev` (o token entra como BuildKit secret
   `npm_token`, lido de `NODE_AUTH_TOKEN`).
3. Crie o administrador inicial (não há webhook nem "primeiro usuário vira admin"):
   `npx tsx scripts/bootstrap-admin.ts --email ... --firstname ... --lastname ...`
   (fora do Docker, com o Mongo do container: acrescente `--mongohost 127.0.0.1`)
   (Docker: `docker compose --profile dev run --rm app-dev npx tsx scripts/bootstrap-admin.ts ...`).
   O script roda as migrações (cargos iniciais), cria o usuário no Clerk e o perfil no Mongo e
   grava o cargo Administrador nos metadados.
4. Entre com o admin, crie a empresa em `/administracao/empresas` e vincule-se a ela em
   `/administracao/usuarios` (ou rode o script de novo com `--company <slug>`). Demais usuários entram
   por convite por e-mail.

## Validação automatizada

```bash
rtk tsc --noEmit
rtk lint
rtk vitest run
```

Esperado: tudo verde. Suítes obrigatórias: resolução de empresa (404 para slug inexistente, inativo
e sem vínculo), guardas 403, escopo de filial/responsável, transições do funil, regra de
interesse, cotação só com oferta ativa, guardas do compositor, opt-out/consentimento, régua de
exclusão e plano de envio de campanha, horário comercial/SLA, importação (nova/atualização/erro),
integrações (cópia dos testes do Smart Desk), slugs reservados, contrato OpenAPI público.

## Roteiro manual

1. **Primeiro acesso (US1)**: entre com Clerk → você vira Administrador. Em `/administracao/empresas`
   crie a empresa `acme` com logo e cor e duas filiais. Em `/administracao/usuarios` vincule-se à
   `acme` → `/acme` mostra o dashboard com logo/cor da empresa.
2. **Isolamento**: acesse `/nao-existe` e `/outra` (empresa sem vínculo) → mesma página 404.
   Troque de empresa pelo seletor sem novo login.
3. **Escopos**: crie um usuário Vendedor (restringe `filial` e `carteira`) vinculado à `acme` só
   na filial A → ele vê apenas itens da filial A próprios ou sem responsável; sem filial
   vinculada, vê o estado vazio com orientação. Dê a ele também um cargo sem restrição → a
   restrição continua valendo.
4. **Importação (FR-017a)**: `/acme/clientes` → baixar modelo → subir planilha com linhas novas,
   existentes e inválidas → prévia classifica cada linha → confirmar grava só as válidas;
   reimportar não duplica.
5. **Ofertas (US6)**: importe ofertas → `/acme/ofertas` mostra a data da carga, filtros e o texto
   para copiar.
6. **Funil (US2)**: sem campanhas disparadas, `/acme/funil` mostra o estado vazio com a entrada de
   leads "Em desenvolvimento". Carregue leads de teste só no banco de desenvolvimento (fixture de
   teste, nunca exposta como dado da interface) → arraste um card entre colunas (acompanha o cursor, assenta
   < 0,3 s); com duas abas abertas, o card se move na outra em até 3 s. Tente arrastar para
   Perdido → recusado; marque Perdido pelo fluxo com motivo. Crie uma cotação com item de oferta
   ativa → lead vai para Venda quente.
7. **Integrações (US8)**: `/administracao/integracoes` → teste de conexão do SMTP no terminal; ligue o
   debug e veja os logs chegarem; salve um segredo (a tela mostra só "Configurado"); explore a
   documentação da API do CRM; "Executar agora" na rotina de verificação.
8. **Atendimento (US3)** — com orquestrador: envie do celular de um contato uma mensagem ao número
   do orquestrador → aparece em `/acme/atendimento` em até 3 s, lead vai para Lead. Assuma a
   conversa e responda (balão aparece < 1 s como "enviando" → "enviada"). Envie "pare" do celular
   → opt-out, confirmação ao cliente, lead em Opt-out, compositor bloqueado. Envie de um número
   que não é contato → conversa "Contato não identificado" sem responsável na empresa de entrada;
   vincule a um cliente → histórico preservado (sem criar lead).
9. **Campanhas (US4)**: crie campanha no assistente de 5 etapas (público e régua de exclusão em
   tempo real, oferta ativa, plano de envio) → submeta → outro usuário aprova → Agendada. Iniciar
   disparo aparece desabilitado com a explicação da dependência do orquestrador. Etapa de templates
   mostra "Em desenvolvimento — depende do orquestrador".
10. **Dashboard (US5)**: como Vendedor, "Meu dia" lista as filas; como Diretoria, visões sem nome
    de cliente; metas e crédito aparecem "Em desenvolvimento".
11. **Vercel/Docker**: em Docker o log mostra o agendador interno iniciado; chamar
    `GET /api/routines/scheduler-tick` com `Authorization: Bearer $CRON_SECRET` executa o tick
    (modo Vercel) sem executar rotina em dobro.
