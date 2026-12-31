/**
 * Avaliador mínimo de filtros do MongoDB para os mocks de modelo nos testes: `$and`, `$or`, `$nor`,
 * `$in`, `$nin`, `$ne`, `$eq`, `$gt`, `$gte`, `$lt`, `$lte`, `$regex` (+ `$options`), `$type` (tipo JS), `$not`, `RegExp`, `null` (campo ausente ou nulo)
 * campos lista (igualdade com algum elemento) e caminhos com ponto. ObjectId e Date comparam pelo valor. Também ordena (`sort`) como o Mongo.
 */

type Doc = Record<string, unknown>

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !(value instanceof Date) && !(value instanceof RegExp) && !Array.isArray(value) && !('_bsontype' in (value as object))

/** Valor comparável: ObjectId → string, Date → número. */
function norm(value: unknown): unknown {
  if (value === undefined) return null
  if (value instanceof Date) return value.getTime()
  if (value && typeof value === 'object' && '_bsontype' in (value as object)) return String(value)
  return value
}

function get(doc: Doc, path: string): unknown {
  return path.split('.').reduce<unknown>((current, key) => {
    // Lista de subdocumentos (`related.id`): os valores do campo em cada item, como o Mongo.
    if (Array.isArray(current) && !/^\d+$/.test(key)) return current.map((item) => (item && typeof item === 'object' ? (item as Doc)[key] : undefined))
    return current && typeof current === 'object' ? (current as Doc)[key] : undefined
  }, doc)
}

function compare(a: unknown, b: unknown): number {
  const left = norm(a)
  const right = norm(b)
  if (left === right) return 0
  if (left === null) return -1
  if (right === null) return 1
  return (left as number) < (right as number) ? -1 : 1
}

function matchValue(actual: unknown, condition: unknown): boolean {
  const operator = isPlainObject(condition) && Object.keys(condition).some((key) => key.startsWith('$'))
  // Campo lista: igualdade (e `$in`, que usa a igualdade) vale se algum elemento casar, como no Mongo.
  if (Array.isArray(actual) && !operator && !Array.isArray(condition)) return actual.some((item) => matchValue(item, condition))
  if (condition instanceof RegExp) return typeof actual === 'string' && condition.test(actual)
  if (isPlainObject(condition) && Object.keys(condition).some((key) => key.startsWith('$'))) {
    return Object.entries(condition).every(([op, expected]) => {
      switch (op) {
        case '$in':
          return (expected as unknown[]).some((value) => matchValue(actual, value))
        case '$nin':
          return !(expected as unknown[]).some((value) => matchValue(actual, value))
        case '$ne':
          return !matchValue(actual, expected)
        case '$eq':
          return matchValue(actual, expected)
        case '$gt':
          return norm(actual) !== null && compare(actual, expected) > 0
        case '$gte':
          return norm(actual) !== null && compare(actual, expected) >= 0
        case '$lt':
          return norm(actual) !== null && compare(actual, expected) < 0
        case '$lte':
          return norm(actual) !== null && compare(actual, expected) <= 0
        case '$regex':
          return typeof actual === 'string' && new RegExp(expected as string, (condition.$options as string | undefined) ?? '').test(actual)
        case '$options':
          return true
        case '$type':
          if (expected === 'objectId') return (actual as { _bsontype?: string } | null | undefined)?._bsontype === 'ObjectId'
          if (expected === 'date') return actual instanceof Date
          return typeof actual === expected
        case '$exists':
          return (actual !== undefined) === expected
        case '$not':
          return !matchValue(actual, expected)
        default:
          throw new Error(`Operador não suportado no mock: ${op}`)
      }
    })
  }
  if (condition instanceof RegExp) return false
  return norm(actual) === norm(condition)
}

export function matchesFilter(doc: Doc, filter: Record<string, unknown>): boolean {
  return Object.entries(filter).every(([key, condition]) => {
    if (key === '$and') return (condition as Doc[]).every((part) => matchesFilter(doc, part))
    if (key === '$or') return (condition as Doc[]).some((part) => matchesFilter(doc, part))
    if (key === '$nor') return !(condition as Doc[]).some((part) => matchesFilter(doc, part))
    return matchValue(get(doc, key), condition)
  })
}

export function sortDocs<T extends Doc>(docs: T[], sort: Record<string, 1 | -1>): T[] {
  return [...docs].sort((a, b) => {
    for (const [key, direction] of Object.entries(sort)) {
      const result = compare(get(a, key), get(b, key))
      if (result !== 0) return result * direction
    }
    return 0
  })
}

/** Consulta encadeável (`find`) sobre `docs`: filtra, ordena, pula e limita. */
export function findChain<T extends Doc>(docs: () => T[], filter: Record<string, unknown>) {
  let sort: Record<string, 1 | -1> = {}
  let skip = 0
  let limit = Infinity
  const query = {
    select: () => query,
    sort: (value: Record<string, 1 | -1>) => ((sort = value), query),
    skip: (value: number) => ((skip = value), query),
    limit: (value: number) => ((limit = value), query),
    lean: () => Promise.resolve(sortDocs(docs().filter((doc) => matchesFilter(doc, filter)), sort).slice(skip, skip + limit)),
  }
  return query
}
