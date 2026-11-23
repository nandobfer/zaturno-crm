// @vitest-environment happy-dom
import React from "react"
import { afterEach, describe, expect, it } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { ZaturnoLogo } from "@/components/brand/ZaturnoLogo"
import { PlatformBrandProvider } from "@/features/platform-theme/components/PlatformBrandProvider"
import { platformBrandUrls } from "@/lib/platform-theme/assets"

afterEach(cleanup)

const withBrand = (ui: React.ReactElement, versions: Parameters<typeof platformBrandUrls>[0]) => render(<PlatformBrandProvider urls={platformBrandUrls(versions)}>{ui}</PlatformBrandProvider>)

describe("logo Zaturno (arquivos da integração Tema)", () => {
    it("de fábrica: logo com nome branco sobre fundo escuro, na altura pedida e com a proporção do arquivo", () => {
        render(<ZaturnoLogo tone="negative" height={48} />)
        const img = screen.getByAltText("Zaturno CRM")
        expect(img.getAttribute("src")).toContain("/brand/zaturno-logo-nome.webp")
        expect(img.getAttribute("height")).toBe("48")
        expect(img.getAttribute("width")).toBe(String(Math.round((48 * 959) / 96)))
    })

    it("sobre fundo claro, de fábrica, usa a versão escura do logo", () => {
        render(<ZaturnoLogo variant="horizontal" tone="positive" height={30} />)
        const img = screen.getByAltText("Zaturno")
        expect(img.getAttribute("src")).toContain("/brand/zaturno-logo-nome-escuro.webp")
        expect(img.classList.contains("brightness-0")).toBe(false)
    })

    it("o símbolo é o ícone transparente e nunca fica abaixo de 32px", () => {
        render(<ZaturnoLogo variant="symbol" tone="negative" height={16} />)
        const img = screen.getByAltText("Zaturno")
        expect(img.getAttribute("src")).toContain("/brand/zaturno-icone-transparente.webp")
        expect(img.getAttribute("height")).toBe("32")
    })

    it("superfície decorativa pequena pode passar o próprio piso (avatar do assistente)", () => {
        render(<ZaturnoLogo variant="symbol" tone="negative" height={16} minHeight={0} />)
        const img = screen.getByAltText("Zaturno")
        expect(img.getAttribute("height")).toBe("16")
        expect(img.getAttribute("width")).toBe(String(Math.round((16 * 882) / 555)))
    })

    it("logo enviado sem versão para fundo claro: no fundo claro, o enviado escurecido (não some no branco)", () => {
        withBrand(<ZaturnoLogo variant="horizontal" tone="positive" />, { logoNome: "2026-11-20T10:00:00.000Z" })
        const img = screen.getByAltText("Zaturno")
        expect(img.getAttribute("src")).toContain("/api/platform-theme/assets/logoNome?v=")
        expect(img.classList.contains("brightness-0")).toBe(true)
    })

    it("com versão para fundo claro enviada, ela vale no fundo claro", () => {
        withBrand(<ZaturnoLogo variant="symbol" tone="positive" />, { iconeTransparente: "a", iconeTransparenteClaro: "b" })
        const img = screen.getByAltText("Zaturno")
        expect(img.getAttribute("src")).toContain("/api/platform-theme/assets/iconeTransparenteClaro?v=b")
        expect(img.classList.contains("brightness-0")).toBe(false)
    })

    it("tone auto: as duas versões montadas, marcadas para o CSS escolher pelo fundo", () => {
        render(<ZaturnoLogo variant="horizontal" tone="auto" />)
        expect(screen.getByTestId("zaturno-logo-light").classList.contains("zt-logo-light")).toBe(true)
        expect(screen.getByTestId("zaturno-logo-dark").classList.contains("zt-logo-dark")).toBe(true)
        expect(screen.getAllByAltText("Zaturno")).toHaveLength(2)
    })
})
