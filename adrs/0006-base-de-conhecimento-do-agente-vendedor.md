# 0006 — Base de conhecimento do Agente Vendedor: leitura única, busca por texto e uso de IA próprio

- **Status:** proposto (vira aceito com a revisão do PR)
- **Data:** 16/11/2026
- **Decisores:** Eros Antunes (CRM Marketing Campanhas)
- **Origem:** issue #285 — "[Improvements] Agente Vendedor — Base de conhecimento por documentos" (GO-DEV-1011)
- **Padrões:** STD-008, STD-011, STD-012, STD-013, STD-033, STD-038

## Contexto e problema

A empresa quer subir catálogos, folhetos e tabelas de aplicação (PDF, imagem, Word, texto e planilha, até
50 MB e 30 documentos) para que uma IA preencha famílias, fichas e atributos e para que o Agente Vendedor
consulte o material nas conversas. Restrições do projeto:

- sem fila, Valkey/Redis nem worker dedicado; processo em background só com variante equivalente na Vercel;
- o corpo de uma requisição na Vercel não carrega 50 MB;
- o Mongo do Docker é o comum (sem Atlas), então não há `$vectorSearch`;
- o Agente Vendedor pode estar num provedor que não lê PDF nem imagem (DeepSeek, OpenCode Go), com tempo-limite
  de 30 s pensado para responder o cliente;
- o turno do agente precisa continuar rápido e barato.

## Decisão

1. **Leitura única, no envio.** Cada documento é lido UMA vez e vira trechos em Markdown
   (`sales_agent_knowledge_chunks`). O agente não recebe o documento a cada mensagem.
2. **Envio direto ao storage** por URL assinada (STD-038), válida por 2 min e com o tamanho declarado na
   assinatura (o storage recusa arquivo de outro tamanho); o servidor confere tamanho e chave antes de criar o
   documento e nunca confia no tipo informado pelo navegador (o formato vem da extensão).
3. **Leitura retomável sem worker.** Começa depois da resposta do envio (`runAfterResponse`) e continua pelo job
   interno do agendador (`agente-vendedor-leitura-documentos`, a cada minuto: `instrumentation.ts` no Docker e
   Vercel Cron na Vercel, o mesmo motor). Lease no próprio documento, progresso gravado por lote e `versao`
   que descarta o resultado de um arquivo trocado no meio.
4. **Extração por formato.** PDF dividido em lotes de 10 páginas com `pdf-lib` e transcrito por um modelo que lê
   arquivos (teto de 200 páginas); imagem direto ao modelo; Word com `mammoth`; planilha e CSV com a `xlsx`
   (teto de 5.000 linhas; CSV em UTF-8 ou Windows-1252); texto direto.
5. **Uso de IA próprio, "Leitura de documentos"** (`knowledge-reading`), com a capacidade nova `supportsFiles`
   (Gemini, OpenAI e Anthropic). Mesmo chaveiro e provedores; sem configuração própria segue o provedor e o
   modelo do Agente Vendedor quando ele lê arquivos. Tempo-limite próprio por lote e consumo medido à parte.
6. **Busca sem vetores.** Índice `$text` em português com prefixo `companyId`, reordenado pelas palavras-chave
   e pelos produtos da conversa (`consultar_base_conhecimento`, até 5 trechos curtos). Embeddings ficam para
   quando a busca por palavras se mostrar insuficiente.
7. **Sugestões em duas etapas.** A IA só extrai o que está no texto (JSON validado com Zod); o código decide o
   que vira sugestão: família inexistente, família sem ficha, produto casado ao modelo (todas as palavras do
   modelo no nome ou SKU) com o campo vazio. Impressão digital única por empresa: aceita ou recusada, nunca
   volta. O aceite confere de novo que o campo continua vazio.
8. **Conteúdo de documento é dado, nunca instrução** — na leitura, na extração e na consulta do agente.
9. **Substituto filtrado pelo código.** A empresa escolhe os atributos que o substituto mantém;
   `buscar_substitutos` só devolve produtos com os mesmos valores (e com estoque, com a fonte).

## Alternativas descartadas

- **Documento inteiro no prompt de cada turno:** custo e latência por mensagem, e o limite de contexto do modelo.
- **Busca vetorial (Atlas `$vectorSearch` ou embeddings comparados na aplicação):** o Docker não tem Atlas e o
  CRM não tem uso de embeddings nos provedores; para no máximo 30 documentos por empresa, o índice de texto basta.
- **Ferramentas de arquivo dos provedores (Files API, vector stores):** prendem a empresa a um provedor e não
  funcionam com o fallback entre provedores.
- **Reaproveitar a configuração do Agente Vendedor para ler:** o tempo-limite de 30 s não cobre um lote com
  visão, e trocar o agente para um provedor sem leitura de arquivo pararia a leitura sem aviso.
- **Fila ou worker para a leitura:** proibidos pelo AGENTS.md; o job do agendador cobre o caso.
- **Extrair só a camada de texto do PDF (sem visão):** folheto de fabricante é visual e as tabelas se perdem.

## Consequências

- **Positivas:** o turno do agente continua rápido e barato (só trechos curtos, sob demanda); a leitura não
  depende de fila nem worker e funciona igual no Docker e na Vercel; recusa e "nunca sobrescrever" são garantias
  do código, não do prompt; o substituto nunca sai de outra medida; a `xlsx` sai da 0.18.5 vulnerável
  (prototype pollution, alta), relevante porque a planilha agora vem do usuário.
- **Negativas:** duas dependências novas (`pdf-lib` e `mammoth`); a `xlsx` passa a vir do CDN oficial da
  SheetJS (0.20.3), então Docker, CI e Vercel precisam alcançar `cdn.sheetjs.com` na instalação; custo de IA na
  leitura e um pouco por turno; a busca por palavras pode perder sinônimos que uma busca vetorial acharia;
  trechos, sugestões pendentes e arquivos órfãos (envio nunca confirmado, leitura que grava depois da exclusão
  ou da troca) ficam até a limpeza diária `agente-vendedor-limpeza-base`, que só apaga o que tem mais de 24 h.
- **Neutras:** a migração `sales-agent-knowledge-indexes` cria os índices; sem o índice de texto, a consulta
  falha em silêncio (o agente segue sem a base, com aviso no log). O consumo da leitura aparece à parte, no uso
  "Leitura de documentos".
