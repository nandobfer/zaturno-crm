// Prova de build da imagem (ZC-60): as fontes padrão do pdfkit (usado pelo `@react-pdf/renderer`) são carregadas por
// `createRequire` e ficam fora do rastreamento do Webpack. Sem elas, o build falha aqui, e não na primeira proposta,
// cotação ou relatório em produção. Não usa rede nem banco.
//
// Nada é resolvido por nome a partir de `scripts/`: no standalone o Webpack embute o React nos chunks e o
// `node_modules` só tem o que foi rastreado. O pdfkit verificado é o mesmo que a produção carrega — o vizinho do
// `@react-pdf/renderer` dentro do `.pnpm` — importado pelo caminho real do `js/pdfkit.node.mjs`.
//
// Uso: `node scripts/check-pdf-render.mjs [raiz]` (padrão: diretório atual; no Docker, `/app`).
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"

const HINT = "[build] Confira se os arquivos do pdfkit estão no outputFileTracingIncludes do next.config.ts (PDF_ROUTES)."

/** Pastas reais do pdfkit usado por cada `@react-pdf/renderer` do `.pnpm` da raiz. Lança se não houver nenhuma. */
export function findPdfkitDirs(root) {
    const store = path.join(root, "node_modules", ".pnpm")
    const renderers = existsSync(store) ? readdirSync(store).filter((name) => name.startsWith("@react-pdf+renderer@")) : []
    if (renderers.length === 0) throw new Error(`@react-pdf/renderer não encontrado em ${store}`)
    const dirs = new Set()
    for (const renderer of renderers) {
        const link = path.join(store, renderer, "node_modules", "pdfkit")
        if (!existsSync(link)) throw new Error(`pdfkit não encontrado ao lado do renderer (${link})`)
        dirs.add(realpathSync(link))
    }
    return [...dirs]
}

/** Arquivos do pdfkit que faltam: entradas, cada fonte padrão `.cjs` declarada no `exports` e os `chunks/*.cjs`. */
export function missingPdfkitFiles(pdfkitDir) {
    const pkgFile = path.join(pdfkitDir, "package.json")
    if (!existsSync(pkgFile)) return ["package.json"]
    const pkg = JSON.parse(readFileSync(pkgFile, "utf8"))
    const fonts = Object.keys(pkg.exports ?? {})
        .filter((key) => key.startsWith("./standard-fonts/"))
        .map((key) => `js/standard-fonts/${key.slice("./standard-fonts/".length)}.cjs`)
    const missing = ["js/pdfkit.node.mjs", "js/pdfkit.js", ...fonts].filter((file) => !existsSync(path.join(pdfkitDir, file)))
    const chunks = path.join(pdfkitDir, "js", "standard-fonts", "chunks")
    if (!existsSync(chunks) || !readdirSync(chunks).some((file) => file.endsWith(".cjs"))) missing.push("js/standard-fonts/chunks/*.cjs")
    return missing
}

/** Gera um PDF mínimo com Helvetica e Helvetica-Bold pelo `js/pdfkit.node.mjs` da pasta indicada. */
export async function renderCheckPdf(pdfkitDir) {
    const { default: PDFDocument } = await import(pathToFileURL(path.join(pdfkitDir, "js", "pdfkit.node.mjs")).href)
    const buffer = await new Promise((resolve, reject) => {
        const doc = new PDFDocument()
        const parts = []
        doc.on("data", (part) => parts.push(part))
        doc.on("end", () => resolve(Buffer.concat(parts)))
        doc.on("error", reject)
        doc.font("Helvetica").text("Zaturno")
        doc.font("Helvetica-Bold").text("Zaturno")
        doc.end()
    })
    if (buffer.subarray(0, 5).toString("latin1") !== "%PDF-") throw new Error("o arquivo gerado não é um PDF")
    return buffer
}

async function main(root) {
    let failed = false
    try {
        for (const dir of findPdfkitDirs(root)) {
            const version = JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8")).version
            const missing = missingPdfkitFiles(dir)
            if (missing.length > 0) {
                failed = true
                process.stderr.write(`[build] Arquivos do pdfkit ${version} ausentes em ${dir}:\n${missing.map((file) => `  - ${file}`).join("\n")}\n`)
                continue
            }
            const buffer = await renderCheckPdf(dir)
            process.stdout.write(`[build] PDF de verificação gerado (${buffer.length} bytes, pdfkit ${version}).\n`)
        }
    } catch (error) {
        failed = true
        process.stderr.write(`[build] Não foi possível gerar o PDF de verificação: ${error instanceof Error ? error.message : String(error)}\n`)
    }
    if (failed) {
        process.stderr.write(`${HINT}\n`)
        process.exitCode = 1
    }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
    await main(path.resolve(process.argv[2] ?? process.cwd()))
}
