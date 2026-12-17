import { z } from "zod"
import type { MCPClient } from "@ai-sdk/mcp"
import type { AuthContext } from "@/lib/auth/context"
import { buildCompanyContext } from "@/lib/auth/context"
import { findActiveCompanyBySlug, getAuthContext } from "@/lib/auth/server"
import { AuthorizationError } from "@/lib/auth/errors"
import { runWithAgentPrincipal, type AssistantPrincipal } from "@/lib/auth/token-principal-store"
import { loggerFor } from "@/lib/logger"
import { MCP_TOOLS } from "@/features/mcp/tools"
import type { McpToolDef } from "@/features/mcp/tools/define"
import { companyInputShape, errorOutcome, executeTool, personCanUse } from "@/features/mcp/server/tool-executor"
import type { AssistantFeatureSettings } from "@/features/ai/schemas"
import type { IAssistantMcpServer } from "@/lib/db/models/Assistant"
import { ASSISTANT_MEMORY_WRITES_PER_TURN, ASSISTANT_TOOL_OUTPUT_MAX } from "../constants"
import { stepLabelOf } from "../friendly"
import type { AssistantFileRef } from "../types"
import { cleanMcpInputSchema, mcpToolConfirms, mcpToolName, mcpToolRisk } from "../mcp"
import { skillWindow } from "../skills"
import { toolConfirms, type AssistantToolRisk } from "../tool-tree"
import { ASSISTANT_OWN_TOOLS } from "./tool-catalog"
import { connectMcp, headersOf, mcpServersFor } from "./mcp"
import { readTurnMemory, rememberAboutUser, searchTurnMemories } from "./memory"
import { enabledSkills } from "./skills"

/**
 * Ferramentas de UM turno do Agente Assistente (ZC-20), com a política em TODOS os caminhos de execução:
 *
 * - CRM: `MCP_TOOLS` (fonte única com o MCP da ZC-19) que o PERFIL de quem conversa permite (`personCanUse`, com o
 *   perfil da empresa aberta quando houver) e que o administrador não desligou. Cada chamada roda dentro do principal
 *   `assistente` (auditoria `origem.canal = "assistente"` + sessão + ferramenta) pelo MESMO `executeTool` do MCP,
 *   que chama a rota espelhada — a rota revalida tudo (404 da empresa, termos, 403, escopo).
 * - Memórias (só o canal da pessoa para gravar), skills ligadas e MCPs externos liberados para algum perfil dela.
 *
 * Nenhuma ferramenta decide ações pendentes nem altera a configuração do assistente.
 */

const log = loggerFor({ module: "assistant" })

export interface TurnIdentity {
    userId: string
    authId: string
    sessionId: string
    displayName: string
    /** Empresa aberta no navegador (slug já resolvido no servidor) ou `null` fora de um CRM. */
    companySlug: string | null
    companyId: string | null
}

export interface ToolRunResult {
    ok: boolean
    /** Texto para o modelo (resultado ou `CÓDIGO: mensagem`). */
    text: string
    code: string | null
    /** Arquivo entregue pela ferramenta (relatório em PDF ou planilha): vira cartão no chat, sem URL no texto do modelo. */
    arquivo?: AssistantFileRef | null
}

/** Ferramenta do turno: metadados + execução já com a política (perfil, desligadas, empresa). */
export interface TurnTool {
    name: string
    /** Título humano da ferramenta (cartão de confirmação). */
    title: string
    label: string
    group: string
    risk: AssistantToolRisk
    description: string
    confirms: boolean
    /**
     * Esquema exposto ao modelo (sem `confirmar`: a confirmação é o botão do chat). Nas ferramentas do CRM é um getter
     * memoizado: o Zod só é montado quando a ferramenta vai ao provedor (ZC-88).
     */
    modelInput: z.ZodType | { jsonSchema: Record<string, unknown> }
    /**
     * Chave do JSON Schema convertido no cache do processo (`cachedSchema`): muda sempre que o schema pode mudar.
     * Sem chave, a conversão é feita a cada turno.
     */
    schemaKey?: string
    /** Uma linha sobre o que faz (busca sob demanda); sem ela, a primeira frase da descrição. */
    summary?: string
    /** Domínio na busca sob demanda (padrão: `group`); as de MCP externo usam `mcp:<slug>`. */
    domain?: string
    /**
     * Descrição inteira para o índice da busca sob demanda, quando `description` (enviada ao modelo) é cortada — as de
     * MCP externo guardam até 4.000 caracteres sincronizados e mandam só 1.000 ao modelo. Nunca volta ao modelo.
     */
    searchDescription?: string
    /** Campos da entrada que são segredo: nunca vão para o passo gravado nem para o resumo da confirmação. */
    segredos?: readonly string[]
    run: (input: Record<string, unknown>) => Promise<ToolRunResult>
}

export const principalOf = (identity: TurnIdentity, ferramenta?: string): AssistantPrincipal => ({
    canal: "assistente",
    authId: identity.authId,
    userId: identity.userId,
    sessaoId: identity.sessionId,
    ...(ferramenta ? { ferramenta } : {}),
})

/** Perfil efetivo para a lista do turno: o da empresa aberta (ZC-17) ou o global. Sem acesso → 404 genérica. */
export async function scopedAuthFor(auth: AuthContext, companySlug: string | null): Promise<AuthContext> {
    if (!companySlug) return auth
    const company = await findActiveCompanyBySlug(companySlug)
    const ctx = company ? buildCompanyContext(auth, company) : null
    if (!ctx) throw new AuthorizationError(404)
    return ctx.auth
}

const clip = (text: string) => (text.length > ASSISTANT_TOOL_OUTPUT_MAX ? `${text.slice(0, ASSISTANT_TOOL_OUTPUT_MAX)}\n[resultado cortado: peça menos itens ou um item por id]` : text)
const textOf = (result: { content?: unknown[] }) =>
    (result.content ?? [])
        .map((item) => (item && typeof item === "object" && (item as { type?: unknown }).type === "text" ? String((item as { text?: unknown }).text ?? "") : ""))
        .join("\n")

/** Envelope genérico de arquivo gerado por uma ferramenta: `data.arquivo` com id, nome, tamanho e páginas. */
interface ToolFileEnvelope {
    arquivo?: { id?: unknown; nome?: unknown; tamanho?: unknown; paginas?: unknown }
}

/** Cartão de arquivo a partir do payload da rota (sem chave do storage nem URL assinada). */
export function attachmentOf(data: unknown, empresa: string | null): AssistantFileRef | null {
    if (!data || typeof data !== "object") return null
    const arquivo = (data as ToolFileEnvelope).arquivo
    if (!arquivo || typeof arquivo.id !== "string" || typeof arquivo.nome !== "string") return null
    return { id: arquivo.id, nome: arquivo.nome, tamanho: typeof arquivo.tamanho === "number" ? arquivo.tamanho : 0, paginas: typeof arquivo.paginas === "number" ? arquivo.paginas : null, empresa }
}

/** Texto enviado ao modelo quando há arquivo: o cartão já aparece na conversa, então sem URL nem caminho. */
function attachmentText(data: unknown, arquivo: AssistantFileRef): string {
    const rest = { ...(data as Record<string, unknown>), arquivo: { id: arquivo.id, nome: arquivo.nome, tamanho: arquivo.tamanho, paginas: arquivo.paginas } }
    return `${clip(JSON.stringify(rest, null, 2))}\n\nO arquivo já aparece para a pessoa como cartão na conversa, com o botão de baixar. Não escreva link, URL nem caminho do arquivo; só comente o conteúdo.`
}

/** Executa uma ferramenta do CRM como a pessoa (fonte única: `executeTool` do MCP). */
export async function runAppTool(tool: McpToolDef, input: Record<string, unknown>, identity: TurnIdentity): Promise<ToolRunResult> {
    return runWithAgentPrincipal(principalOf(identity, tool.name), async () => {
        try {
            // Perfil relido: desativar a pessoa ou tirar a permissão no meio da conversa vale na hora.
            const auth = await getAuthContext()
            const scoped = await scopedAuthFor(auth, identity.companySlug).catch(() => auth)
            if (!personCanUse(tool, scoped)) return { ok: false, code: "FORBIDDEN", text: "FORBIDDEN: o perfil desta pessoa não permite esta ação." }
            // Destrutiva só chega aqui confirmada pela pessoa no chat: a confirmação dela não é desligável (`toolConfirms`).
            const args = tool.risco === "destructive" ? { ...input, confirmar: true } : input
            const outcome = await executeTool(tool, args, auth, { defaultCompanySlug: identity.companySlug, headers: { "user-agent": "zaturno-assistente" } })
            const arquivo = outcome.ok ? attachmentOf(outcome.data, outcome.slug ?? identity.companySlug) : null
            return {
                ok: outcome.ok,
                code: outcome.ok ? null : (outcome.code ?? (outcome.status ? `HTTP_${outcome.status}` : "ERRO")),
                text: arquivo ? attachmentText(outcome.data, arquivo) : clip(textOf(outcome.result)),
                ...(arquivo ? { arquivo } : {}),
            }
        } catch (error) {
            try {
                const outcome = errorOutcome(error)
                return { ok: false, code: outcome.code ?? "ERRO", text: textOf(outcome.result) }
            } catch {
                log.error({ err: error, ferramenta: tool.name, sessionId: identity.sessionId }, "[assistant] falha inesperada em ferramenta")
                return { ok: false, code: "INTERNAL", text: "INTERNAL: erro interno ao executar a ferramenta." }
            }
        }
    })
}

/** Zod da entrada exposta ao modelo, montado uma vez por processo e só quando pedido (ZC-88). */
const appInputs = new WeakMap<McpToolDef, z.ZodType>()
export function appModelInput(tool: McpToolDef): z.ZodType {
    let input = appInputs.get(tool)
    if (!input) {
        input = z.object({ ...tool.input.shape, ...companyInputShape(tool) })
        appInputs.set(tool, input)
    }
    return input
}

function appTurnTool(tool: McpToolDef, identity: TurnIdentity, overrides: Readonly<Record<string, boolean>>): TurnTool {
    const risk = tool.risco
    return {
        name: tool.name,
        title: tool.title,
        label: stepLabelOf({ name: tool.name, group: tool.dominio, risk }),
        group: tool.dominio,
        risk,
        description: tool.description,
        confirms: toolConfirms({ name: tool.name, risk }, overrides),
        get modelInput() {
            return appModelInput(tool)
        },
        schemaKey: `app:${tool.name}`,
        ...(tool.segredos?.length ? { segredos: tool.segredos } : {}),
        run: (input) => runAppTool(tool, input, identity),
    }
}

/** Ferramentas do CRM do turno: permitidas pelo perfil e não desligadas pelo administrador. */
export function appToolsFor(auth: AuthContext, settings: Pick<AssistantFeatureSettings, "disabledTools" | "confirmationOverrides">, identity: TurnIdentity): TurnTool[] {
    const disabled = new Set(settings.disabledTools)
    return MCP_TOOLS.filter((tool) => !disabled.has(tool.name) && personCanUse(tool, auth)).map((tool) => appTurnTool(tool, identity, settings.confirmationOverrides))
}

const ownMeta = (name: string) => ASSISTANT_OWN_TOOLS.find((tool) => tool.name === name)!

export function ownTool(name: string, overrides: Readonly<Record<string, boolean>>, modelInput: z.ZodType, run: TurnTool["run"]): TurnTool {
    const meta = ownMeta(name)
    return { name, title: meta.title, label: stepLabelOf({ name, group: meta.group, risk: meta.risk }), group: meta.group, risk: meta.risk, description: meta.description, confirms: toolConfirms(meta, overrides), modelInput, schemaKey: `own:${name}`, run }
}

export const json = (value: unknown): ToolRunResult => ({ ok: true, code: null, text: clip(JSON.stringify(value ?? null)) })
export const fail = (code: string, message: string): ToolRunResult => ({ ok: false, code, text: `${code}: ${message}` })

/** Memórias do turno: consultar e ler no escopo (global + pessoa + empresa aberta); lembrar só no canal da pessoa. */
export function memoryToolsFor(settings: Pick<AssistantFeatureSettings, "disabledTools" | "confirmationOverrides">, identity: TurnIdentity): TurnTool[] {
    const turn = { userId: identity.userId, companyId: identity.companyId, displayName: identity.displayName, sessionId: identity.sessionId }
    let writes = 0
    const guarded = async (run: () => Promise<ToolRunResult>) => {
        try {
            return await run()
        } catch (error) {
            log.warn({ err: error instanceof Error ? error.message : error, sessionId: identity.sessionId }, "[assistant] ferramenta de memória falhou")
            return fail("MEMORY_UNAVAILABLE", "as memórias estão indisponíveis agora.")
        }
    }
    const tools = [
        ownTool("memorias_consultar", settings.confirmationOverrides, z.object({ consulta: z.string().trim().min(2).max(300).describe("O que procurar nas memórias") }), (input) =>
            guarded(async () => json(await searchTurnMemories(turn, String(input.consulta ?? "")))),
        ),
        ownTool("memoria_ler", settings.confirmationOverrides, z.object({ id: z.string().trim().min(3).max(80).describe("Id da memória (m_…)") }), (input) =>
            guarded(async () => {
                const memory = await readTurnMemory(turn, String(input.id ?? ""))
                return memory ? json(memory) : fail("NOT_FOUND", "memória não encontrada.")
            }),
        ),
        ownTool(
            "memoria_lembrar",
            settings.confirmationOverrides,
            z.object({ texto: z.string().trim().min(5).max(1000).describe("Preferência ou fato útil sobre a pessoa, em uma ou duas frases, sem dados sensíveis") }),
            (input) =>
                guarded(async () => {
                    if (writes >= ASSISTANT_MEMORY_WRITES_PER_TURN) return fail("MEMORY_LIMIT", `no máximo ${ASSISTANT_MEMORY_WRITES_PER_TURN} memórias por resposta.`)
                    writes++
                    return json(await rememberAboutUser(turn, String(input.texto ?? "")))
                }),
        ),
    ]
    const disabled = new Set(settings.disabledTools)
    return tools.filter((tool) => !disabled.has(tool.name))
}

/** Skills ligadas no início do turno. */
export async function skillToolsFor(settings: Pick<AssistantFeatureSettings, "disabledTools" | "confirmationOverrides">): Promise<{ catalog: { name: string; description: string }[]; tools: TurnTool[] }> {
    const skills = await enabledSkills().catch(() => [])
    if (skills.length === 0) return { catalog: [], tools: [] }
    const byName = new Map(skills.map((skill) => [skill.name, skill]))
    const window = z.object({ startLine: z.number().int().min(1).optional(), maxLines: z.number().int().min(1).max(400).optional() })
    const tools = [
        ownTool("skill_carregar", settings.confirmationOverrides, window.extend({ nome: z.string().trim().min(1).max(64).describe("Nome exato da skill") }), async (input) => {
            const skill = byName.get(String(input.nome ?? ""))
            if (!skill) return fail("NOT_FOUND", "skill não encontrada ou desligada.")
            return json({ nome: skill.name, arquivos: skill.files.map((file) => file.path), ...skillWindow(skill.body, Number(input.startLine ?? 1), Number(input.maxLines ?? 400)) })
        }),
        ownTool("skill_ler_arquivo", settings.confirmationOverrides, window.extend({ nome: z.string().trim().min(1).max(64), caminho: z.string().trim().min(1).max(200) }), async (input) => {
            const file = byName.get(String(input.nome ?? ""))?.files.find((item) => item.path === input.caminho)
            if (!file) return fail("NOT_FOUND", "arquivo não encontrado na skill.")
            return json(skillWindow(file.content, Number(input.startLine ?? 1), Number(input.maxLines ?? 400)))
        }),
    ]
    const disabled = new Set(settings.disabledTools)
    return { catalog: skills.map((skill) => ({ name: skill.name, description: skill.description })), tools: tools.filter((tool) => !disabled.has(tool.name)) }
}

/** Chama uma ferramenta de MCP externo (conexão aberta no turno ou uma nova, na execução confirmada). */
export async function callMcpTool(server: IAssistantMcpServer, original: string, input: Record<string, unknown>, client?: MCPClient | null, signal?: AbortSignal): Promise<ToolRunResult> {
    let own: MCPClient | null = null
    try {
        const api = client ?? (own = await connectMcp({ transport: server.transport, url: server.url, headers: headersOf(server) }))
        const result = await api.callTool({ name: original, arguments: input, options: { timeout: 120_000, ...(signal ? { signal } : {}) } })
        const text = clip(textOf(result as { content?: unknown[] }))
        return (result as { isError?: boolean }).isError ? { ok: false, code: "MCP_ERROR", text: `MCP_ERROR: ${text}` } : { ok: true, code: null, text }
    } catch (error) {
        log.warn({ server: server.slug, tool: original, err: error instanceof Error ? error.message : error }, "[assistant] ferramenta de MCP externo falhou")
        return fail("MCP_UNAVAILABLE", `o serviço ${server.name} está indisponível no momento.`)
    } finally {
        await own?.close().catch(() => undefined)
    }
}

export interface McpTurn {
    tools: TurnTool[]
    /** Ferramenta do modelo → servidor e nome original (para a execução confirmada). */
    origins: Map<string, { server: IAssistantMcpServer; original: string }>
    /** Servidores que entraram no turno (catálogo de domínios do modo sob demanda). */
    servers: IAssistantMcpServer[]
    /** Conexões abertas no turno (métrica: no modo sob demanda, só as dos servidores realmente usados). */
    connections: () => number
    close: () => Promise<void>
}

export interface McpTurnOptions {
    /**
     * `true` (modo `full`, como antes da ZC-88): conecta em todos no início do turno e deixa de fora o servidor que
     * falhar. `false` (modo `dynamic`): as ferramentas vêm da lista sincronizada no banco (`server.tools`) e a conexão
     * só abre na primeira chamada a uma ferramenta daquele servidor (uma por servidor no turno).
     */
    eager: boolean
    /** Cancelamento do turno ("Parar" ou teto): repassado à conexão e à chamada sob demanda. */
    signal?: AbortSignal
}

const INTERRUPTED = () => fail("INTERRUPTED", "a resposta foi interrompida antes de usar o serviço.")

const mcpDomainOf = (server: Pick<IAssistantMcpServer, "slug">) => `mcp:${server.slug}`

function mcpTurnTools(server: IAssistantMcpServer, call: (original: string, input: Record<string, unknown>) => Promise<ToolRunResult>): { name: string; original: string; tool: TurnTool }[] {
    const synced = server.toolsSyncedAt ? new Date(server.toolsSyncedAt).getTime() : 0
    return (server.tools ?? []).map((info) => {
        const name = mcpToolName(server.slug, info.name)
        const risk = mcpToolRisk(info.annotations)
        return {
            name,
            original: info.name,
            tool: {
                name,
                title: `${info.title || info.name} (${server.name})`,
                label: stepLabelOf({ name, group: "mcp", risk }),
                group: "mcp",
                domain: mcpDomainOf(server),
                risk,
                description: `[${server.name}] ${info.description || info.title}`.slice(0, 1000),
                searchDescription: info.description || info.title,
                confirms: mcpToolConfirms(info, server.confirmations ?? {}),
                modelInput: { jsonSchema: cleanMcpInputSchema(info.inputSchema) },
                schemaKey: `mcp:${String(server._id)}:${synced}:${info.name}`,
                run: (input) => call(info.name, input),
            },
        }
    })
}

/** MCPs externos liberados para algum perfil da pessoa; falha de um vira só log (ou `MCP_UNAVAILABLE` na chamada). */
export async function mcpToolsFor(roleIds: readonly string[], identity: TurnIdentity, options: McpTurnOptions = { eager: true }): Promise<McpTurn> {
    const servers = await mcpServersFor(roleIds).catch(() => [])
    const clients: MCPClient[] = []
    const tools: TurnTool[] = []
    const origins = new Map<string, { server: IAssistantMcpServer; original: string }>()
    const used: IAssistantMcpServer[] = []
    const add = (server: IAssistantMcpServer, call: (original: string, input: Record<string, unknown>) => Promise<ToolRunResult>) => {
        used.push(server)
        for (const item of mcpTurnTools(server, call)) {
            origins.set(item.name, { server, original: item.original })
            tools.push(item.tool)
        }
    }
    const close = async () => void (await Promise.all(clients.map((client) => client.close().catch(() => undefined))))
    if (options.eager) {
        await Promise.all(
            servers.map(async (server) => {
                try {
                    const client = await connectMcp({ transport: server.transport, url: server.url, headers: headersOf(server) })
                    clients.push(client)
                    add(server, (original, input) => callMcpTool(server, original, input, client))
                } catch (error) {
                    log.warn({ server: server.slug, sessionId: identity.sessionId, err: error instanceof Error ? error.message : error }, "[assistant] MCP externo indisponível neste turno")
                }
            }),
        )
        return { tools, origins, servers: used, connections: () => clients.length, close }
    }
    // Sob demanda: uma promessa de conexão por servidor, criada na primeira chamada (a falha vale para o turno todo).
    // Depois do `close()` (ou do cancelamento) nada executa: conexão que abre tarde é fechada na hora e não recebe chamada.
    const signal = options.signal
    let closed = false
    const stopped = () => closed || Boolean(signal?.aborted)
    const pending = new Map<string, Promise<MCPClient>>()
    const clientOf = (server: IAssistantMcpServer) => {
        const key = String(server._id)
        let connecting = pending.get(key)
        if (!connecting) {
            connecting = connectMcp({ transport: server.transport, url: server.url, headers: headersOf(server) }, signal).then(async (client) => {
                if (stopped()) {
                    await client.close().catch(() => undefined)
                    throw new Error("turno encerrado")
                }
                clients.push(client)
                return client
            })
            pending.set(key, connecting)
        }
        return connecting
    }
    for (const server of servers) {
        add(server, async (original, input) => {
            if (stopped()) return INTERRUPTED()
            let client: MCPClient
            try {
                client = await clientOf(server)
            } catch (error) {
                if (stopped()) return INTERRUPTED()
                log.warn({ server: server.slug, sessionId: identity.sessionId, err: error instanceof Error ? error.message : error }, "[assistant] MCP externo indisponível neste turno")
                return fail("MCP_UNAVAILABLE", `o serviço ${server.name} está indisponível no momento.`)
            }
            if (stopped()) return INTERRUPTED()
            return callMcpTool(server, original, input, client, signal)
        })
    }
    const closeLazy = async () => {
        closed = true
        await close()
    }
    return { tools, origins, servers: used, connections: () => pending.size, close: closeLazy }
}
