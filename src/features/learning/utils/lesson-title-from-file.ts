/** Título sugerido a partir do nome do arquivo: `boas-vindas_ao-crm.mp4` → "Boas vindas ao crm". */
export function lessonTitleFromFileName(fileName: string, max = 80): string {
    const base = fileName.replace(/^.*[\\/]/, "").replace(/\.[^.]+$/, "")
    const words = base.replace(/[-_.]+/g, " ").replace(/\s+/g, " ").trim()
    if (!words) return ""
    return (words.charAt(0).toUpperCase() + words.slice(1)).slice(0, max).trim()
}
