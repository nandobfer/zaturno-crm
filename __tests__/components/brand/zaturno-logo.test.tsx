// @vitest-environment happy-dom
import React from "react"
import { afterEach, describe, expect, it } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { ZaturnoLogo } from "@/components/brand/ZaturnoLogo"

afterEach(cleanup)

describe("logo Zaturno", () => {
    it("versão positiva e negativa do logotipo com o descritor CRM", () => {
        render(<ZaturnoLogo tone="negative" height={72} />)
        const img = screen.getByAltText("Zaturno CRM")
        expect(img.getAttribute("src")).toContain("zaturno-crm-negativa.svg")
        expect(img.getAttribute("height")).toBe("72")
        expect(img.getAttribute("width")).toBe(String(Math.round((72 * 456) / 103)))
    })

    it("o símbolo nunca fica abaixo de 32px", () => {
        render(<ZaturnoLogo variant="symbol" height={16} />)
        const img = screen.getByAltText("Zaturno")
        expect(img.getAttribute("src")).toContain("zaturno-simbolo.svg")
        expect(img.getAttribute("height")).toBe("32")
    })
})
