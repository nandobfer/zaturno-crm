/**
 * Cria (ou promove) o administrador inicial do CRM no Mongo (conta com senha + perfil + atribuição em
 * `users.atribuicao`). Ao terminar, o administrador entra no CRM com o e-mail e a senha informados.
 *
 *   npx tsx scripts/bootstrap-admin.ts --email admin@empresa.com --firstname Ana --lastname Souza \
 *     --celular 41999999999 [--senha 'S3nh@forte'] [--company acme] [--mongohost 127.0.0.1]
 *
 * --senha: senha do login (mín. 8). Para criar, sem --senha o script pergunta com o eco desligado. Para
 * quem já existe, a senha só é redefinida quando --senha é informado (rodar de novo não troca a senha).
 *
 * --mongohost: troca só o host do MONGODB_URI do .env (ex.: rodar fora do Docker, onde o nome do
 * container do Mongo não resolve). Mantém credenciais, porta, banco e opções.
 *
 * Docker: docker compose --profile dev run --rm app-dev npx tsx scripts/bootstrap-admin.ts ...
 *
 * O que faltar é perguntado no terminal. Idempotente: rodar de novo não duplica nada.
 * Requer MONGODB_URI (lido do .env).
 */
import "dotenv/config"
import readline from "node:readline/promises"
import { stdin as input, stdout as output } from "node:process"
import mongoose from "mongoose"
import { PASSWORD_MIN_LENGTH } from "../src/features/auth/schemas"
import { askNewPassword } from "./lib/ask-password"
import { bootstrapAdmin, BootstrapAdminError, profileExists, replaceMongoHost } from "../src/features/users/services/bootstrap-admin"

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

async function ask(question: string): Promise<string> {
    const rl = readline.createInterface({ input, output })
    const answer = await rl.question(question)
    rl.close()
    return answer.trim()
}

function requireEnv(name: string): string {
    const value = process.env[name]
    if (!value) throw new BootstrapAdminError(`Defina ${name} no .env`)
    return value
}

async function main() {
    const mongoUri = requireEnv("MONGODB_URI")
    const args = parseArgs(process.argv.slice(2))
    if (args.mongohost) {
        process.env.MONGODB_URI = replaceMongoHost(mongoUri, args.mongohost)
        console.log(`Mongo: usando o host ${args.mongohost}`)
    }

    const email = (args.email ?? (await ask("E-mail: "))).toLowerCase()
    const existing = await profileExists(email)
    const firstName = existing ? undefined : args.firstname ?? (await ask("Nome: "))
    const lastName = existing ? undefined : args.lastname ?? (await ask("Sobrenome: "))

    const telefone = existing ? args.celular : args.celular ?? (await ask("Celular com DDD: "))
    const senha = existing ? args.senha : args.senha ?? (await askNewPassword(PASSWORD_MIN_LENGTH))

    const result = await bootstrapAdmin({ email, firstName, lastName, telefone, senha, companySlug: args.company })

    console.log(result.created ? "Usuário criado: já pode entrar no CRM com o e-mail e a senha informados." : "Usuário já existia: promovido a Administrador.")
    if (result.passwordReset) console.log("Senha redefinida (--senha).")
    console.log(result.companyLinked ? "Vinculado à empresa informada." : "Sem empresa vinculada: crie a empresa em /cadastros/empresas e vincule-se em /cadastros/usuarios.")
}

main()
    .catch((error: unknown) => {
        console.error(error instanceof BootstrapAdminError ? `Erro: ${error.message}` : error)
        process.exitCode = 1
    })
    .finally(() => void mongoose.disconnect())
