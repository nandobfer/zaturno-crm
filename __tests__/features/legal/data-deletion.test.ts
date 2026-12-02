import { describe, expect, it } from 'vitest'
import { CONTACT_EMAIL, DATA_DELETION_CONTENT, DATA_DELETION_SUBJECT, buildDeletionMailto } from '@/features/legal/data-deletion'

/** Pedido de exclusão de conta e de dados por e-mail (ZC-80). */

const parse = (href: string) => {
  const url = new URL(href)
  return { to: url.pathname, subject: url.searchParams.get('subject'), body: url.searchParams.get('body') ?? '' }
}

describe('buildDeletionMailto', () => {
  it('com o e-mail da conta: destinatário, assunto e corpo identificando quem pede', () => {
    const mail = parse(buildDeletionMailto('ana@acme.com'))
    expect(mail.to).toBe(CONTACT_EMAIL)
    expect(mail.subject).toBe(DATA_DELETION_SUBJECT)
    expect(mail.body).toContain('E-mail da conta: ana@acme.com')
    expect(mail.body).toContain('empresa')
  })

  it('sem e-mail (página pública): pede para informar o e-mail cadastrado; nada cru na URL', () => {
    const href = buildDeletionMailto(null)
    expect(href).not.toMatch(/\s/)
    expect(parse(href).body).toContain('(informe o e-mail cadastrado)')
    expect(parse(buildDeletionMailto('   ')).body).toContain('(informe o e-mail cadastrado)')
  })
})

describe('DATA_DELETION_CONTENT', () => {
  it('promete prazo de 15 dias, o canal oficial e o que é preservado por lei', () => {
    const texto = JSON.stringify(DATA_DELETION_CONTENT)
    expect(texto).toContain('15 dias')
    expect(texto).toContain(CONTACT_EMAIL)
    expect(DATA_DELETION_CONTENT.preservados.some((item) => item.includes('auditoria'))).toBe(true)
  })
})
