# 0002 — Campos personalizados por empresa e painéis da fonte na ficha do cliente

- **Status:** proposto
- **Data:** 02/10/2026
- **Decisores:** Eros Antunes (CRM Marketing Campanhas)
- **Plano:** `docs/pre-development/campos-personalizados/Plano-de-Acao-Campos-Personalizados.md`
- **Base:** `adrs/0001-fontes-de-dados-por-empresa.md`

> **Nota (20/11/2026):** a integração com o Linx DMS foi removida. O mecanismo de colunas da fonte
> (`colunasCampos`) e o de painéis (`PANEL_PROVIDERS`) continuam no código, inertes: nenhum conector atual
> declara colunas nem painéis. Os campos "da fonte" pela chave, na API de entrada, seguem valendo.
> Comportamento atual: `aicontext/modules/custom-fields.md` e `aicontext/modules/data-sources.md`.

## Contexto e problema

O CRM é white label, mas o cliente só tem os campos fixos do modelo `Client`. Cada empresa tem dados
próprios que importam para vender e segmentar campanha (categoria do cliente, tamanho da frota,
limite de crédito, nível de decisão do contato), e não há onde guardá-los.

Os cartões da ficha (Histórico de compras, Crédito, Frota) existem só para o Linx: serviço, rotas,
hooks e componentes têm o Linx no nome e na regra. Um segundo conector exigiria copiar tudo, e uma
empresa sem conector não tem nada parecido.

Os dois pedidos parecem um só, mas o dado é diferente: um **valor por cliente**, que precisa ser
gravado para filtrar e segmentar, e **muitas linhas lidas na hora** na fonte, que não cabem no
cadastro e envelhecem todo dia.

## Decisão

1. **Duas camadas.** (A) **Campos personalizados**: valor gravado no CRM, definido pela empresa,
   usado na ficha, no formulário e na lista de clientes (campanha e template não usam — emenda de
   05/10/2026, D-C10 do plano).
   (B) **Painéis da fonte**: dados lidos na hora pelo conector, só na ficha. Ligadas pelo
   **campo-resumo** (a fonte grava um número como campo — veículos, total comprado — e o painel
   mostra o detalhe).
2. **Definições por empresa** (`custom_fields`, com `entidade` = `clientes` ou `contatos`) e
   **valores no próprio documento** (`clients.campos`, `contacts.campos`). Chave e tipo imutáveis;
   7 tipos (texto, número, moeda, data, sim/não, lista, lista múltipla). Um único gerador de schema
   Zod (`buildCustomFieldsSchema`) valida tela, API, planilha e motor.
3. **Cada campo tem um dono**: `usuarios` (manual e planilha) ou `fonte` (a fonte dona dos clientes,
   travado na tela no registro que veio dela) — a regra "uma fonte dona" do ADR 0001 levada ao campo.
4. **Os 4 modos de entrada** seguem o ADR 0001: manual e planilha preenchem campos de usuários; API
   de entrada e conectores preenchem campos de fonte (o conector por ligação campo ← coluna).
5. **Painéis por provedor**: um contrato por painel (DTOs de compras, resumo, crédito, frota e
   situação da fonte) e um `PanelProvider` por conector. Rotas, hooks e cartões são genéricos; um
   conector novo implementa só os painéis que sabe ler. A empresa liga, desliga e ordena os painéis
   do conector dela.
6. **Vertente** é modelo copiável de campos, nunca herança.
7. Lead e oferta **não** têm campos personalizados.

## Alternativas consideradas

- **Coleção separada de valores (EAV: uma linha por cliente × campo)**: descartada — o MongoDB já
  guarda subdocumento flexível; EAV complica toda consulta (lista, segmento) para nenhum ganho.
- **"A fonte vence sempre"** (a fonte sobrescreve qualquer campo que mandar): descartada — dois
  lados brigando pelo mesmo valor geram dado instável, o mesmo motivo da fonte dona do ADR 0001.
- **Gravar compras, títulos e veículos como campos**: descartada — centenas de linhas por cliente,
  desatualizadas no dia seguinte; o painel lido na hora resolve, e o resumo vira campo.
- **Painel genérico declarativo já na v1** (indicadores/tabela configurados pela tela sobre uma
  consulta): adiado — caro de construir e com UX pior que os cartões tipados; entra quando uma
  empresa pedir um painel fora do catálogo.
- **Herança de campos por vertente**: descartada — mudar o modelo mudaria todas as empresas em
  silêncio.

## Consequências

**Positivas**
- Cada empresa define os próprios dados sem código novo, visíveis na ficha e filtráveis na lista.
- Conector novo com painéis = um adaptador; cartões, permissões, escopo e isolamento não mudam.
- Empresa sem conector (API, planilha) ganha resumos como campos.

**Negativas**
- Schema dinâmico: o mesmo gerador precisa servir tela, API, planilha e motor (risco de divergência
  se alguém validar por fora).
- Refatoração dos cartões do Linx recém-feitos, com risco de regressão na ficha da Ingá (mitigado
  por testes e comparação em dev).
- Dado pessoal em campo criado pela empresa (LGPD): aviso no formulário e valor fora de log.

**Neutras**
- A API de entrada ganha `campos` no cliente e no contato (OpenAPI atualizada); `GET .../status`
  passa a listar os campos da empresa.
- `CONNECTORS[...].capacidades` continua a declaração pública (usada pela tela); um teste garante
  que o provedor de cada conector implementa exatamente o que ela declara.
