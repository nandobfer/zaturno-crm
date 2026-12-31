import { z } from "zod"
import packageJson from "../../../../package.json"
import { leadAdsVerifyQuerySchema, leadAdsWebhookResponseSchema, leadAdsWebhookSchema, leadgenValueSchema } from "@/features/marketing/meta-lead-ads/schemas"
import { metaWebhookBodySchema, metaWebhookResponseSchema, metaWebhookVerifyQuerySchema } from "@/features/whatsapp/meta/webhook-schemas"
import { externalClientSchema, externalOfferSchema, externalProductSchema, externalPurchaseSchema, externalStockSchema, INBOUND_BATCH_LIMIT, type InboundEntity } from "@/features/data-sources/schemas"
import { mcpJsonRpcRequestSchema, mcpJsonRpcResponseSchema } from "@/features/mcp/schemas"
import { marketingSitePaths, marketingSiteSchemas, marketingSitesTag, SITE_CREDENTIAL_SCHEME, siteCredentialScheme } from "./marketing-sites-spec"

/**
 * Especificação OpenAPI 3.1 da API do CRM: os endpoints públicos (fora da sessão do usuário) autenticados
 * apenas por token e consumidos por terceiros: a API de entrada das fontes de dados, cujos
 * corpos saem dos MESMOS schemas Zod usados pelas rotas (`z.toJSONSchema`).
 *
 * Inclui o webhook público da Meta (WhatsApp Cloud API), autenticado pela assinatura do corpo.
 *
 * REGRA (AGENTS.md): toda rota pública por token entra aqui. Criar, alterar ou remover uma rota
 * exige atualizar este arquivo — e `PUBLIC_TOKEN_ROUTES` — no mesmo commit.
 */

type JsonObject = Record<string, unknown>

export const SECURITY_SCHEMES = {
    companyToken: "companyToken",
    metaSignature: "metaSignature",
    personalToken: "personalToken",
    siteCredential: SITE_CREDENTIAL_SCHEME,
} as const

/** Rotas públicas por token documentadas (prefixo usado no `isPublicRoute` do middleware). */
export const PUBLIC_TOKEN_ROUTES = [
    { matcher: "/api/entrada/(.*)", path: "/api/entrada/v1/{slug}/clientes" },
    { matcher: "/api/entrada/(.*)", path: "/api/entrada/v1/{slug}/marketing/sites/{siteId}/formularios/{formId}/submissoes" },
    { matcher: "/api/webhooks/meta", path: "/api/webhooks/meta" },
    { matcher: "/api/webhooks/meta-lead-ads", path: "/api/webhooks/meta-lead-ads" },
    { matcher: "/api/mcp", path: "/api/mcp" },
] as const

/** Rotas públicas do middleware que NÃO são API por token para terceiros. */
export const PUBLIC_ROUTES_OUTSIDE_SPEC = [
    "/",
    "/termos",
    "/privacidade",
    // Instruções de exclusão de conta e de dados (ZC-80): página pública, não API.
    "/exclusao-de-dados",
    // Páginas dos agentes, sitemap e robots (ZC-58): páginas públicas de marketing, não API.
    "/agente-atendente",
    "/agente-classificador",
    "/agente-assistente",
    "/agente-garimpeiro",
    "/sitemap.xml",
    "/robots.txt",
    // Descoberta por agentes de IA (ZC-73): llms.txt e o manifesto ARD, não é API por token.
    "/llms.txt",
    "/.well-known/ard.json",
    "/.well-known/ai-catalog.json",
    "/sign-in(.*)",
    "/sign-up(.*)",
    "/forgot-password",
    // "Esqueci minha senha" (ZC-78): página do link e rotas do módulo Autenticação, autenticadas pelo próprio link.
    "/reset-password",
    "/api/integrations/auth/password-reset/(request|verify|confirm)",
    // Convite por e-mail (ZC-82): página do link e rotas do módulo Autenticação, autenticadas pelo próprio link.
    "/accept-invite",
    "/api/integrations/auth/invite/(verify|accept)",
    "/api/auth/(.*)",
    "/api/platform-theme/(.*)",
    "/api/routines/(.*)",
    "/api/engramind/webhook",
    "/api/webhooks/payments/abacatepay",
    // Webhook do WhatsApp Web (ZC-47): chamado só pela Evolution API, com o segredo da instância.
    "/api/webhooks/whatsapp-web/[a-f0-9]{24}",
    "/api/openapi.json",
    "/api/docs",
] as const

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` })

const jsonContent = (schema: JsonObject, example?: unknown) => ({
    "application/json": { schema, ...(example !== undefined ? { example } : {}) },
})

/** JSON Schema de um schema Zod (entrada), sem o `$schema` do documento. */
function fromZod(schema: z.ZodType): JsonObject {
    const { $schema: _ignored, ...json } = z.toJSONSchema(schema, { io: "input", unrepresentable: "any" }) as JsonObject
    void _ignored
    return json
}

const errorResponse = (description: string, error: string, code?: string) => ({
    description,
    content: jsonContent(ref("ApiError"), { success: false, error, ...(code ? { code } : {}) }),
})

const INBOUND_EXAMPLES = {
    clientes: [
        {
            codigoExterno: "C-1001",
            documento: "11.222.333/0001-81",
            razaoSocial: "Transportes Exemplo Ltda",
            cidade: "Cascavel",
            uf: "PR",
            email: "compras@exemplo.com.br",
            filial: "CASCAVEL",
            ultimaCompra: "2026-09-20",
            faturamento12m: 152340.5,
            contatos: [{ nome: "Maria Souza", celular: "(45) 99988-7766", telefone: "(45) 3333-4444" }],
            campos: { classe_abc: "A", vence_contrato: "2027-03-31", frota_propria: 12 },
        },
    ],
    produtos: [
        {
            sku: "443664",
            nome: "PNEU 295/80R22.5",
            categoria: "Pneus de carga",
            unidade: "un",
            precos: [
                { uf: "*", valores: { a_vista: 2499.9, "2x": 1275 } },
                { uf: "PR", valores: { a_vista: 2549.9 } },
                { uf: "PR", vigenteDesde: "2026-11-01", valores: { a_vista: 2599.9 } },
            ],
            campos: { marca: "Pirelli", aro: "22.5" },
            ativo: true,
        },
    ],
    ofertas: [
        {
            codigo: "OF-2026-10",
            nome: "Mês do Caminhoneiro",
            ativa: true,
            vigencia: { inicio: "2026-10-01T00:00:00-03:00", fim: "2026-10-31T23:59:59-03:00" },
            filiais: ["CASCAVEL"],
            itens: [
                { sku: "443664", desconto: { tipo: "percentual", valor: 8 } },
                {
                    sku: "132621",
                    linhas: [
                        { uf: "*", desconto: { tipo: "percentual", valor: 5 } },
                        { uf: "PR", desconto: { tipo: "preco_fixo", valor: 1420 }, condicoes: { "2x": 721, "6x": 255 } },
                        { uf: "SP", condicoes: { "6x": 226 } },
                    ],
                },
            ],
        },
    ],
    estoque: [
        { produto: "443664", filial: "CASCAVEL", disponivel: 5, reservado: 2, emTransito: 20, previsaoChegada: "2026-11-05", estoqueMinimo: 10 },
        { produto: "443664", filial: "TOLEDO", disponivel: 0 },
    ],
    historicoCompras: [
        { cliente: "11.222.333/0001-81", produto: "443664", filial: "CASCAVEL", mes: "2026-09", quantidade: 12, ultimaCompra: "2026-09-23" },
        { cliente: "11.222.333/0001-81", produto: "443664", filial: "CASCAVEL", mes: "2026-10", quantidade: 4.5 },
    ],
} as const

/** Frase geral das entidades que só gravam e atualizam (o histórico de compras substitui o mês). */
const UPSERT_NOTE = "a API nunca exclui (inativar é `ativa: false`). Cada item é validado sozinho: os ignorados voltam em `detalhes` com o motivo."

function inboundOperation(entidade: InboundEntity, itemSchema: string, summary: string, notes: string[]) {
    return {
        post: {
            operationId: `entrada${entidade[0]!.toUpperCase()}${entidade.slice(1)}`,
            tags: ["API de entrada"],
            summary,
            description: [
                `Grava ou atualiza ${entidade} da empresa do \`slug\` (até ${INBOUND_BATCH_LIMIT} itens por chamada). Reenviar o mesmo lote não duplica nada;`,
                entidade === "historicoCompras" ? "cada item é validado sozinho: os ignorados voltam em `detalhes` com o motivo." : UPSERT_NOTE,
                ...notes,
            ].join("\n"),
            security: [{ [SECURITY_SCHEMES.companyToken]: [] }],
            parameters: [{ $ref: "#/components/parameters/Slug" }],
            requestBody: {
                required: true,
                content: jsonContent({ type: "object", properties: { itens: { type: "array", items: ref(itemSchema), minItems: 1, maxItems: INBOUND_BATCH_LIMIT } }, required: ["itens"] }, { itens: INBOUND_EXAMPLES[entidade] }),
            },
            responses: {
                "200": {
                    description: "Lote processado.",
                    content: jsonContent(ref("InboundResultResponse"), { success: true, data: { recebidos: 1, criados: 1, atualizados: 0, ignorados: 0, detalhes: [] } }),
                },
                "400": errorResponse("Corpo inválido (sem `itens`, vazio ou acima do limite).", `Envie no máximo ${INBOUND_BATCH_LIMIT} itens por chamada`, "INVALID_BATCH"),
                "401": errorResponse("Token ausente, inválido ou revogado.", "Token ausente, inválido ou revogado", "INVALID_TOKEN"),
                "403": errorResponse("O token não pode enviar esta entidade.", `Este token não pode enviar ${entidade}`, "TOKEN_SCOPE"),
                "404": errorResponse("Empresa não encontrada para este token (a mesma resposta para slug inexistente).", "Não encontrado"),
                "409":
                    entidade === "clientes"
                        ? {
                              description: [
                                  "`SOURCE_NOT_API`: a fonte desta entidade na empresa não é a API de entrada (troque em Configurações › Fontes de dados).",
                                  "`PLAN_LIMIT_REACHED`: os clientes novos do lote passariam do limite de clientes do plano da empresa. O lote inteiro é recusado,",
                                  "inclusive as atualizações, e nada é gravado; `details` traz o limite, quantos o lote precisa e o saldo. Vale até o consumo ou o plano mudar.",
                              ].join("\n"),
                              content: {
                                  "application/json": {
                                      schema: ref("ApiError"),
                                      examples: {
                                          SOURCE_NOT_API: {
                                              value: {
                                                  success: false,
                                                  error: "Clientes desta empresa são do cadastro do CRM. Para receber pela API, troque a fonte em Configurações › Fontes de dados.",
                                                  code: "SOURCE_NOT_API",
                                              },
                                          },
                                          PLAN_LIMIT_REACHED: {
                                              value: {
                                                  success: false,
                                                  error: "Seu plano Lua permite 100 clientes cadastrados. Para continuar, melhore o seu plano. Esta operação precisa de 5, e restam 2.",
                                                  code: "PLAN_LIMIT_REACHED",
                                                  details: { feature: "clientes", plano: "Lua", limite: 100, necessario: 5, saldo: 2, lote: true },
                                              },
                                          },
                                      },
                                  },
                              },
                          }
                        : errorResponse(
                              "A fonte desta entidade na empresa não é a API de entrada (troque em Configurações › Fontes de dados).",
                              "Clientes desta empresa são do cadastro do CRM. Para receber pela API, troque a fonte em Configurações › Fontes de dados.",
                              "SOURCE_NOT_API",
                          ),
            },
        },
    }
}

export interface PublicApiSpecOptions {
    /** Sobrescreve a versão (testes). Padrão: `version` do `package.json`. */
    version?: string
}

export function buildPublicApiSpec(options: PublicApiSpecOptions = {}): JsonObject {
    const version = options.version ?? packageJson.version

    return {
        openapi: "3.1.0",
        info: {
            title: "API do CRM",
            version,
            description: [
                "Endpoints públicos do Zaturno CRM autenticados por token, consumidos por terceiros.",
                "",
                "**API de entrada** — o sistema de uma empresa envia clientes, produtos, ofertas, estoque e histórico de compras ao CRM (regionais e filiais são cadastradas no CRM). `Authorization: Bearer crm_…`",
                "com um token gerado em Configurações › Fontes de dados da empresa, ou um token do sistema (`crm_sys_…`) que alcança várias empresas escolhidas",
                "(Administração › Integrações › API do CRM). A fonte da entidade, em cada empresa, precisa ser \"API de entrada\".",
                "",
                "**Webhook da Meta** — endereço cadastrado no Meta App para o canal WhatsApp (assinatura `X-Hub-Signature-256`).",
                "",
                "**MCP do Zaturno** — servidor MCP (Model Context Protocol) para agentes de IA, com o token pessoal (`ztn_…`) gerado em Meu perfil › Acesso por agentes (MCP).",
            ].join("\n"),
        },
        servers: [{ url: "/", description: "Mesmo host desta documentação" }],
        tags: [
            marketingSitesTag,
            { name: "API de entrada", description: "O sistema da empresa envia os dados dela ao CRM (fontes de dados por empresa)." },
            { name: "Webhook da Meta", description: "A Meta (WhatsApp Cloud API) avisa o CRM de mensagens recebidas, status de entrega, templates e conta." },
            { name: "MCP", description: "Ferramentas do CRM para agentes de IA, agindo como o dono do token pessoal." },
        ],
        paths: {
            ...marketingSitePaths,
            "/api/entrada/v1/{slug}/clientes": inboundOperation("clientes", "Cliente", "Envia clientes e contatos", [
                "Casa pelo `documento` (CNPJ/CPF): um cliente já cadastrado no CRM é adotado. `filial` = código da filial no CRM",
                "(obrigatória quando a empresa tem filiais). Vendedor pelo e-mail de um usuário do CRM. Contato: celular (WhatsApp) e/ou fixo.",
                "`campos`: campos personalizados preenchidos pela fonte, pela chave (lista em `GET /status`). Tipos: texto, número, moeda (reais),",
                "data (`AAAA-MM-DD` ou `DD/MM/AAAA`), sim/não (`true`/`false`), lista (texto da opção; opção nova entra na lista) e lista múltipla",
                "(array). Número e moeda: a partir de 0, sem notação científica; moeda até 999.999.999,99 (2 casas) e número até 999.999.999 —",
                "inteiro (`casasDecimais: \"inteiro\"` em `GET /status`) não aceita casas decimais; decimal e moeda arredondam a 2 casas.",
                "Omitido não mexe; `null` limpa. Chave desconhecida, campo preenchido pelas pessoas ou valor inválido: o cliente é ignorado com o motivo",
                "(ex.: \"Limite de crédito: informe um valor a partir de 0\").",
            ]),
            "/api/entrada/v1/{slug}/produtos": inboundOperation("produtos", "Produto", "Envia produtos", [
                "Chave: `sku` (único na empresa, gravado em maiúsculas). Envie `preco` e/ou `precos` (ao menos um).",
                "`precos`: preço por UF (`uf` = sigla, ou `\"*\"` = Todas as UFs, que vale onde a UF não tem preço próprio) a partir de `vigenteDesde`",
                "(`AAAA-MM-DD`, Brasília; omitido ou passado = hoje; futuro fica agendado). `valores` pela chave da condição de pagamento",
                "(`a_vista` obrigatória; chaves ativas em `GET /status`; nas demais, `null` ou chave omitida = sem preço). `a_vista` 0 = produto grátis",
                "(ativo ou inativo). Produto ativo (o padrão): nas demais condições, 0 ignora o produto com o motivo \"Informe um preço maior que R$ 0,00 ou deixe vazio\";",
                "produto inativo (`ativo: false`): 0 nas demais vale sem preço. Linha igual ao preço que já vale na UF naquele dia",
                "não muda nada (reenviar a tabela não cria histórico); a mesma UF e dia substitui. As ofertas aplicam o desconto sobre o `a_vista` da UF.",
                "`preco` (legado) = `a_vista` de Todas as UFs a partir de hoje; com os dois, `precos` é aplicado depois. Produto novo precisa do preço",
                "de Todas as UFs valendo hoje. `preco` 0 = grátis. Produto ativo que fica sem o `a_vista` de Todas as UFs valendo hoje é ignorado com o motivo",
                "\"Informe o preço do produto ativo (R$ 0,00 = grátis)\". `campos`: campos personalizados do produto pela chave (lista em `GET /status`, mesmos tipos e regras de valor dos clientes);",
                "omitido não mexe; `null` limpa. Ignorado com o motivo: condição inexistente ou arquivada, UF repetida no mesmo dia, campo ou valor inválido.",
                "Desativar = `ativo: false` (produto inativo não entra em novas ofertas nem em cotações). A imagem é enviada na tela do produto.",
            ]),
            "/api/entrada/v1/{slug}/ofertas": inboundOperation("ofertas", "Oferta", "Envia ofertas com os produtos e descontos", [
                "Chave: `codigo`. Os produtos vêm pelo `sku` (envie os produtos antes) com o desconto de cada um: `percentual` (0–100),",
                "`valor` (R$ abatidos do preço) ou `preco_fixo` (preço promocional). Os itens passam a ser os enviados; o mesmo produto mantém a",
                "identidade do item (cotações já feitas continuam válidas). `filiais` = `\"todas\"` ou os códigos das filiais no CRM.",
                "`vigencia.fim` nulo ou omitido = vigência indeterminada. Desativar = `ativa: false`.",
                "**Preço por UF e parcelado**: em vez de `desconto`, o item pode trazer `linhas` (uma por UF, `\"*\"` = Todas as UFs). Cada linha tem o `desconto` do à vista (omitido = o da",
                "tabela) e `condicoes` com o valor final de cada condição de pagamento além do à vista, pela chave (`\"6x\": 255`, parcela ou total conforme a condição; omitida =",
                "a da tabela). Na venda pela UF vale a linha dela ou, sem ela, a de `\"*\"`; sem nenhuma das duas o produto não está na oferta naquela UF. `desconto` no item equivale",
                "a uma linha `\"*\"` só com ele. Cada valor vale contra a tabela das UFs em que a linha vale, em toda a vigência.",
                "Preço final R$ 0,00 (desconto de 100%, desconto em R$ igual ao preço, `preco_fixo` 0 ou produto grátis) vale: o produto entra como brinde.",
                "Ignoradas: produto inexistente ou inativo, desconto maior que o preço, linha de UF sem filial da oferta,",
                "UF repetida no produto, condição inexistente ou arquivada, valor de condição maior que o da tabela, o mesmo produto em outra oferta",
                "ativa no mesmo período e filial e oferta divulgada por campanha em andamento.",
            ]),
            "/api/entrada/v1/{slug}/estoque": inboundOperation("estoque", "Estoque", "Envia o estoque por produto e filial", [
                "Um item por produto e filial: `produto` = SKU já cadastrado no CRM e `filial` = código da filial no CRM (envie os produtos antes).",
                "`disponivel` é obrigatório (a partir de 0). Opcionais: `reservado`, `emTransito` com a `previsaoChegada` (`AAAA-MM-DD`) e `estoqueMinimo`;",
                "omitido não mexe e `null` limpa. Cada saldo guarda a data e a hora da gravação (sem atualização há mais de 24 horas aparece como Desatualizado).",
                "Ignorados com o motivo: produto inexistente no CRM, filial inexistente ou inativa no CRM, o mesmo produto e filial repetidos no lote e dados inválidos.",
                "A fonte do estoque na empresa precisa ser \"API de entrada\" (sem fonte, a empresa não usa estoque: 409).",
            ]),
            "/api/entrada/v1/{slug}/historico-compras": inboundOperation("historicoCompras", "HistoricoCompras", "Envia o histórico de compras mensal por cliente, produto e filial", [
                "Um item por cliente, produto, filial e mês: `cliente` = CPF ou CNPJ de um cliente já cadastrado no CRM, `produto` = SKU já cadastrado,",
                "`filial` = código da filial no CRM, `mes` = `AAAA-MM` e `quantidade` = total comprado no mês, na unidade do produto (decimal aceito, maior que 0).",
                "`ultimaCompra` (opcional) = dia da compra mais recente do cliente naquele produto e mês, `AAAA-MM-DD`: precisa estar dentro de `mes` e não pode ser futuro.",
                "**Reenviar substitui o mês do cliente naquela filial**: o que estava gravado para o cliente, a filial e o mês (todos os produtos)",
                "é apagado e fica só o que veio no lote. Envie todos os produtos do cliente no mês na mesma chamada; clientes diferentes do mesmo",
                "mês podem ir em chamadas separadas. `atualizados` = linhas que já existiam no que foi substituído.",
                "O histórico alimenta a Demanda prevista da campanha e o filtro \"Compra de produtos\".",
                "Ignorados com o motivo: cliente, produto ou filial inexistentes no CRM, mês futuro, data da última compra fora do mês ou futura, a mesma combinação repetida no lote e dados inválidos.",
                "A fonte do histórico de compras na empresa precisa ser \"API de entrada\" (409).",
            ]),
            "/api/webhooks/meta": {
                get: {
                    operationId: "metaWebhookVerify",
                    tags: ["Webhook da Meta"],
                    summary: "Confirma o endereço do webhook (handshake)",
                    description: "A Meta chama ao cadastrar o webhook. Responde `hub.challenge` em texto puro quando `hub.verify_token` confere com o token de verificação da integração Meta (Administração › Integrações › Meta).",
                    security: [],
                    parameters: Object.entries((fromZod(metaWebhookVerifyQuerySchema).properties ?? {}) as Record<string, JsonObject>).map(([name, schema]) => ({ name, in: "query", required: true, schema, description: schema.description })),
                    responses: {
                        "200": { description: "Token confere: o corpo é o `hub.challenge`.", content: { "text/plain": { schema: { type: "string" }, example: "1158201444" } } },
                        "403": { description: "Token de verificação ausente, diferente ou não definido na integração." },
                    },
                },
                post: {
                    operationId: "metaWebhookEvents",
                    tags: ["Webhook da Meta"],
                    summary: "Recebe eventos da WhatsApp Cloud API",
                    description: [
                        "Mensagens recebidas (incluindo resposta de botão e de lista), status (`sent`, `delivered`, `read`, `failed`), eventos de template",
                        "(`message_template_status_update`, `message_template_quality_update`, `template_category_update`) e de conta/número.",
                        "A assinatura `X-Hub-Signature-256` (HMAC-SHA256 do corpo bruto) é conferida com o App Secret de cada cadastro cujo número",
                        "(`metadata.phone_number_id`) ou WABA (`entry[].id`) aparece no evento; nada é processado antes dela. Com assinatura válida a",
                        "resposta é sempre 200 na hora e o processamento segue depois da resposta (número não cadastrado é descartado e registrado no debug da integração). Reprocessar o mesmo evento não duplica nada.",
                    ].join(" "),
                    security: [{ [SECURITY_SCHEMES.metaSignature]: [] }],
                    requestBody: { required: true, content: jsonContent(ref("MetaWebhookBody"), metaWebhookBodySchema.meta()?.example) },
                    responses: {
                        "200": { description: "Assinatura válida: evento recebido (processado depois da resposta).", content: jsonContent(fromZod(metaWebhookResponseSchema), { received: true, outcome: "recebido" }) },
                        "401": { description: "Assinatura ausente, malformada ou inválida.", content: jsonContent(fromZod(metaWebhookResponseSchema), { received: false, outcome: "assinatura_invalida" }) },
                    },
                },
            },
            "/api/webhooks/meta-lead-ads": {
                get: {
                    operationId: "leadAdsWebhookVerify",
                    tags: ["Webhook da Meta"],
                    summary: "Confirma o endereço do webhook dos formulários (handshake)",
                    description: "A Meta chama ao cadastrar o webhook do objeto Página. Responde `hub.challenge` em texto puro quando `hub.verify_token` confere com o token de verificação dos formulários na integração Meta.",
                    security: [],
                    parameters: Object.entries((fromZod(leadAdsVerifyQuerySchema).properties ?? {}) as Record<string, JsonObject>).map(([name, schema]) => ({ name, in: "query", required: true, schema, description: schema.description })),
                    responses: {
                        "200": { description: "Token confere: o corpo é o `hub.challenge`.", content: { "text/plain": { schema: { type: "string" }, example: "1158201444" } } },
                        "403": { description: "Token de verificação ausente, diferente ou não definido na integração." },
                    },
                },
                post: {
                    operationId: "leadAdsWebhookEvents",
                    tags: ["Webhook da Meta"],
                    summary: "Recebe os envios dos formulários instantâneos (`leadgen`)",
                    description: [
                        "Objeto Página, campo `leadgen` (`value` = `LeadgenEvent`). A assinatura `X-Hub-Signature-256` do corpo bruto é conferida com o App Secret do aplicativo do Zaturno.",
                        "A resposta 200 só sai depois de guardar os envios; o lead é lido na Meta em seguida. Repetir a entrega não duplica nada.",
                        "Página ou formulário que nenhuma empresa ativou também recebe 200, sem revelar isso.",
                    ].join(" "),
                    security: [{ [SECURITY_SCHEMES.metaSignature]: [] }],
                    requestBody: { required: true, content: jsonContent(ref("LeadAdsWebhookBody"), leadAdsWebhookSchema.meta()?.example) },
                    responses: Object.fromEntries(
                        (
                            [
                                [200, "recebido", "Assinatura válida: envios guardados."],
                                [400, "corpo_invalido", "Assinatura válida, mas o corpo não é JSON."],
                                [401, "assinatura_invalida", "Assinatura ausente, malformada ou inválida."],
                                [413, "corpo_grande", "Corpo acima do limite."],
                                [503, "indisponivel", "Não foi possível guardar: a Meta deve entregar de novo."],
                            ] as const
                        ).map(([status, outcome, description]) => [String(status), { description, content: jsonContent(fromZod(leadAdsWebhookResponseSchema), { received: status === 200, outcome }) }]),
                    ),
                },
            },
            "/api/mcp": {
                post: {
                    operationId: "mcp",
                    tags: ["MCP"],
                    summary: "Servidor MCP (Streamable HTTP sem estado, respostas JSON)",
                    description: [
                        "JSON-RPC 2.0: `initialize`, `ping`, `notifications/*`, `tools/list` e `tools/call` (mensagem única ou lote).",
                        "Cada ferramenta espelha uma rota do CRM e age como o DONO do token: mesmas empresas, filiais, permissões, escopos e bloqueios",
                        "(termos pendentes, empresa pendente). A empresa entra pelo argumento `empresa` (slug); fora do acesso, a mesma 404 genérica.",
                        "`tools/list` mostra só o que o token (somente leitura e domínios) e a pessoa podem usar. Falha de uma ferramenta volta como",
                        "resultado com `isError: true` e o código (ex.: `FORBIDDEN`, `NOT_FOUND`, `TOKEN_SCOPE`, `RATE_LIMITED`). Limite: 120 chamadas de ferramenta por minuto por token.",
                        "Toda ação fica na auditoria como a pessoa, com a origem `mcp` e o token.",
                    ].join(" "),
                    security: [{ [SECURITY_SCHEMES.personalToken]: [] }],
                    requestBody: { required: true, content: jsonContent(fromZod(mcpJsonRpcRequestSchema), mcpJsonRpcRequestSchema.meta()?.example) },
                    responses: {
                        "200": {
                            description: "Resposta JSON-RPC (ou lista, num lote).",
                            content: jsonContent(fromZod(mcpJsonRpcResponseSchema), { jsonrpc: "2.0", id: 2, result: { content: [{ type: "text", text: "{ \"items\": [] }" }] } }),
                        },
                        "202": { description: "Só notificações: sem corpo." },
                        "400": { description: "JSON inválido.", content: jsonContent(fromZod(mcpJsonRpcResponseSchema), { jsonrpc: "2.0", id: null, error: { code: -32700, message: "JSON inválido" } }) },
                        "401": {
                            description: "Token ausente, inválido, ou dono inativo (cabeçalho `WWW-Authenticate: Bearer`).",
                            content: jsonContent(fromZod(mcpJsonRpcResponseSchema), { jsonrpc: "2.0", id: null, error: { code: -32001, message: "Token pessoal ausente ou inválido." } }),
                        },
                        "403": {
                            description: "Token revogado, expirado, ou o dono perdeu a permissão de usar tokens de agentes.",
                            content: jsonContent(fromZod(mcpJsonRpcResponseSchema), { jsonrpc: "2.0", id: null, error: { code: -32003, message: "Este token foi revogado." } }),
                        },
                    },
                },
            },
            "/api/entrada/v1/{slug}/status": {
                get: {
                    operationId: "entradaStatus",
                    tags: ["API de entrada"],
                    summary: "Confere o token",
                    description: "O que o token pode enviar, por entidade, se a fonte na empresa é a API de entrada, os campos personalizados que a fonte preenche (`campos` do cliente; número traz `casasDecimais`: `inteiro` ou `decimal`), os campos de produto (`camposProdutos`) e as condições de pagamento ativas (`condicoes`: chaves de `precos[].valores` dos produtos).",
                    security: [{ [SECURITY_SCHEMES.companyToken]: [] }],
                    parameters: [{ $ref: "#/components/parameters/Slug" }],
                    responses: {
                        "200": {
                            description: "Token válido.",
                            content: jsonContent({ type: "object" }, { success: true, data: { empresa: "acme", token: "crm_AbCdEfGh", entidades: [{ entidade: "clientes", permitida: true, recebePelaApi: true }], campos: [{ chave: "classe_abc", rotulo: "Classe ABC", tipo: "lista", opcoes: ["A", "B", "C"] }, { chave: "frota_propria", rotulo: "Frota própria", tipo: "numero", opcoes: [], casasDecimais: "inteiro" }], camposProdutos: [{ chave: "marca", rotulo: "Marca", tipo: "texto", opcoes: [] }], condicoes: [{ chave: "a_vista", rotulo: "À vista", parcelas: 1, valorInformado: "total" }, { chave: "2x", rotulo: "2x", parcelas: 2, valorInformado: "parcela" }] } }),
                        },
                        "401": errorResponse("Token ausente, inválido ou revogado.", "Token ausente, inválido ou revogado", "INVALID_TOKEN"),
                        "404": errorResponse("Empresa não encontrada para este token.", "Não encontrado"),
                    },
                },
            },
        },
        components: {
            securitySchemes: {
                [SECURITY_SCHEMES.siteCredential]: siteCredentialScheme,
                [SECURITY_SCHEMES.companyToken]: {
                    type: "http",
                    scheme: "bearer",
                    description:
                        "Token da API de entrada: o da empresa (`crm_…`, gerado em Configurações › Fontes de dados) ou um token do sistema (`crm_sys_…`, gerado em Administração › Integrações › API do CRM) que vale para as empresas escolhidas nele. A empresa é a do `{slug}`; fora das empresas do token, a mesma 404.",
                },
                [SECURITY_SCHEMES.personalToken]: {
                    type: "http",
                    scheme: "bearer",
                    description: "Token pessoal do MCP (`ztn_…`), gerado em Meu perfil › Acesso por agentes (MCP) por quem tem a permissão. Pode ser somente leitura e limitado a domínios; vale no máximo o que a pessoa pode.",
                },
                [SECURITY_SCHEMES.metaSignature]: {
                    type: "apiKey",
                    in: "header",
                    name: "X-Hub-Signature-256",
                    description: "`sha256=` + HMAC-SHA256 (hex) do corpo bruto com o App Secret do Meta App do número que recebeu.",
                },
            },
            parameters: {
                Slug: { name: "slug", in: "path", required: true, description: "Identificador da empresa no CRM, o da URL, sem barra (ex.: `acme`).", schema: { type: "string" }, example: "acme" },
            },
            schemas: {
                ...marketingSiteSchemas(fromZod),
                Cliente: fromZod(externalClientSchema),
                Produto: fromZod(externalProductSchema),
                Oferta: fromZod(externalOfferSchema),
                Estoque: fromZod(externalStockSchema),
                HistoricoCompras: fromZod(externalPurchaseSchema),
                MetaWebhookBody: fromZod(metaWebhookBodySchema),
                LeadAdsWebhookBody: fromZod(leadAdsWebhookSchema),
                LeadgenEvent: fromZod(leadgenValueSchema),
                InboundResultResponse: {
                    type: "object",
                    properties: {
                        success: { const: true },
                        data: {
                            type: "object",
                            properties: {
                                recebidos: { type: "integer" },
                                criados: { type: "integer" },
                                atualizados: {
                                    type: "integer",
                                    description: "Itens que já existiam. Em clientes, só os que tiveram algum campo alterado; os reenviados sem mudança não contam.",
                                },
                                ignorados: { type: "integer" },
                                detalhes: {
                                    type: "array",
                                    description: "Os primeiros itens ignorados (até 200), com a posição no lote.",
                                    items: { type: "object", properties: { indice: { type: "integer" }, codigo: { type: ["string", "null"] }, motivo: { type: "string" } }, required: ["indice", "motivo"] },
                                },
                            },
                            required: ["recebidos", "criados", "atualizados", "ignorados", "detalhes"],
                        },
                    },
                    required: ["success", "data"],
                },
                ApiError: {
                    type: "object",
                    properties: { success: { const: false }, error: { type: "string" }, code: { type: "string" }, details: {} },
                    required: ["success", "error"],
                },
            },
        },
    }
}
