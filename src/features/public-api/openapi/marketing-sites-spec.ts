import { captureSchema, consentProofSchema, diagnosticSchema, referenceSchema, serverSubmissionSchema, transferRedeemSchema, transferSchema, webRevokeSchema } from "@/features/marketing/sites/schemas"
import { SUBMISSION_RETENTION } from "@/features/marketing/sites/constants"
import type { z } from "zod"

/** Rotas públicas dos sites do Marketing (ZC-94) na especificação. Os corpos saem dos schemas Zod das rotas. */
type JsonObject = Record<string, unknown>

export const SITE_CREDENTIAL_SCHEME = "siteCredential"
export const siteCredentialScheme = {
    type: "http",
    scheme: "bearer",
    description: "Credencial privada do site (`zms_…`), gerada em Configurações › Marketing › Sites e formulários. Só envia formulários daquele site: use apenas no servidor, nunca no código da página.",
}

const TAG = "Sites e formulários"
export const marketingSitesTag = {
    name: TAG,
    description:
        "Recebe formulários dos sites da empresa. O navegador usa o script `/marketing/v1.js`, só a partir das origens autorizadas; o servidor do site usa a credencial privada. Os dois canais têm o mesmo processamento: repita o mesmo `submissaoId` nas retentativas e entre os canais.",
}

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` })
const json = (schema: JsonObject, example?: unknown) => ({ "application/json": { schema, ...(example ? { example } : {}) } })
const failure = (description: string, error: string, code?: string) => ({ description, content: json(ref("ApiError"), { success: false, error, ...(code ? { code } : {}) }) })

const parameters = (form: boolean) => [
    { $ref: "#/components/parameters/Slug" },
    { name: "siteId", in: "path", required: true, description: "Identificador público do site.", schema: { type: "string" }, example: "Qm9hVGFyZGU0MjEyMw" },
    ...(form ? [{ name: "formId", in: "path", required: true, description: "Identificador do formulário, definido no cadastro.", schema: { type: "string" }, example: "contato" }] : []),
]

const NOT_FOUND = failure("Empresa, site ou formulário não encontrado", "Não encontrado")
const RATE_LIMITED = { ...failure("Muitas chamadas; aguarde o `Retry-After`", "Muitas chamadas. Aguarde um minuto e tente de novo.", "RATE_LIMITED"), headers: { "Retry-After": { schema: { type: "integer" } } } }
const UNAVAILABLE = failure("Falha temporária: repita com o mesmo `submissaoId`", "Erro interno. Tente novamente.")
const INVALID = failure("Corpo inválido", "Dados inválidos", "VALIDATION_ERROR")
const TOO_LARGE = failure("Corpo acima de 64 KB", "Corpo acima do limite de 64 KB", "BODY_TOO_LARGE")
const ORIGIN = failure("Origem não autorizada no cadastro do site", "Origem não autorizada", "ORIGIN_NOT_ALLOWED")
const SESSION = failure("Sessão do script inválida ou vencida: leia `config` de novo", "Sessão do script inválida ou vencida", "SESSION_EXPIRED")
const CONFLICT = failure("Site ou formulário pausado, ou `submissaoId` já usado com outra pessoa", "Este identificador já foi usado em outro envio", "SUBMISSION_CONFLICT")
const RECEIPT = { description: "Recebido. A resposta é sempre a mesma: não informa se já existia contato, cliente ou oportunidade.", content: json(ref("MarketingRecibo"), { success: true, data: { recebido: true } }) }

const FIELDS = { nome: "Maria Souza", celular: "(45) 99988-7766", email: "maria@exemplo.com.br" }
const VISIT = { id: "6f1c0f4b7a2e4d5c", em: "2026-12-20T13:05:00.000Z", pagina: "/oferta", utm: { source: "google", medium: "cpc", campaign: "verao", id: "123456789" }, cliques: { gclid: "exemplo-gclid" } }
const TRANSFER_CODE = "4f1d0c7be2a94c0f8d3b5a6e7f8091a2"
const CONSENT = { atribuicao: true, compartilhamento: false, textos: { atribuicao: 2 }, referencia: "cmp-registro-000123" }

const SHARED = { atribuicao: true, compartilhamento: true, textos: { atribuicao: 2, compartilhamento: 1 }, referencia: "cmp-registro-000123" }
const SIGNALS = { em: "2026-12-20T13:09:41.000Z", pagina: "https://www.empresa.com.br/oferta", navegador: "Mozilla/5.0 (Linux; Android 14)", fbp: "fb.1.1766235900000.1234567890", pixel: { id: "123456789012345", evento: "Lead" } }
const SIGNALS_HELP =
    "`sinais` é opcional e só vale com `compartilhamento` autorizado: sem ele, é descartado. São dados do visitante: `navegador` é o User-Agent dele, nunca o do seu servidor, e nenhum IP é aceito. `em` é quando o site aceitou o formulário; sem ele, vale o recebimento. `pixel` informa o Pixel e o evento que mediram este envio com o `submissaoId` como `eventID`: precisam ser os do vínculo da Meta Ads, senão o envio à Meta é bloqueado para não contar duas vezes."

const body = (schema: string, example: unknown) => ({ required: true, content: json(ref(schema), example) })
const browser = (summary: string, description: string) => ({ tags: [TAG], summary, description: `${description}\n\nChamada pelo navegador: exige o cabeçalho \`Origin\` de uma origem autorizada.`, security: [] })

export const marketingSitePaths: Record<string, JsonObject> = {
    "/api/entrada/v1/{slug}/marketing/sites/{siteId}/config": {
        get: {
            ...browser("Configuração do script", "Formulários ativos, botões de WhatsApp que podem identificar a conversa (`whatsapp`), textos vigentes, se a origem pode ser guardada e a sessão temporária das demais chamadas."),
            parameters: [...parameters(false), { name: "manifestacao", in: "query", required: false, description: "Manifestação guardada no navegador; a resposta diz se foi revogada.", schema: { type: "string" } }, { name: "renovacao", in: "query", required: false, description: "Presente quando o script só renova a sessão: não conta como nova comunicação do site.", schema: { type: "string" } }],
            responses: { "200": { description: "Configuração", content: json({ type: "object", properties: { success: { const: true }, data: { type: "object" } } }) }, "403": ORIGIN, "404": NOT_FOUND, "429": RATE_LIMITED },
        },
    },
    "/api/entrada/v1/{slug}/marketing/sites/{siteId}/diagnostico": {
        post: {
            ...browser("Problema de instalação", "Categorias fixas, sem dado do visitante. Informe `formulario` quando o problema é de um formulário. `botoes` avisa quais botões de WhatsApp o script encontrou."),
            parameters: parameters(false),
            requestBody: body("MarketingDiagnostico", { sessao: "sessao-devolvida-por-config", problemas: ["campo_nao_encontrado"], formulario: "contato" }),
            responses: { "202": RECEIPT, "400": INVALID, "401": SESSION, "403": ORIGIN, "404": NOT_FOUND, "413": TOO_LARGE, "429": RATE_LIMITED },
        },
    },
    "/api/entrada/v1/{slug}/marketing/sites/{siteId}/consentimento": {
        post: {
            ...browser("Registrar a manifestação do visitante", "Valida as finalidades e a versão do texto e devolve um comprovante assinado, com as `finalidades` que ele cobre. Sem autorização de atribuição, ou com o Marketing desligado, `comprovante` vem nulo e nada deve ser capturado."),
            parameters: parameters(false),
            requestBody: body("MarketingConsentimento", { sessao: "sessao-devolvida-por-config", ...CONSENT }),
            responses: {
                "200": { description: "Comprovante", content: json({ type: "object" }, { success: true, data: { comprovante: "comprovante-assinado", manifestacaoId: "b3BhY28", manifestadaEm: "2026-12-20T13:04:58.000Z", finalidades: { atribuicao: true, compartilhamento: false } } }) },
                "400": INVALID, "401": SESSION, "403": ORIGIN, "404": NOT_FOUND, "413": TOO_LARGE, "422": failure("Versão do texto desconhecida", "Informe a versão do texto apresentado", "CONSENT_TEXT_UNKNOWN"), "429": RATE_LIMITED,
            },
        },
    },
    "/api/entrada/v1/{slug}/marketing/sites/{siteId}/consentimento/revogar": {
        post: {
            tags: [TAG],
            summary: "Revogar a autorização",
            description: `Pelo \`comprovante\` guardado no navegador ou, com a credencial privada, pelo \`submissaoId\` do envio (até ${SUBMISSION_RETENTION.identidadeDias} dias). Vale na hora, inclusive para envios ainda na fila. Telefone nunca é aceito para revogar.`,
            security: [{}, { [SITE_CREDENTIAL_SCHEME]: [] }],
            parameters: parameters(false),
            requestBody: body("MarketingRevogacao", { comprovante: "comprovante-assinado" }),
            responses: { "202": RECEIPT, "400": INVALID, "401": failure("Credencial inválida", "Credencial ausente, inválida ou revogada", "INVALID_CREDENTIAL"), "403": ORIGIN, "404": NOT_FOUND, "413": TOO_LARGE, "422": failure("Comprovante inválido", "Comprovante inválido", "INVALID_PROOF"), "429": RATE_LIMITED },
        },
    },
    "/api/entrada/v1/{slug}/marketing/sites/{siteId}/transferencia": {
        post: {
            ...browser("Levar a origem a outro endereço do site", "Guarda a origem autorizada, cifrada, por 5 minutos. O script leva ao destino só o código aleatório; o destino precisa estar entre os endereços autorizados do mesmo site."),
            parameters: parameters(false),
            requestBody: body("MarketingTransferencia", { sessao: "sessao-devolvida-por-config", codigo: TRANSFER_CODE, destino: "https://contato.empresa.com.br", expiraEm: "2027-03-20T13:04:58.000Z", atribuicao: { comprovante: "comprovante-assinado", visitas: [VISIT] } }),
            responses: { "202": RECEIPT, "400": INVALID, "401": SESSION, "403": ORIGIN, "404": NOT_FOUND, "413": TOO_LARGE, "422": failure("Destino fora dos endereços autorizados", "Destino não autorizado neste site", "TRANSFER_DESTINATION"), "429": RATE_LIMITED },
        },
    },
    "/api/entrada/v1/{slug}/marketing/sites/{siteId}/transferencia/resgatar": {
        post: {
            ...browser("Receber a origem levada pelo código", "Só no endereço de destino e com o comprovante emitido nele, com as mesmas finalidades e textos da saída. O código fica preso à primeira autorização que o usa: ela pode repetir a chamada até enviar `aplicada: true`, que o encerra. `origem` nula com `encerrada: false` indica que o código ainda não chegou: repita até 5 minutos. Com `encerrada: true`, não repita."),
            parameters: parameters(false),
            requestBody: body("MarketingTransferenciaResgate", { sessao: "sessao-devolvida-por-config", codigo: TRANSFER_CODE, comprovante: "comprovante-obtido-no-destino" }),
            responses: {
                "200": { description: "Origem", content: json({ type: "object" }, { success: true, data: { origem: { comprovante: "comprovante-assinado", manifestacaoId: "b3BhY28", manifestadaEm: "2026-12-20T13:04:58.000Z", expiraEm: "2027-03-20T13:04:58.000Z", textos: { atribuicao: 2 }, visitas: [VISIT] }, encerrada: true } }) },
                "400": INVALID, "401": SESSION, "403": ORIGIN, "404": NOT_FOUND, "413": TOO_LARGE, "429": RATE_LIMITED,
            },
        },
    },
    "/api/entrada/v1/{slug}/marketing/sites/{siteId}/whatsapp/referencias": {
        post: {
            ...browser("Referência para a mensagem do WhatsApp", "Emite o código que o script acrescenta à mensagem inicial (`Ref: ZT-XXXXXXXXXX`, sozinha na linha) para ligar a conversa à visita autorizada. Vale até 24 horas, para uma mensagem, no número do botão. Exige autorização de atribuição dada no endereço que chama e ao menos uma visita de campanha; `outrosComprovantes` só cobre visitas trazidas por uma travessia concluída neste endereço, com as mesmas finalidades; sem ela, contam só as visitas posteriores à autorização daqui. Sem isso, com o botão pausado ou com o número indisponível, `referencia` vem nula e o link deve seguir como está. Repetir a `solicitacao` devolve a mesma referência. Não há rota para consultar ou usar um código."),
            parameters: parameters(false),
            requestBody: body("MarketingReferenciaWhatsApp", { sessao: "sessao-devolvida-por-config", botao: "orcamento", solicitacao: "0d9f2f0e4d6b4f0f9a51", atribuicao: { comprovante: "comprovante-assinado", visitas: [VISIT] } }),
            responses: {
                "200": { description: "Referência, ou nulo quando não há o que identificar", content: json(ref("MarketingReferenciaEmitida"), { success: true, data: { referencia: "A7K2M9PX4Q", expiraEm: "2026-12-21T13:06:00.000Z" } }) },
                "400": INVALID, "401": SESSION, "403": ORIGIN, "404": failure("Empresa, site ou botão não encontrado", "Botão não encontrado neste site", "BUTTON_NOT_FOUND"), "409": failure("`solicitacao` já usada com outro botão ou outra visita", "Este identificador já foi usado em outra solicitação", "REFERENCE_CONFLICT"), "413": TOO_LARGE, "429": RATE_LIMITED, "500": UNAVAILABLE,
            },
        },
    },
    "/api/entrada/v1/{slug}/marketing/sites/{siteId}/formularios/{formId}/captura": {
        post: {
            ...browser("Envio confirmado pelo navegador", "Use só depois de o site aceitar o formulário. Aceita apenas os campos suportados. Para acrescentar a origem a um envio já aceito, em até 30 minutos, repita o `submissaoId` com o `complemento` recebido no lugar de `campos`.\n\n" + SIGNALS_HELP),
            parameters: parameters(true),
            requestBody: body("MarketingCaptura", { sessao: "sessao-devolvida-por-config", submissaoId: "0d9f2f0e4d6b4f0f9a51", campos: FIELDS, atribuicao: { comprovante: "comprovante-assinado", visitas: [VISIT], sinais: SIGNALS } }),
            responses: {
                "202": { ...RECEIPT, content: json(ref("MarketingRecibo"), { success: true, data: { recebido: true, complemento: "recibo-assinado" } }) },
                "422": failure("Recibo inválido ou vencido", "Recibo inválido ou vencido", "INVALID_COMPLETION"),
                "400": INVALID, "401": SESSION, "403": ORIGIN, "404": NOT_FOUND, "409": CONFLICT, "413": TOO_LARGE, "429": RATE_LIMITED, "500": UNAVAILABLE,
            },
        },
    },
    "/api/entrada/v1/{slug}/marketing/sites/{siteId}/formularios/{formId}/submissoes": {
        post: {
            tags: [TAG],
            summary: "Enviar formulário pelo servidor do site",
            description:
                "Modalidade indicada quando é preciso comprovar a origem do envio. Repasse em `atribuicao` o campo oculto `zaturno_atribuicao` como veio do formulário, ou informe `consentimento` e `visitas` quando o seu servidor guarda a prova. Sem consentimento, o envio comercial é aceito e a origem não é guardada. Filial, responsável e oportunidade nunca são aceitos no corpo.\n\nO campo oculto já leva os `sinais`; com `consentimento`, informe-os ao lado de `visitas`. " + SIGNALS_HELP,
            security: [{ [SITE_CREDENTIAL_SCHEME]: [] }],
            parameters: parameters(true),
            requestBody: body("MarketingSubmissao", { submissaoId: "0d9f2f0e4d6b4f0f9a51", campos: FIELDS, consentimento: { ...SHARED, manifestadaEm: "2026-12-20T13:04:58.000Z" }, visitas: [VISIT], sinais: SIGNALS }),
            responses: { "202": RECEIPT, "400": INVALID, "401": failure("Credencial ausente, inválida ou revogada", "Credencial ausente, inválida ou revogada", "INVALID_CREDENTIAL"), "404": NOT_FOUND, "409": CONFLICT, "413": TOO_LARGE, "422": failure("Manifestação inválida", "Informe a versão do texto apresentado", "CONSENT_TEXT_UNKNOWN"), "429": RATE_LIMITED, "500": UNAVAILABLE },
        },
    },
}

export const marketingSiteSchemas = (fromZod: (schema: z.ZodType) => JsonObject): Record<string, JsonObject> => ({
    MarketingDiagnostico: fromZod(diagnosticSchema),
    MarketingConsentimento: fromZod(consentProofSchema),
    MarketingRevogacao: fromZod(webRevokeSchema),
    MarketingTransferencia: fromZod(transferSchema),
    MarketingTransferenciaResgate: fromZod(transferRedeemSchema),
    MarketingReferenciaWhatsApp: fromZod(referenceSchema),
    MarketingReferenciaEmitida: {
        type: "object",
        properties: { success: { const: true }, data: { type: "object", properties: { referencia: { type: ["string", "null"] }, expiraEm: { type: ["string", "null"], format: "date-time" } }, required: ["referencia", "expiraEm"] } },
        required: ["success", "data"],
    },
    MarketingCaptura: fromZod(captureSchema),
    MarketingSubmissao: fromZod(serverSubmissionSchema),
    MarketingRecibo: { type: "object", properties: { success: { const: true }, data: { type: "object", properties: { recebido: { const: true }, complemento: { type: "string", description: "Só no envio pelo navegador: recibo para acrescentar a origem depois" } }, required: ["recebido"] } }, required: ["success", "data"] },
})
