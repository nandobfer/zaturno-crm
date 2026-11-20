/**
 * Produtos e ofertas de TESTE para as cotações (GO-DEV-705), só no banco LOCAL de desenvolvimento.
 *
 *   npx tsx scripts/seed-produtos-cotacao.ts --slug <empresa>        (uma empresa)
 *   npx tsx scripts/seed-produtos-cotacao.ts --slug todas            (todas as empresas ativas)
 *   npx tsx scripts/seed-produtos-cotacao.ts --slug <empresa> --encerrar OF-TESTE-10
 *   --mongohost localhost   troca só o host do MONGODB_URI do .env (rodar fora do Docker)
 *
 * Cria 12 produtos ativos (SKU `TESTE-…`), 6 com oferta e 6 sem, e quatro ofertas:
 * "Teste −10%" (termina em 30 dias), "Teste −15%" (termina em 3 dias, para o bloqueio de
 * validade), "Teste sem fim" (sem data de fim) e "Teste filial" (só a primeira filial). Um produto
 * fica em duas ofertas, para conferir o menor preço. Preços por UF com vigência (ADR 0004): todos
 * têm o de "Todas as UFs"; TESTE-SERV-01 tem outro preço na UF da primeira filial e TESTE-EPI-01 só
 * tem preço em outra UF (a cotação por essa filial o recusa). Pode rodar de novo: atualiza pelo SKU
 * e pelo código (e troca o `preco` antigo pelos `precos`). `--encerrar` encerra uma oferta agora.
 *
 * Recusa bancos que não sejam o local (`crm-alfredo`), salvo `--banco <nome>`.
 */
import "dotenv/config"
import mongoose, { Types } from "mongoose"
import { seedPriceRows, type SeedPrice } from "../src/features/funnel/utils/seed-quote-prices"

const ALLOWED_DB = "crm-alfredo"
const DAY = 24 * 60 * 60 * 1000

const PRODUCTS = [
    { sku: "TESTE-ADUBO-01", nome: "Adubo NPK 10-10-10 (saco 50 kg)", unidade: "sc", preco: 189.9 },
    { sku: "TESTE-ADUBO-02", nome: "Ureia agrícola (saco 50 kg)", unidade: "sc", preco: 215 },
    { sku: "TESTE-SEMENTE-01", nome: "Semente de soja (saco 40 kg)", unidade: "sc", preco: 420 },
    { sku: "TESTE-SEMENTE-02", nome: "Semente de milho híbrido (saco 60 mil)", unidade: "sc", preco: 1290 },
    { sku: "TESTE-DEFENSIVO-01", nome: "Herbicida glifosato 20 L", unidade: "un", preco: 380 },
    { sku: "TESTE-DEFENSIVO-02", nome: "Fungicida 5 L", unidade: "un", preco: 640.5 },
    { sku: "TESTE-PECA-01", nome: "Filtro de óleo para trator", unidade: "un", preco: 89.9 },
    { sku: "TESTE-PECA-02", nome: "Correia do alternador", unidade: "un", preco: 74.5 },
    { sku: "TESTE-PECA-03", nome: "Bico pulverizador (jogo com 10)", unidade: "jg", preco: 159 },
    { sku: "TESTE-SERV-01", nome: "Revisão de pulverizador", unidade: "serv", preco: 450, precoUf: 430 },
    { sku: "TESTE-SERV-02", nome: "Análise de solo", unidade: "serv", preco: 120 },
    { sku: "TESTE-EPI-01", nome: "Kit EPI aplicação", unidade: "kit", preco: 210, semPrecoNaUf: true },
] satisfies Array<SeedPrice & { sku: string; nome: string; unidade: string }>

type Discount = { tipo: "percentual" | "valor" | "preco_fixo"; valor: number }

interface OfferSeed {
    codigo: string
    nome: string
    fimEmDias: number | null
    soPrimeiraFilial?: boolean
    itens: Array<{ sku: string; desconto: Discount }>
}

const OFFERS: OfferSeed[] = [
    { codigo: "OF-TESTE-10", nome: "Teste −10%", fimEmDias: 30, itens: [{ sku: "TESTE-ADUBO-01", desconto: { tipo: "percentual", valor: 10 } }, { sku: "TESTE-SEMENTE-01", desconto: { tipo: "percentual", valor: 10 } }] },
    { codigo: "OF-TESTE-15", nome: "Teste −15%", fimEmDias: 3, itens: [{ sku: "TESTE-DEFENSIVO-01", desconto: { tipo: "percentual", valor: 15 } }, { sku: "TESTE-ADUBO-01", desconto: { tipo: "percentual", valor: 15 } }] },
    { codigo: "OF-TESTE-SEMFIM", nome: "Teste sem fim", fimEmDias: null, itens: [{ sku: "TESTE-PECA-01", desconto: { tipo: "valor", valor: 10 } }, { sku: "TESTE-SEMENTE-02", desconto: { tipo: "preco_fixo", valor: 1190 } }] },
    { codigo: "OF-TESTE-FILIAL", nome: "Teste filial", fimEmDias: 15, soPrimeiraFilial: true, itens: [{ sku: "TESTE-SERV-01", desconto: { tipo: "percentual", valor: 20 } }] },
]

function parseArgs(argv: string[]): Record<string, string> {
    const args: Record<string, string> = {}
    for (let i = 0; i < argv.length; i++) {
        const match = argv[i]?.match(/^--(\w+)$/)
        const value = argv[i + 1]
        if (match && value !== undefined && !value.startsWith("--")) {
            args[match[1]!.toLowerCase()] = value
            i++
        }
    }
    return args
}

function withHost(uri: string, host: string): string {
    return uri.replace(/^(mongodb(?:\+srv)?:\/\/(?:[^@/]+@)?)([^/:?]+)/, `$1${host}`)
}

async function seedCompany(db: mongoose.mongo.Db, company: { _id: Types.ObjectId; slug: string }, now: Date) {
    const products = db.collection("products")
    const offers = db.collection("offers")
    const ids = new Map<string, Types.ObjectId>()
    const firstBranch = await db.collection("branches").findOne({ companyId: company._id }, { sort: { nome: 1 }, projection: { _id: 1, nome: 1, uf: 1 } })
    const filialUf = typeof firstBranch?.uf === "string" ? firstBranch.uf : null
    // Vigente desde ontem: o preço já vale hoje em qualquer fuso.
    const desde = new Date(now.getTime() - DAY)
    for (const product of PRODUCTS) {
        const result = await products.findOneAndUpdate(
            { companyId: company._id, sku: product.sku },
            {
                $set: { nome: product.nome, unidade: product.unidade, precos: seedPriceRows(product, filialUf, desde), ativo: true, updatedAt: now },
                $unset: { preco: "" },
                $setOnInsert: { companyId: company._id, sku: product.sku, imagem: null, createdAt: now, createdBy: "seed-produtos-cotacao" },
            },
            { upsert: true, returnDocument: "after" },
        )
        ids.set(product.sku, result!._id as Types.ObjectId)
    }
    for (const offer of OFFERS) {
        if (offer.soPrimeiraFilial && !firstBranch) continue
        await offers.updateOne(
            { companyId: company._id, codigo: offer.codigo },
            {
                $set: {
                    nome: offer.nome,
                    descricao: "Oferta de teste das cotações (seed local).",
                    ativa: true,
                    vigencia: { inicio: new Date(now.getTime() - DAY), fim: offer.fimEmDias === null ? null : new Date(now.getTime() + offer.fimEmDias * DAY) },
                    filiais: offer.soPrimeiraFilial ? [firstBranch!._id] : "todas",
                    itens: offer.itens.map((item) => ({ _id: new Types.ObjectId(), productId: ids.get(item.sku)!, desconto: item.desconto })),
                    updatedAt: now,
                },
                $setOnInsert: { companyId: company._id, codigo: offer.codigo, createdAt: now, createdBy: "seed-produtos-cotacao" },
            },
            { upsert: true },
        )
    }
    console.log(`${company.slug}: ${PRODUCTS.length} produtos e ${OFFERS.length} ofertas de teste prontos${firstBranch ? ` (oferta e preço de filial: ${firstBranch.nome}${filialUf ? `, ${filialUf}` : ""})` : " (sem filial: oferta de filial ignorada)"}.`)
}

async function main() {
    const args = parseArgs(process.argv.slice(2))
    const envUri = process.env.MONGODB_URI
    if (!envUri) throw new Error("Defina MONGODB_URI no .env")
    if (!args.slug) throw new Error("Informe --slug <empresa> (ou --slug todas)")
    const uri = args.mongohost ? withHost(envUri, args.mongohost) : envUri
    await mongoose.connect(uri)
    const db = mongoose.connection.db!
    const expected = args.banco ?? ALLOWED_DB
    if (db.databaseName !== expected) throw new Error(`Banco "${db.databaseName}" recusado: este script só roda no banco local "${expected}".`)

    const filter = args.slug === "todas" ? { ativa: { $ne: false } } : { slug: args.slug }
    const companies = (await db.collection("companies").find(filter, { projection: { _id: 1, slug: 1 } }).toArray()) as unknown as Array<{ _id: Types.ObjectId; slug: string }>
    if (companies.length === 0) throw new Error(`Nenhuma empresa encontrada para "${args.slug}".`)
    const now = new Date()

    if (args.encerrar) {
        for (const company of companies) {
            const result = await db.collection("offers").updateOne({ companyId: company._id, codigo: args.encerrar }, { $set: { "vigencia.fim": new Date(now.getTime() - 60_000), updatedAt: now } })
            console.log(`${company.slug}: ${result.modifiedCount ? `oferta ${args.encerrar} encerrada agora` : `oferta ${args.encerrar} não encontrada`}.`)
        }
        return
    }
    for (const company of companies) await seedCompany(db, company, now)
}

main()
    .catch((error: unknown) => {
        console.error(error instanceof Error ? `Erro: ${error.message}` : error)
        process.exitCode = 1
    })
    .finally(() => void mongoose.disconnect())
