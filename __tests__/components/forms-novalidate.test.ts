import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return tsxFiles(path)
    return path.endsWith('.tsx') ? [path] : []
  })
}

describe('validação do navegador (#76)', () => {
  it('todo <form> tem noValidate: o balão do navegador nunca aparece, só o erro do sistema', () => {
    const missing: string[] = []
    for (const file of tsxFiles(join(process.cwd(), 'src'))) {
      const source = readFileSync(file, 'utf8')
      // Abertura de <form ...> em JSX (atributos podem ter arrow functions com ">").
      for (const match of source.matchAll(/<form\s(?:=>|[^>])*?\/?>/g)) {
        if (!/\bnoValidate\b/.test(match[0])) missing.push(`${file.replace(process.cwd(), '')}: ${match[0].slice(0, 80)}`)
      }
    }
    expect(missing).toEqual([])
  })
})
