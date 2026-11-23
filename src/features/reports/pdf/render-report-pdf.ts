import { createHash } from "crypto"
import { createElement, type ReactElement } from "react"
import { renderToBuffer, type DocumentProps } from "@react-pdf/renderer"
import { ReportDocument, type ReportDocumentProps } from "./ReportDocument"

/** Páginas do PDF gerado (os dicionários de página não são comprimidos). */
export function countPdfPages(buffer: Buffer): number {
    return buffer.toString("latin1").match(/\/Type\s*\/Page(?![a-zA-Z])/g)?.length ?? 0
}

/** Gera o relatório em memória (dentro da requisição, sem fila nem worker) com tamanho, páginas e hash. */
export async function renderReportPdf(props: ReportDocumentProps): Promise<{ buffer: Buffer; size: number; sha256: string; paginas: number }> {
    const buffer = await renderToBuffer(createElement(ReportDocument, props) as unknown as ReactElement<DocumentProps>)
    return { buffer, size: buffer.length, sha256: createHash("sha256").update(buffer).digest("hex"), paginas: countPdfPages(buffer) }
}
