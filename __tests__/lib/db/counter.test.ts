import { describe, expect, it, vi } from 'vitest'
import { Counter, nextSequence } from '@/lib/db/models/Counter'

describe('Counter.nextSequence', () => {
  it('incrementa com upsert e lê o documento depois da atualização, sem a opção `new` depreciada', async () => {
    const spy = vi.spyOn(Counter, 'findOneAndUpdate').mockReturnValue({ lean: () => Promise.resolve({ seq: 46 }) } as never)
    await expect(nextSequence('quote:empresa')).resolves.toBe(46)
    const options = spy.mock.calls[0]![2] as Record<string, unknown>
    expect(options).toMatchObject({ upsert: true, returnDocument: 'after' })
    expect(options).not.toHaveProperty('new')
  })
})
