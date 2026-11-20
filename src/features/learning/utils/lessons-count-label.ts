/** "X de Y aulas publicadas", ou "Nenhuma aula" quando o curso não tem aulas. */
export function lessonsCountLabel(published: number, total: number): string {
    if (total === 0) return "Nenhuma aula"
    return `${published} de ${total} ${total === 1 ? "aula publicada" : "aulas publicadas"}`
}

/** "Nenhum curso", "1 curso" ou "N cursos". */
export function coursesCountLabel(count: number): string {
    if (count === 0) return "Nenhum curso"
    return count === 1 ? "1 curso" : `${count} cursos`
}

/** Duração total legível ("1 h 05 min", "12 min", "45 s"). */
export function formatTotalDuration(totalSeconds: number): string {
    const safe = Math.max(0, Math.round(totalSeconds))
    if (safe < 60) return `${safe} s`
    const hours = Math.floor(safe / 3600)
    const minutes = Math.floor((safe % 3600) / 60)
    if (hours === 0) return `${minutes} min`
    return `${hours} h ${String(minutes).padStart(2, "0")} min`
}
