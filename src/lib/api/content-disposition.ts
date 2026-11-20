/**
 * `Content-Disposition` de download com nome seguro (RFC 6266): `filename` só com ASCII (acentos
 * removidos, aspas e barras trocadas) para navegadores antigos e `filename*` em UTF-8 com o nome
 * original codificado.
 */
export function attachmentDisposition(fileName: string): string {
    return disposition("attachment", fileName)
}

/** Mesmo nome seguro, para abrir no navegador (ex.: PDF num `<iframe>`). */
export function inlineDisposition(fileName: string): string {
    return disposition("inline", fileName)
}

function disposition(kind: "attachment" | "inline", fileName: string): string {
    const ascii =
        fileName
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[^\x20-\x7e]/g, "_")
            .replace(/["\\/]/g, "_")
            .trim() || "arquivo"
    return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`
}
