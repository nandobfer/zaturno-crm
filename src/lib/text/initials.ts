const STARTS_WITH_LETTER = /^\p{L}/u

/**
 * Iniciais de avatar: primeira letra das duas primeiras palavras do nome, em maiúsculas.
 * Palavras que começam com número ou símbolo (códigos como `02.035.572`) são ignoradas.
 * Sem nenhuma palavra válida, devolve `""` — o avatar mostra um ícone no lugar das letras.
 */
export function initials(name: string | null | undefined): string {
    return (name ?? "")
        .trim()
        .split(/\s+/)
        .filter((word) => STARTS_WITH_LETTER.test(word))
        .slice(0, 2)
        .map((word) => [...word][0]!.toLocaleUpperCase("pt-BR"))
        .join("")
}
