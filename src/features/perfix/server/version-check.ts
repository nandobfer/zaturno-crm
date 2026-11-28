import { readFile } from "fs/promises"
import path from "path"
import { logger } from "@/lib/logger"
import { PERFIX_REPOSITORY, pinnedRefOf, type PerfixLatestTag, type PerfixUpdateCheck, type PerfixVersionDto } from "../version"

/**
 * Versão do Perfix em uso e verificação de versão nova pela API pública do GitHub (sem token), só no servidor e com
 * cache de 1 h por processo. Falha da consulta vira aviso na tela ("Não foi possível verificar versão nova"), nunca
 * erro da página.
 */

export const PERFIX_UPDATE_CACHE_MS = 60 * 60 * 1000
const GITHUB_API = "https://api.github.com"
const TIMEOUT_MS = 8_000

let cached: { ref: string; at: number; check: PerfixUpdateCheck } | null = null

async function readJson(file: string): Promise<Record<string, unknown> | null> {
    try {
        return JSON.parse(await readFile(file, "utf8")) as Record<string, unknown>
    } catch {
        return null
    }
}

/** Commit fixado no `package.json` do app e `version` do pacote instalado. */
export async function readInstalledPerfix(root = process.cwd()): Promise<Pick<PerfixVersionDto, "pinnedRef" | "packageVersion">> {
    const app = await readJson(path.join(root, "package.json"))
    const deps = (app?.dependencies ?? {}) as Record<string, string>
    const pkg = await readJson(path.join(root, "node_modules", "@nandobfer", "perfix", "package.json"))
    return { pinnedRef: pinnedRefOf(deps["@nandobfer/perfix"]), packageVersion: typeof pkg?.version === "string" ? pkg.version : null }
}

async function github<T>(route: string, fetcher: typeof fetch): Promise<T> {
    const response = await fetcher(`${GITHUB_API}${route}`, {
        headers: { Accept: "application/vnd.github+json", "User-Agent": "zaturno-crm" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: "no-store",
    })
    if (!response.ok) throw new Error(`GitHub respondeu HTTP ${response.status}`)
    return (await response.json()) as T
}

/** Consulta a última tag e quantos commits a `main` tem à frente do commit fixado. */
export async function checkPerfixUpdate(ref: string, options: { fetcher?: typeof fetch; now?: number } = {}): Promise<PerfixUpdateCheck> {
    const now = options.now ?? Date.now()
    if (cached && cached.ref === ref && now - cached.at < PERFIX_UPDATE_CACHE_MS) return cached.check
    const fetcher = options.fetcher ?? fetch
    let check: PerfixUpdateCheck
    try {
        const tags = await github<Array<{ name: string; commit: { sha: string } }>>(`/repos/${PERFIX_REPOSITORY}/tags?per_page=1`, fetcher)
        const latestTag: PerfixLatestTag | null = tags[0] ? { name: tags[0].name, commit: tags[0].commit.sha } : null
        const compare = await github<{ ahead_by: number }>(`/repos/${PERFIX_REPOSITORY}/compare/${encodeURIComponent(ref)}...main`, fetcher)
        const atLatestTag = Boolean(latestTag && (latestTag.commit === ref || latestTag.name === ref))
        check = { status: "ok", checkedAt: new Date(now).toISOString(), latestTag, behindMain: Math.max(0, compare.ahead_by ?? 0), atLatestTag }
    } catch (error) {
        logger.warn({ err: error, ref }, "[perfix] Não foi possível verificar versão nova no GitHub")
        check = { status: "error", checkedAt: new Date(now).toISOString(), message: "Não foi possível verificar versão nova" }
    }
    cached = { ref, at: now, check }
    return check
}

/** Limpa o cache da verificação (testes). */
export function resetPerfixUpdateCache(): void {
    cached = null
}

/** Versão em uso e a verificação de versão nova. */
export async function getPerfixVersion(options: { root?: string; fetcher?: typeof fetch } = {}): Promise<PerfixVersionDto> {
    const installed = await readInstalledPerfix(options.root)
    const update: PerfixUpdateCheck = installed.pinnedRef
        ? await checkPerfixUpdate(installed.pinnedRef, { fetcher: options.fetcher })
        : { status: "error", checkedAt: new Date().toISOString(), message: "Não foi possível identificar o commit fixado no package.json" }
    return { ...installed, update }
}
