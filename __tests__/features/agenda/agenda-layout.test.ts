import { describe, expect, it } from 'vitest'
import { brasiliaMinutes } from '@/features/agenda/utils/brasilia-time'
import { resizedEnd, resizePreviewHeight } from '@/features/agenda/utils/layout'

describe('Agenda: ajustar o fim pela borda (resizedEnd)', () => {
  it('anda de 15 em 15 minutos a partir do fim atual', () => {
    expect(resizedEnd('14:00', '14:10', 15)).toBe('14:25')
    expect(resizedEnd('14:00', '14:10', 30)).toBe('14:40')
    expect(resizedEnd('14:00', '15:00', 60)).toBe('16:00')
    expect(resizedEnd('14:00', '15:00', -30)).toBe('14:30')
  })

  it('menos de meio passo não muda o fim', () => {
    expect(resizedEnd('14:00', '14:10', 7)).toBe('14:10')
    expect(resizedEnd('14:00', '14:05', -7)).toBe('14:05')
  })

  it('encolher para no mínimo de 1 slot depois do início', () => {
    expect(resizedEnd('14:00', '15:00', -120)).toBe('14:15')
  })

  it('esticar para nas 22h', () => {
    expect(resizedEnd('20:00', '21:00', 180)).toBe('22:00')
  })

  it('fim gravado depois das 22h não é encurtado ao esticar', () => {
    expect(resizedEnd('21:00', '22:30', 30)).toBe('22:30')
    expect(resizedEnd('21:00', '22:30', -30)).toBe('22:00')
  })
})

describe('Agenda: prévia contínua do ajuste (resizePreviewHeight)', () => {
  it('segue o ponteiro sem degraus', () => {
    expect(resizePreviewHeight('14:00', '15:00', 10, 48)).toBe(58)
    expect(resizePreviewHeight('14:00', '15:00', -7, 48)).toBe(41)
  })

  it('fica entre 1 slot (com o piso de 20 px) e as 22h', () => {
    expect(resizePreviewHeight('14:00', '15:00', -500, 48)).toBe(20)
    expect(resizePreviewHeight('21:00', '21:30', 500, 48)).toBe(48)
  })
})

describe('brasiliaMinutes', () => {
  it('converte o instante para minutos de Brasília (UTC-3)', () => {
    expect(brasiliaMinutes(new Date('2026-11-24T12:34:00.000Z'))).toBe(9 * 60 + 34)
    expect(brasiliaMinutes(new Date('2026-11-24T02:00:00.000Z'))).toBe(23 * 60)
  })
})
