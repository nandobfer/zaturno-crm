import { describe, expect, it } from 'vitest'
import { cn } from '@/lib/zaturno/utils'

/**
 * `eyebrow` é utilitário próprio do DS (tamanho, linha, peso, espaçamento). Sem o grupo no tailwind-merge, o rótulo dos
 * filtros (`<Label className="eyebrow">`) mantinha o text-heading-xsmall do Label e aparecia com 16px.
 */
describe('cn com eyebrow', () => {
    it('eyebrow depois substitui o tamanho do texto e mantém a cor', () => {
        expect(cn('text-heading-xsmall text-default', 'eyebrow text-subtlest')).toBe('eyebrow text-subtlest')
    })

    it('tamanho depois substitui o eyebrow', () => {
        expect(cn('eyebrow', 'text-body')).toBe('text-body')
    })
})
