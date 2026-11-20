import { XLSX_MIME } from "./utils/spreadsheet"

/** Resposta binária do modelo `.xlsx` (rotas `.../import/template`). */
export function spreadsheetResponse(bytes: Uint8Array, filename: string): Response {
    const body = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
    return new Response(body, {
        status: 200,
        headers: {
            "Content-Type": XLSX_MIME,
            "Content-Disposition": `attachment; filename="${filename}"`,
            "Cache-Control": "no-store",
        },
    })
}
