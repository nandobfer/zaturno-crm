/**
 * Gera `src/lib/companies/lucide-icon-names.ts`: os nomes de todos os ícones do `lucide-react` instalado, para o
 * catálogo de ícones das empresas (ZC-22). Rodar de novo ao atualizar o lucide (o teste
 * `__tests__/lib/companies/company-icons.test.ts` acusa a lista desatualizada).
 *
 *   npx tsx scripts/generate-lucide-icon-names.ts
 *
 * A lista é gerada (e não importada do pacote) porque `iconNames` sai de um módulo `"use client"` e o mapa de
 * `dynamicIconImports` traria 2 mil `import()` para o servidor e para o formulário.
 */
import { writeFile } from "node:fs/promises"
import path from "node:path"

async function main() {
    const { default: dynamicIconImports } = (await import("lucide-react/dynamicIconImports")) as { default: Record<string, unknown> }
    const names = Object.keys(dynamicIconImports).sort()
    const body = [
        "/**",
        " * Nomes de todos os ícones do `lucide-react` instalado (catálogo de ícones das empresas, ZC-22).",
        " * Gerado por `npx tsx scripts/generate-lucide-icon-names.ts`; não edite à mão.",
        " */",
        "export const LUCIDE_ICON_NAMES = [",
        ...names.map((name) => `    "${name}",`),
        "] as const",
        "",
        "export type LucideIconName = (typeof LUCIDE_ICON_NAMES)[number]",
        "",
    ].join("\n")
    const target = path.join(process.cwd(), "src/lib/companies/lucide-icon-names.ts")
    await writeFile(target, body)
    process.stdout.write(`${names.length} ícones gravados em ${path.relative(process.cwd(), target)}\n`)
}

void main()
