// Prova de build da imagem (ZC-60): gera um PDF mínimo com as fontes padrão do pdfkit (Helvetica e Helvetica-Bold),
// carregadas por `createRequire` e fora do rastreamento do Webpack. Falta de arquivo no standalone falha o build aqui,
// e não na primeira proposta, cotação ou relatório em produção. Não usa rede nem banco.
import { createElement as h } from "react"
import { Document, Page, Text, renderToBuffer } from "@react-pdf/renderer"

try {
    const document = h(Document, null, h(Page, null, h(Text, null, "Zaturno"), h(Text, { style: { fontFamily: "Helvetica-Bold" } }, "Zaturno")))
    const buffer = await renderToBuffer(document)
    if (buffer.subarray(0, 5).toString("latin1") !== "%PDF-") throw new Error("o arquivo gerado não é um PDF")
    process.stdout.write(`[build] PDF de verificação gerado (${buffer.length} bytes).\n`)
} catch (error) {
    process.stderr.write(`[build] Não foi possível gerar o PDF de verificação: ${error instanceof Error ? error.message : String(error)}\n`)
    process.stderr.write("[build] Confira se os arquivos do pdfkit estão no outputFileTracingIncludes do next.config.ts (PDF_ROUTES).\n")
    process.exitCode = 1
}
