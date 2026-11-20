import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { tableRow } from '@/components/motion/presets'

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walk(path) : name.endsWith('.tsx') ? [path] : []
  })
}

describe('linhas de tabela entram sem deslocamento (#191)', () => {
  it('tableRow só esmaece: deslocada, a linha passa da área de rolagem e a barra pisca ao abrir a tela', () => {
    for (const state of ['hidden', 'visible', 'exit'] as const) {
      const variant = tableRow[state] as Record<string, unknown>
      expect(variant.y).toBeUndefined()
      expect(variant.x).toBeUndefined()
    }
  })

  it('nenhuma motion.tr usa o listItem (que desloca a linha)', () => {
    const offenders = walk(join(process.cwd(), 'src')).filter((file) => /<motion\.tr\b[^>]*variants=\{listItem\}/.test(readFileSync(file, 'utf8')))
    expect(offenders).toEqual([])
  })
})
