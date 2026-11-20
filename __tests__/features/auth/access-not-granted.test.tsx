/** @vitest-environment happy-dom */

import React from "react"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { framerMotionMock } from "../../helpers/framer-motion"

const mocks = vi.hoisted(() => ({ signOut: vi.fn() }))

vi.mock("framer-motion", () => framerMotionMock())
vi.mock("@/features/auth/session-client", () => ({ signOut: mocks.signOut, useSessionStatus: () => "authenticated" }))
vi.mock("@/features/layout/components/topbar/BlockedTopBar", () => ({ BlockedTopBar: () => <header>Cabeçalho</header> }))

import { AccessNotGranted } from "@/features/auth/components/AccessNotGranted"

afterEach(() => {
    cleanup()
    vi.clearAllMocks()
})

describe("AccessNotGranted", () => {
    it("orienta a falar com o administrador", () => {
        render(<AccessNotGranted />)
        expect(screen.getByText("Acesso não liberado")).toBeTruthy()
        expect(screen.getByText("Seu acesso ao CRM ainda não foi liberado. Fale com o administrador.")).toBeTruthy()
    })

    it("não repete a conta no corpo: ela fica no menu do usuário do cabeçalho", () => {
        render(<AccessNotGranted />)
        expect(screen.getByText("Cabeçalho")).toBeTruthy()
        expect(screen.queryByText("ana@example.com")).toBeNull()
        expect(screen.queryByText(/Você entrou como/)).toBeNull()
        expect(screen.queryByRole("button", { name: "Tentar novamente" })).toBeNull()
    })

    it("Sair encerra a sessão e leva ao login", () => {
        render(<AccessNotGranted />)
        fireEvent.click(screen.getByRole("button", { name: "Sair" }))
        expect(mocks.signOut).toHaveBeenCalled()
    })

    it("o botão Sair tem destaque (cor primária) e ocupa a largura do texto", () => {
        render(<AccessNotGranted />)
        const button = screen.getByRole("button", { name: "Sair" })
        expect(button.classList.contains("bg-primary")).toBe(true)
        expect(button.classList.contains("w-full")).toBe(true)
        expect(button.classList.contains("border-input")).toBe(false)
    })

    it("é Client Component: o ícone (componente) não pode ser passado do servidor ao AccessBlockedScreen", () => {
        const source = readFileSync(resolve(process.cwd(), "src/features/auth/components/AccessNotGranted.tsx"), "utf8")
        expect(source.trimStart().startsWith('"use client"')).toBe(true)
    })
})
