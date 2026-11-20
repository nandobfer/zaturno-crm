import { AxiosError, AxiosHeaders } from "axios"
import { describe, expect, it } from "vitest"
import { apiErrorMessage } from "@/lib/api"

const config = { headers: new AxiosHeaders() }
const responseError = (status: number, data: unknown) =>
    new AxiosError("falha", String(status), config, null, { status, statusText: "", headers: {}, config, data })

describe("apiErrorMessage", () => {
    it("usa a mensagem pt-BR da ApiResponse", () => {
        expect(apiErrorMessage(responseError(409, { success: false, error: "Vincule ao menos uma filial" }), "padrão")).toBe("Vincule ao menos uma filial")
    })

    it("regressão #203: o 504 da Vercel traz error em objeto e vira a mensagem padrão (objeto no toast derruba a tela)", () => {
        const vercel = responseError(504, { error: { code: "504", message: "An error occurred with your deployment" } })
        expect(apiErrorMessage(vercel, "Não foi possível sincronizar agora.")).toBe("Não foi possível sincronizar agora.")
    })

    it("sem corpo ou fora do axios, usa a mensagem padrão", () => {
        expect(apiErrorMessage(responseError(502, "<html>Bad Gateway</html>"), "padrão")).toBe("padrão")
        expect(apiErrorMessage(new Error("rede"), "padrão")).toBe("padrão")
    })
})
