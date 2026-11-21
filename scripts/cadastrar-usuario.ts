/**
 * Cadastra um usuário no CRM (conta com senha + perfil + atribuição em `users.atribuicao`). Nenhum e-mail
 * é enviado.
 *
 *   npx tsx scripts/cadastrar-usuario.ts --email ana@empresa.com --perfil vendedor --celular 41999999999 [--senha 'S3nh@forte'] [--empresa acme] \
 *     [--filiais 001,002 | --todas-filiais] [--nome Ana] [--sobrenome Souza] [--mongohost 127.0.0.1]
 *
 * --perfil: slug ou nome do perfil (ex.: vendedor, "Gerente"). --empresa: slug da empresa (opcional; sem
 * ela o usuário é criado sem vínculo com empresa e pode ser vinculado depois em /administracao/usuarios).
 * --filiais: códigos das filiais da empresa, separados por vírgula. --todas-filiais: vincula todas as
 * regionais e todas as filiais da empresa (filial nova numa regional vinculada entra sozinha). Filiais
 * exigem empresa: sem --empresa o script pergunta a empresa e, vazio, encerra. Perfil que restringe por
 * filial (Gerente, Vendedor) sem filial vinculada não vê dados: o script avisa.
 *
 * --celular: obrigatório para criar o usuário; usuário que já existe só tem o celular do CRM atualizado.
 * Usuário que já existe ganha o perfil e o vínculo, mantendo o que tinha.
 * --senha: senha do login (mín. 8). Para criar, sem --senha o script pergunta com o eco desligado. Para
 * quem já existe, a senha só é redefinida quando --senha é informado (rodar de novo não troca a senha).
 *
 * Docker: docker compose --profile dev run --rm app-dev npx tsx scripts/cadastrar-usuario.ts ...
 *
 * O que faltar é perguntado no terminal. Idempotente. Requer MONGODB_URI (.env).
 */
import "dotenv/config"
import readline from "node:readline/promises"
import { stdin as input, stdout as output } from "node:process"
import mongoose from "mongoose"
import { PASSWORD_MIN_LENGTH } from "../src/features/auth/schemas"
import { askNewPassword } from "./lib/ask-password"
import { BootstrapAdminError, profileExists, provisionUser, replaceMongoHost } from "../src/features/users/services/bootstrap-admin"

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
    const role = args.perfil ?? (await ask("Perfil (slug ou nome): "))
    const wantsBranches = Boolean(args.filiais) || process.argv.includes("--todas-filiais")
    const companySlug = (args.empresa ?? (await ask(wantsBranches ? "Empresa (slug) das filiais: " : "Empresa (slug, vazio = sem vínculo): "))).trim()
    if (wantsBranches && !companySlug) throw new BootstrapAdminError("Informe a empresa das filiais")
    const existing = await profileExists(email)
    const firstName = existing ? undefined : args.nome ?? (await ask("Nome: "))
    const lastName = existing ? undefined : args.sobrenome ?? (await ask("Sobrenome: "))
    const telefone = existing ? args.celular : args.celular ?? (await ask("Celular com DDD: "))
    const senha = existing ? args.senha : args.senha ?? (await askNewPassword(PASSWORD_MIN_LENGTH))

    const result = await provisionUser({
        email,
        firstName,
        lastName,
        telefone,
        senha,
        role,
        companySlug,
        branchCodes: args.filiais?.split(","),
        allBranches: process.argv.includes("--todas-filiais"),
        origem: "cadastrar-usuario",
    })

    console.log(result.created ? "Usuário criado (nenhum e-mail enviado): já pode entrar com o e-mail e a senha." : "Usuário já existia: perfil e vínculo acrescentados.")
    if (result.passwordReset) console.log("Senha redefinida (--senha).")
    console.log(
        result.companyLinked
            ? `Perfil: ${result.roleName} · empresa: ${companySlug} · ${result.linkedRegions} regional(is) e ${result.linkedBranches} filial(is) vinculadas`
            : `Perfil: ${result.roleName} · sem empresa vinculada (vincule em /administracao/usuarios quando necessário)`,
    )
    if (result.branchScopeEmpty) console.log(`Atenção: o perfil ${result.roleName} restringe por filial e o usuário está sem filial — vincule em /administracao/usuarios ou rode de novo com --filiais.`)
}

main()
    .catch((error: unknown) => {
        console.error(error instanceof BootstrapAdminError ? `Erro: ${error.message}` : error)
        process.exitCode = 1
    })
    .finally(() => void mongoose.disconnect())
