/**
 * Versão da biblioteca de permissões (`@nandobfer/perfix`) — módulo PURO. O CRM instala o Perfix direto do GitHub com
 * um commit fixo (`github:nandobfer/Perfix#<commit>`), sem registro de pacotes: a "versão em uso" é o commit e o
 * `version` do `package.json` do pacote; a "versão nova" compara o commit com a última tag e com a `main`.
 */

export const PERFIX_REPOSITORY = "nandobfer/Perfix"
export const PERFIX_REPOSITORY_URL = `https://github.com/${PERFIX_REPOSITORY}`

/** Texto de como trocar a versão (a tela não troca: é uma mudança do projeto). */
export const PERFIX_UPDATE_HINT = "Para trocar a versão, atualize o commit no package.json do projeto e rode pnpm install."

/** Commit (ou tag) fixado na dependência `github:nandobfer/Perfix#<ref>`; `null` sem referência. */
export function pinnedRefOf(spec: string | undefined | null): string | null {
    const value = spec?.trim()
    if (!value) return null
    const hash = value.lastIndexOf("#")
    if (hash < 0) return null
    const ref = value.slice(hash + 1).trim()
    return ref || null
}

/** Forma curta do commit (7 caracteres) para a tela; tags ficam como estão. */
export function shortRef(ref: string): string {
    return /^[0-9a-f]{40}$/i.test(ref) ? ref.slice(0, 7) : ref
}

export interface PerfixLatestTag {
    name: string
    commit: string
}

/** Resultado da verificação de versão nova (no servidor, com cache de 1 h). */
export type PerfixUpdateCheck =
    | {
          status: "ok"
          checkedAt: string
          /** Última tag publicada no GitHub (`null` sem tags). */
          latestTag: PerfixLatestTag | null
          /** Commits da `main` que o commit fixado ainda não tem (0 = em dia com a `main`). */
          behindMain: number
          /** O commit fixado é o da última tag. */
          atLatestTag: boolean
      }
    | { status: "error"; checkedAt: string; message: string }

export interface PerfixVersionDto {
    /** Referência fixada no `package.json` do app (commit ou tag), `null` quando não foi possível ler. */
    pinnedRef: string | null
    /** `version` do `package.json` do pacote instalado. */
    packageVersion: string | null
    update: PerfixUpdateCheck
}

/** Resumo da verificação para a tela ("Versão em dia", "Há versão nova" ou o motivo de não ter verificado). */
export function describeUpdate(check: PerfixUpdateCheck): { tone: "success" | "warning" | "neutral"; text: string } {
    if (check.status === "error") return { tone: "neutral", text: "Não foi possível verificar versão nova" }
    if (check.behindMain === 0) return { tone: "success", text: "Em dia com a versão mais recente (main)" }
    const tag = check.latestTag && !check.atLatestTag ? ` A última tag publicada é ${check.latestTag.name}.` : ""
    return { tone: "warning", text: `Há versão nova: ${check.behindMain} commit(s) à frente na main.${tag}` }
}
