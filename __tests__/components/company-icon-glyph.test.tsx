/** @vitest-environment happy-dom */

import React from 'react'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('lucide-react/dynamic', () => ({
  DynamicIcon: ({ name }: { name: string }) => <svg data-icon-name={name} data-dynamic="true" />,
}))

import { CompanyIconGlyph } from '@/components/crm/company-icon-glyph'

afterEach(cleanup)

const source = (file: string) => readFileSync(path.join(process.cwd(), file), 'utf8')
const staticImports = (code: string) => [...code.matchAll(/^import\s[^;]*?from\s+["']([^"']+)["']/gm)].filter((match) => !/^import\s+type\s/.test(match[0])).map((match) => match[1])

describe('ícone da empresa desenhado na casca (ZC-22)', () => {
  it('apelido antigo e ícones dele saem estáticos, sem carregar nada', () => {
    const { container } = render(<CompanyIconGlyph icone="trator" />)
    expect(container.querySelector('[data-icon-name="tractor"]')).toBeTruthy()
    expect(container.querySelector('[data-dynamic]')).toBeNull()
    cleanup()
    expect(render(<CompanyIconGlyph />).container.querySelector('[data-icon-name="building-2"]')).toBeTruthy()
  })

  it('demais ícones do lucide carregam sob demanda; nome desconhecido vira o prédio', async () => {
    const rocket = render(<CompanyIconGlyph icone="rocket" />)
    await vi.waitFor(() => expect(rocket.container.querySelector('[data-icon-name="rocket"][data-dynamic]')).toBeTruthy())
    cleanup()
    const unknown = render(<CompanyIconGlyph icone="foguete" />)
    await vi.waitFor(() => expect(unknown.container.querySelector('[data-icon-name="building-2"]')).toBeTruthy())
  })

  it('a casca não leva a lista dos 2 mil nomes nem o mapa do DynamicIcon (só o pedaço sob demanda)', () => {
    const forbidden = ['lucide-react/dynamic', '@/lib/companies/lucide-icon-names', '@/lib/companies/icon-catalog', '@/lib/companies/identity', './lucide-icon-names', './icon-catalog']
    for (const file of ['src/components/crm/company-icon-glyph.tsx', 'src/lib/companies/icon-aliases.ts', 'src/lib/companies/identity.ts']) {
      expect(staticImports(source(file)).filter((module) => forbidden.includes(module!)), file).toEqual([])
    }
    expect(source('src/components/crm/company-icon-glyph.tsx')).toContain('import("./company-dynamic-icon")')
  })
})
