import { createHash } from "node:crypto"
import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { DomainError } from "@/lib/auth/company-route"
import { AcaoAuditoria, recordAudit } from "@/lib/audit/record"
import { integrationChannel, publishToChannels } from "@/lib/pusher/channels"
import { AssistantSkill, type IAssistantSkill } from "@/lib/db/models/Assistant"
import { ASSISTANT_AUDIT_ENTITY, ASSISTANT_CATALOG_UPDATED_EVENT } from "../constants"
import { ASSISTANT_SKILL_MAX_BYTES, ASSISTANT_SKILL_MAX_FILES, parseGithubSource, parseSkillMarkdown, type AssistantSkillDto, type AssistantSkillInput } from "../skills"

/**
 * Skills do Agente Assistente (SOMENTE servidor). Instalação do GitHub só de repositórios PÚBLICOS (API anônima),
 * só arquivos de texto, com teto de tamanho e de arquivos.
 */

type Actor = { userId: string; authId?: string }

const notFound = () => new DomainError(404, "Skill não encontrada", "NOT_FOUND")
const hashOf = (skill: Pick<IAssistantSkill, "body" | "description" | "files">) =>
    createHash("sha256")
        .update(JSON.stringify([skill.description, skill.body, skill.files.map((file) => [file.path, file.content])]))
        .digest("hex")
const sizeOf = (skill: Pick<IAssistantSkill, "body" | "files">) => Buffer.byteLength(skill.body) + skill.files.reduce((total, file) => total + Buffer.byteLength(file.content), 0)

export function toSkillDto(skill: IAssistantSkill): AssistantSkillDto {
    return {
        id: String(skill._id),
        name: skill.name,
        description: skill.description,
        body: skill.body,
        enabled: skill.enabled,
        files: skill.files.map((file) => ({ path: file.path, size: file.size })),
        origin: skill.origin,
        size: skill.size,
        updatedAt: new Date(skill.updatedAt).toISOString(),
    }
}

async function audit(actor: Actor, id: string, acao: (typeof AcaoAuditoria)[keyof typeof AcaoAuditoria], antes?: IAssistantSkill | null, depois?: IAssistantSkill | null) {
    const view = (skill: IAssistantSkill) => ({ skill: skill.name, ligada: skill.enabled, origem: skill.origin.kind, repositorio: skill.origin.repo, tamanho: skill.size })
    await recordAudit({ userId: actor.userId, authId: actor.authId, entidade: ASSISTANT_AUDIT_ENTITY, entidadeId: id, acao, antes: antes ? view(antes) : undefined, depois: depois ? view(depois) : undefined })
    await publishToChannels([integrationChannel("ai")], ASSISTANT_CATALOG_UPDATED_EVENT, { kind: "skill", id })
}

export async function listSkills(): Promise<AssistantSkillDto[]> {
    await dbConnect()
    return (await AssistantSkill.find({}).sort({ name: 1 }).lean<IAssistantSkill[]>()).map(toSkillDto)
}

function assertSize(doc: Pick<IAssistantSkill, "body" | "files">) {
    if (doc.files.length > ASSISTANT_SKILL_MAX_FILES) throw new DomainError(400, `Até ${ASSISTANT_SKILL_MAX_FILES} arquivos por skill`, "SKILL_TOO_LARGE")
    if (sizeOf(doc) > ASSISTANT_SKILL_MAX_BYTES) throw new DomainError(400, "A skill passa de 1 MB", "SKILL_TOO_LARGE")
}

export async function saveSkill(id: string | null, input: AssistantSkillInput, actor: Actor): Promise<AssistantSkillDto> {
    await dbConnect()
    const before = id ? await AssistantSkill.findById(Types.ObjectId.isValid(id) ? id : null).lean<IAssistantSkill>() : null
    if (id && !before) throw notFound()
    if (before && before.name !== input.name) throw new DomainError(400, "O nome da skill não muda depois de criada", "SKILL_NAME_IMMUTABLE")
    if (!before && (await AssistantSkill.exists({ name: input.name }))) throw new DomainError(409, "Já existe uma skill com esse nome", "SKILL_NAME_TAKEN", { name: "Já existe uma skill com esse nome" })
    // Editar o corpo de uma skill instalada mantém os arquivos de apoio (a tela não os edita).
    const files = input.files.length || !before ? input.files.map((file) => ({ path: file.path, content: file.content, size: Buffer.byteLength(file.content) })) : before.files
    const base = { description: input.description, body: input.body, files }
    assertSize(base)
    const doc = { ...base, enabled: input.enabled, hash: hashOf(base), size: sizeOf(base) }
    const saved = before
        ? await AssistantSkill.findOneAndUpdate({ _id: before._id }, { $set: doc }, { new: true }).lean<IAssistantSkill>()
        : ((await AssistantSkill.create({ ...doc, name: input.name, origin: { kind: "manual", repo: null, ref: null, path: null } })).toObject() as IAssistantSkill)
    if (!saved) throw notFound()
    await audit(actor, String(saved._id), before ? AcaoAuditoria.ATUALIZAR : AcaoAuditoria.CRIAR, before, saved)
    return toSkillDto(saved)
}

export async function setSkillEnabled(id: string, enabled: boolean, actor: Actor): Promise<AssistantSkillDto> {
    await dbConnect()
    const before = Types.ObjectId.isValid(id) ? await AssistantSkill.findById(id).lean<IAssistantSkill>() : null
    if (!before) throw notFound()
    const saved = await AssistantSkill.findOneAndUpdate({ _id: before._id }, { $set: { enabled } }, { new: true }).lean<IAssistantSkill>()
    if (!saved) throw notFound()
    await audit(actor, id, AcaoAuditoria.ATUALIZAR, before, saved)
    return toSkillDto(saved)
}

export async function deleteSkill(id: string, actor: Actor): Promise<void> {
    await dbConnect()
    const before = Types.ObjectId.isValid(id) ? await AssistantSkill.findById(id).lean<IAssistantSkill>() : null
    if (!before) throw notFound()
    await AssistantSkill.deleteOne({ _id: before._id })
    await audit(actor, id, AcaoAuditoria.EXCLUIR, before, null)
}

const GITHUB_API = "https://api.github.com"
const GITHUB_TIMEOUT_MS = 15_000
const TEXT_FILE = /\.(md|txt|json|ya?ml|toml|csv|ts|js|py|sh|html|css|xml)$/i

async function githubJson<T>(path: string): Promise<T> {
    const response = await fetch(`${GITHUB_API}${path}`, { headers: { accept: "application/vnd.github+json", "user-agent": "zaturno-crm" }, signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS) })
    if (response.status === 404) throw new DomainError(404, "Repositório ou pasta não encontrados (só repositórios públicos)", "SKILL_SOURCE_NOT_FOUND")
    if (!response.ok) throw new DomainError(502, "O GitHub não respondeu agora. Tente novamente em instantes.", "GITHUB_UNAVAILABLE")
    return (await response.json()) as T
}

async function githubRaw(owner: string, repo: string, ref: string, path: string): Promise<string> {
    const response = await fetch(`https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(ref)}/${path.split("/").map(encodeURIComponent).join("/")}`, { signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS) })
    if (!response.ok) throw new DomainError(502, `Não consegui ler ${path} no GitHub`, "GITHUB_UNAVAILABLE")
    return response.text()
}

/** Instala (ou atualiza) a skill de uma pasta com SKILL.md num repositório público do GitHub. */
export async function installSkillFromGithub(input: { source: string; ref?: string; enabled: boolean }, actor: Actor): Promise<AssistantSkillDto> {
    const source = parseGithubSource(input.source, input.ref)
    if (!source) throw new DomainError(400, "Informe o repositório como dono/repositório[/pasta] ou a URL do GitHub", "INVALID_INPUT", { source: "Repositório inválido" })
    const ref = source.ref ?? (await githubJson<{ default_branch: string }>(`/repos/${source.owner}/${source.repo}`)).default_branch
    const tree = await githubJson<{ tree: { path: string; type: string; size?: number }[] }>(`/repos/${source.owner}/${source.repo}/git/trees/${encodeURIComponent(ref)}?recursive=1`)
    const prefix = source.path ? `${source.path}/` : ""
    if (!tree.tree.some((entry) => entry.type === "blob" && entry.path === `${prefix}SKILL.md`)) throw new DomainError(404, "Não encontrei SKILL.md nessa pasta", "SKILL_SOURCE_NOT_FOUND")
    const parsed = parseSkillMarkdown(await githubRaw(source.owner, source.repo, ref, `${prefix}SKILL.md`))
    const blobs = tree.tree.filter((entry) => entry.type === "blob" && entry.path.startsWith(prefix) && entry.path !== `${prefix}SKILL.md` && TEXT_FILE.test(entry.path)).slice(0, ASSISTANT_SKILL_MAX_FILES)
    const files: IAssistantSkill["files"] = []
    for (const blob of blobs) {
        const content = await githubRaw(source.owner, source.repo, ref, blob.path)
        files.push({ path: blob.path.slice(prefix.length), content, size: Buffer.byteLength(content) })
    }
    const base = { description: parsed.description, body: parsed.body, files }
    assertSize(base)
    await dbConnect()
    const before = await AssistantSkill.findOne({ name: parsed.name }).lean<IAssistantSkill>()
    const origin = { kind: "github" as const, repo: `${source.owner}/${source.repo}`, ref, path: source.path || null }
    const doc = { ...base, origin, hash: hashOf(base), size: sizeOf(base), enabled: before ? before.enabled : input.enabled }
    const saved = before
        ? await AssistantSkill.findOneAndUpdate({ _id: before._id }, { $set: doc }, { new: true }).lean<IAssistantSkill>()
        : ((await AssistantSkill.create({ ...doc, name: parsed.name })).toObject() as IAssistantSkill)
    if (!saved) throw notFound()
    await audit(actor, String(saved._id), before ? AcaoAuditoria.ATUALIZAR : AcaoAuditoria.CRIAR, before, saved)
    return toSkillDto(saved)
}

/** Skills ligadas no início do turno. */
export async function enabledSkills(): Promise<IAssistantSkill[]> {
    await dbConnect()
    return AssistantSkill.find({ enabled: true }).sort({ name: 1 }).lean<IAssistantSkill[]>()
}
