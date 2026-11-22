import { z } from "zod"

/**
 * Skills do Agente Assistente (ZC-20; módulo PURO, cópia do modelo de skills do Agente Opex): documentos SKILL.md
 * (frontmatter `name` + `description` e o corpo com as instruções) guardados no banco, criados à mão ou
 * instalados de um repositório público do GitHub. Só as ligadas entram no turno.
 */

export const ASSISTANT_SKILL_READ_MAX_LINES = 400
export const ASSISTANT_SKILL_MAX_BYTES = 1_000_000
export const ASSISTANT_SKILL_MAX_FILES = 50

export const skillNameSchema = z
    .string()
    .trim()
    .min(2, "Informe o nome")
    .max(64, "Até 64 caracteres")
    .regex(/^[a-z0-9][a-z0-9-]*$/, "Use letras minúsculas, números e hífen")

export const skillFilePathSchema = z
    .string()
    .trim()
    .min(1)
    .max(200)
    .refine((path) => !path.startsWith("/") && !path.split("/").includes("..") && !path.includes("\0"), "Caminho inválido")

export const assistantSkillInputSchema = z.object({
    name: skillNameSchema,
    description: z.string().trim().min(1, "Informe a descrição").max(1024, "Até 1.024 caracteres"),
    body: z.string().max(200_000, "Corpo grande demais"),
    enabled: z.boolean(),
    files: z.array(z.object({ path: skillFilePathSchema, content: z.string().max(200_000) })).max(ASSISTANT_SKILL_MAX_FILES),
})

export type AssistantSkillInput = z.infer<typeof assistantSkillInputSchema>

export const assistantSkillInstallSchema = z.object({
    /** `dono/repositorio`, opcionalmente com a pasta: `dono/repo/skills/minha-skill`. Ou a URL do GitHub. */
    source: z.string().trim().min(3, "Informe o repositório").max(300),
    ref: z.string().trim().max(100).optional(),
    enabled: z.boolean().default(false),
})

export interface AssistantSkillDto {
    id: string
    name: string
    description: string
    body: string
    enabled: boolean
    files: { path: string; size: number }[]
    origin: { kind: "manual" | "github"; repo: string | null; ref: string | null; path: string | null }
    size: number
    updatedAt: string
}

export interface ParsedSkillMarkdown {
    name: string
    description: string
    body: string
}

/** Lê o frontmatter simples (`chave: valor`) de um SKILL.md. */
export function parseSkillMarkdown(text: string): ParsedSkillMarkdown {
    const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text)
    if (!match) throw new Error("SKILL.md sem frontmatter (--- name / description ---)")
    const fields: Record<string, string> = {}
    for (const line of match[1]!.split(/\r?\n/)) {
        const pair = /^([A-Za-z_-]+):\s*(.*)$/.exec(line)
        if (pair) fields[pair[1]!.toLowerCase()] = pair[2]!.trim().replace(/^["']|["']$/g, "")
    }
    const name = skillNameSchema.safeParse(fields.name)
    if (!name.success) throw new Error("Frontmatter inválido (name)")
    if (!fields.description) throw new Error("Frontmatter inválido (description)")
    return { name: name.data, description: fields.description.slice(0, 1024), body: match[2] ?? "" }
}

/** Janela de linhas numeradas de um texto. */
export function skillWindow(text: string, startLine = 1, maxLines = ASSISTANT_SKILL_READ_MAX_LINES): { startLine: number; endLine: number; totalLines: number; truncated: boolean; text: string } {
    const lines = text.split("\n")
    const start = Math.max(1, Math.min(startLine, lines.length || 1))
    const end = Math.min(lines.length, start + Math.max(1, Math.min(maxLines, ASSISTANT_SKILL_READ_MAX_LINES)) - 1)
    const slice = lines.slice(start - 1, end).map((line, index) => `${start + index}: ${line}`)
    return { startLine: start, endLine: end, totalLines: lines.length, truncated: end < lines.length, text: slice.join("\n") }
}

/** Bloco do prompt com as skills ligadas (só nome e descrição; o corpo vem pela ferramenta). */
export function skillsCatalogBlock(skills: readonly { name: string; description: string }[]): string {
    if (skills.length === 0) return ""
    return [
        "## Skills disponíveis",
        "Skills são instruções reutilizáveis para tarefas específicas. Quando o pedido combinar com a descrição de uma skill, carregue-a pela ferramenta de carregar skill (nome exato) antes de seguir e obedeça às instruções; arquivos de apoio citados nela são lidos pela ferramenta de ler arquivo de skill.",
        ...skills.map((skill) => `- ${skill.name}: ${skill.description.replace(/\s+/g, " ").trim()}`),
    ].join("\n")
}

/** `dono/repo[/pasta]` ou URL do GitHub (`/tree/<ref>/<pasta>`). */
export function parseGithubSource(source: string, ref?: string): { owner: string; repo: string; ref: string | null; path: string } | null {
    let value = source.trim().replace(/\.git$/, "")
    let parsedRef = ref?.trim() || null
    const url = /^https?:\/\/github\.com\/(.+)$/.exec(value)
    if (url) {
        value = url[1]!
        const tree = /^([^/]+)\/([^/]+)\/(?:tree|blob)\/([^/]+)\/?(.*)$/.exec(value)
        if (tree) return { owner: tree[1]!, repo: tree[2]!, ref: parsedRef ?? tree[3]!, path: tree[4]!.replace(/\/?SKILL\.md$/, "").replace(/\/$/, "") }
    }
    const parts = value.split("/").filter(Boolean)
    if (parts.length < 2 || !parts.every((part) => /^[A-Za-z0-9._-]+$/.test(part) && part !== "..")) return null
    const [owner, repo, ...rest] = parts
    parsedRef = parsedRef ?? null
    return { owner: owner!, repo: repo!, ref: parsedRef, path: rest.join("/").replace(/\/?SKILL\.md$/, "") }
}
