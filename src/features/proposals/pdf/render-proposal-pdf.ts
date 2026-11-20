import { createHash } from "crypto"
import { createElement, type ReactElement } from "react"
import { renderToBuffer, type DocumentProps } from "@react-pdf/renderer"
import { getFileBuffer } from "@/lib/storage/s3"
import { logger } from "@/lib/logger"
import { ProposalDocument, type ProposalDocumentProps } from "./ProposalDocument"

/** Cor de marca válida para o PDF (o cadastro guarda hex); fora do formato, um grafite neutro. */
export function pdfBrandColor(value: string | null | undefined): string {
    return value && /^#[0-9a-f]{6}$/i.test(value) ? value : "#2b2f36"
}

/** Imagem do topo do modelo (PNG/JPG) lida do storage; indisponível → proposta sem imagem. */
export async function loadTemplateImage(image: { key: string; contentType: string } | null, companyId: string): Promise<ProposalDocumentProps["imagem"]> {
    if (!image) return null
    try {
        return { data: await getFileBuffer(image.key), format: image.contentType === "image/png" ? "png" : "jpg" }
    } catch (error) {
        logger.warn({ err: error instanceof Error ? error.message : error, companyId, key: image.key }, "[proposals] Imagem do modelo indisponível; PDF sem imagem")
        return null
    }
}

/** Gera o PDF em memória (1–3 páginas: segundos, sem fila nem worker) com tamanho e hash. */
export async function renderProposalPdf(props: ProposalDocumentProps): Promise<{ buffer: Buffer; size: number; sha256: string }> {
    const buffer = await renderToBuffer(createElement(ProposalDocument, props) as unknown as ReactElement<DocumentProps>)
    return { buffer, size: buffer.length, sha256: createHash("sha256").update(buffer).digest("hex") }
}
