/**
 * Pergunta uma senha no terminal com o eco desligado (nada do que é digitado aparece). Pede a
 * confirmação e repete até as duas conferirem e a senha ter o tamanho mínimo.
 */
import readline from "node:readline"
import { stdin, stdout } from "node:process"

function askHidden(question: string): Promise<string> {
    return new Promise((resolve) => {
        const rl = readline.createInterface({ input: stdin, output: stdout, terminal: true })
        const output = rl as unknown as { _writeToOutput: (text: string) => void }
        let prompted = false
        output._writeToOutput = (text: string) => {
            // Só o texto da pergunta é escrito; as teclas digitadas não ecoam.
            if (!prompted) {
                stdout.write(text)
                prompted = true
            }
        }
        rl.question(question, (answer) => {
            rl.close()
            stdout.write("\n")
            resolve(answer)
        })
    })
}

export async function askNewPassword(minLength: number): Promise<string> {
    for (;;) {
        const senha = await askHidden(`Senha (mín. ${minLength} caracteres): `)
        if (senha.length < minLength) {
            console.log(`A senha precisa ter no mínimo ${minLength} caracteres.`)
            continue
        }
        const confirmacao = await askHidden("Confirmar senha: ")
        if (senha === confirmacao) return senha
        console.log("As senhas não conferem.")
    }
}
