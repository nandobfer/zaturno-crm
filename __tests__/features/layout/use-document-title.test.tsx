/** @vitest-environment happy-dom */

import { cleanup, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { useDocumentTitle } from "@/features/layout/hooks/useDocumentTitle"

beforeEach(() => {
    document.title = "Cliente · Zaturno"
})
afterEach(cleanup)

describe("useDocumentTitle — aba com o nome do registro", () => {
    it("com o nome, a aba mostra \"{Nome} · Zaturno\" e acompanha a troca", () => {
        const { rerender } = renderHook(({ name }) => useDocumentTitle(name), { initialProps: { name: "Fazenda Boa Ltda" as string | null } })
        expect(document.title).toBe("Fazenda Boa Ltda · Zaturno")
        rerender({ name: "CMP-0004 · Safra" })
        expect(document.title).toBe("CMP-0004 · Safra · Zaturno")
    })

    it("sem nome (carregando ou vazio), mantém o título genérico da rota", () => {
        renderHook(() => useDocumentTitle(undefined))
        expect(document.title).toBe("Cliente · Zaturno")
        renderHook(() => useDocumentTitle("   "))
        expect(document.title).toBe("Cliente · Zaturno")
    })
})
