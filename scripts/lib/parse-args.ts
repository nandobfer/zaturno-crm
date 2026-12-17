/**
 * Opções `--nome valor` de linha de comando dos scripts. Opção presente sem valor (no fim ou seguida de outra opção)
 * fica com texto vazio, nunca some: quem a usa decide se vazio é erro (filtro pedido e não preenchido não pode virar
 * "sem filtro").
 */
export function parseArgs(argv: readonly string[]): Record<string, string> {
    const args: Record<string, string> = {}
    for (let i = 0; i < argv.length; i++) {
        const match = argv[i]?.match(/^--([\w-]+)$/)
        if (!match) continue
        const value = argv[i + 1]
        if (value !== undefined && !value.startsWith("--")) {
            args[match[1]!.toLowerCase()] = value
            i++
        } else {
            args[match[1]!.toLowerCase()] = ""
        }
    }
    return args
}
