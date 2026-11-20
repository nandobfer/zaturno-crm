# 0001 — Fontes de dados por empresa: formato do CRM, adaptadores e API de entrada

- **Status:** proposto
- **Data:** 01/10/2026
- **Decisores:** Eros Antunes (CRM Marketing Campanhas)
- **Plano:** `docs/pre-development/fontes-de-dados/Plano-de-Acao-Fontes-de-Dados.md`

> **Nota (20/11/2026):** a integração com o Linx DMS (API Oracle BI) foi removida do CRM. Restam os
> conectores API de entrada e Planilha; o vínculo da filial com a loja (`branches.externo`), a liberação
> de conector por empresa e o "Sincronizar agora" saíram junto. O formato do CRM, o motor único e a
> fonte dona por entidade continuam valendo. Comportamento atual: `aicontext/modules/data-sources.md`.

## Contexto e problema

O CRM é um white label: empresas do grupo Zaturno, outras empresas da Ingá e empresas de fora usam o
mesmo app, banco e domínio, cada uma pelo seu slug. A primeira integração de dados (Linx DMS pela API
Oracle BI, STD-040) foi feita com o Linx no centro: `branches.erp` e `clients.erp` têm
`sistema: "linx"`, a sincronização mistura as regras do CRM com a tradução das colunas do Linx, e os
textos e cartões da ficha dizem "Linx" no código.

Uma empresa que use outro sistema (outra API, outro banco) exigiria uma feature no código para cada
integração — e não só de clientes: filiais, regionais e ofertas também precisam de vínculo com a
origem.

## Decisão

1. O CRM define um **formato do CRM** por entidade (regional, filial, cliente com contatos, oferta com
   itens), em schemas Zod versionados, que é o único que o motor de gravação conhece.
2. Cada empresa tem **fontes de dados**: o conector (Linx, API de entrada, planilha), a conexão, as
   entidades que alimenta e os parâmetros. **Uma fonte dona por entidade**; cadastro manual e planilha
   complementam (o registro manual é adotado pela fonte quando casa pelo documento/código).
3. Cada fonte é um **adaptador** que traduz para o formato do CRM; um **motor** único grava com as
   regras de negócio (casar, travar campos da fonte, vendedor pelo e-mail, contatos, opt-out,
   auditoria, tempo real).
4. O vínculo vira genérico: `externo { fonteId, codigo, ... }` em filiais, regionais e clientes.
5. O caminho genérico para empresas sem conector é a **API de entrada (push)**, no próprio app Next
   (`/api/entrada/v1/{slug}/…`), autenticada por **token da empresa**, documentada na OpenAPI.
6. Leituras na hora (compras, crédito, frota) são **capacidades** do conector; o cartão só aparece se
   a fonte da empresa tem a capacidade.
7. Conexões (credenciais) ficam com o administrador do sistema (Administração › Integrações); a fonte
   de dados da empresa, com o administrador da empresa (Configurações › Fontes de dados,
   `settings.datasources.*`).

## Alternativas consideradas

- **Integração por empresa no código** (um módulo por sistema, como o do Linx): descartada — cada
  empresa nova vira uma feature, as regras de negócio se duplicam e o custo cresce com cada cliente
  do white label.
- **API REST configurável (pull) com mapeamento de campos na tela**: descartada como caminho
  principal — mapear JSON arbitrário, paginação, autenticação e erros de qualquer API pela tela é
  caro de construir e de suportar; fica sob demanda, para quando uma empresa real pedir.
- **Serviço de integração separado (microserviço/ETL)**: descartado — o projeto é um app Next único
  (`AGENTS.md`) e não usa filas nem workers; a API de entrada e o agendador interno cobrem o volume
  atual.
- **Várias fontes por entidade, com prioridade por campo**: descartada — dois sistemas brigando pelo
  mesmo cliente geram dado instável e difícil de explicar; uma fonte dona é previsível.

## Consequências

**Positivas**
- Empresa nova pluga pela API de entrada ou planilha sem código novo; o Linx vira só um adaptador.
- Regras de negócio escritas uma vez, valendo igual para todas as fontes.
- Tela e permissões deixam de assumir o Linx.

**Negativas**
- Refatoração da integração recém-feita (`erp` → `externo`, sincronização dividida em motor e
  adaptador), com script de migração por ambiente e risco de regressão na Ingá (mitigado por testes e
  comparação dos números da sincronização antes/depois).
- Superfície pública nova (API de entrada): tokens por empresa precisam de hash, revogação e
  auditoria; dado pessoal trafega pela API (LGPD).
- A empresa de fora precisa adaptar o sistema dela ao formato do CRM.

**Neutras**
- O formato do CRM vira um contrato versionado: mudança que quebra compatibilidade ganha versão nova
  (`v2`) da API de entrada.

## Atualização — 16/10/2026: regionais e filiais saem das fontes

Regionais e filiais deixam de ser entidades de fonte: são do cadastro do CRM (Administração ›
Empresas) e a API de entrada não as recebe mais (`/entrada/v1/{slug}/regionais` e `/filiais`
removidas). Motivo: a filial tem um só vínculo `externo`, que o Linx usa para saber quais lojas ler;
a filial recebida pela API trocava esse vínculo e a sincronização de clientes do Linx parava de ler a
loja, sem erro. Além disso, "Cadastro e planilha" prometia uma planilha que não existia na tela.

A remoção quebra o contrato `v1` sem criar `v2` porque nenhuma empresa usava essas rotas (conferido
nos dados de dev). Se uma empresa do white label precisar enviar filiais, o vínculo da API entra num
campo próprio, separado do vínculo do Linx. Migração `branches-out-of-data-sources` limpa fontes,
tokens e vínculos gravados pela API.
