import { readdirSync } from 'fs'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import { isReservedSlug, RESERVED_SLUGS } from '@/lib/companies/reserved-slugs'

/** Segmentos estáticos de primeiro nível (ignora grupos `(x)` e dinâmicos `[x]`). */
function topLevelSegments(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    if (entry.name.startsWith('[')) continue
    if (entry.name.startsWith('(')) out.push(...topLevelSegments(join(dir, entry.name)))
    else out.push(entry.name)
  }
  return out
}

describe('slugs reservados', () => {
  it('nenhuma empresa pode usar um segmento estático de src/app ou src/app/api', () => {
    const app = join(process.cwd(), 'src/app')
    const segments = [...topLevelSegments(app), ...topLevelSegments(join(app, 'api'))]
    const missing = segments.filter((segment) => !isReservedSlug(segment))
    expect(missing).toEqual([])
  })

  it('compara sem diferenciar maiúsculas e espaços', () => {
    expect(isReservedSlug(' API ')).toBe(true)
    expect(isReservedSlug('acme')).toBe(false)
    expect(RESERVED_SLUGS).toContain('cadastros')
  })

  it('reserva "aprender" (área dos alunos do Aprender, /aprender)', () => {
    expect(isReservedSlug('aprender')).toBe(true)
    expect(isReservedSlug(' Aprender ')).toBe(true)
  })

  it('reserva "forgot-password" e "reset-password" (Esqueci minha senha e a página do link, ZC-78)', () => {
    expect(isReservedSlug('forgot-password')).toBe(true)
    expect(isReservedSlug('reset-password')).toBe(true)
  })

  it('reserva "assinar" (continuação da assinatura depois de entrar, /assinar, ZC-23)', () => {
    expect(isReservedSlug('assinar')).toBe(true)
  })
})
