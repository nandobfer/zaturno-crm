/**
 * ZC-76 — conferência SOMENTE LEITURA dos dados de Planos, Landing Page e Guias antes e depois da troca para os
 * módulos da `@nandobfer/integracoes`. Imprime a contagem e um hash de cada documento de `platform_plans`,
 * `landing_versions`, `guides`, `guide_versions` e `guide_views` e a configuração da integração `guides` (janela). A
 * saída antes e depois tem de ser igual: a troca não migra nem reescreve dado.
 *
 * Uso: `npx tsx scripts/verificar-dados-zc76.ts [--mongohost localhost]` (lê o MONGODB_URI do .env).
 */
import "dotenv/config"
import { createHash } from "node:crypto"
import mongoose from "mongoose"
import { replaceMongoHost } from "../src/features/users/services/bootstrap-admin"

const COLLECTIONS = ["platform_plans", "landing_versions", "guides", "guide_versions", "guide_views"] as const

function mongoUri(): string {
    const uri = process.env.MONGODB_URI
    if (!uri) throw new Error("Defina MONGODB_URI no .env")
    const at = process.argv.indexOf("--mongohost")
    const host = at >= 0 ? process.argv[at + 1] : undefined
    return host ? replaceMongoHost(uri, host) : uri
}

const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 16)

async function main() {
    await mongoose.connect(mongoUri())
    const db = mongoose.connection.db!
    for (const name of COLLECTIONS) {
        const docs = await db.collection(name).find({}).sort({ _id: 1 }).toArray()
        console.log(`${name}: ${docs.length} documento(s)`)
        for (const doc of docs) console.log(`  ${String(doc._id)} ${hash(doc)}`)
    }
    const guides = await db.collection("integration_configs").findOne({ integrationId: "guides" })
    console.log(`integration_configs[guides]: ${guides ? hash({ publicValues: guides.publicValues ?? null }) : "sem documento"}`)
    if (guides?.publicValues) console.log(`  janela: ${JSON.stringify({ largura: guides.publicValues.janelaLargura ?? null, altura: guides.publicValues.janelaAltura ?? null })}`)
}

main()
    .catch((error: unknown) => {
        console.error(error instanceof Error ? error.message : error)
        process.exitCode = 1
    })
    .finally(() => void mongoose.disconnect())
