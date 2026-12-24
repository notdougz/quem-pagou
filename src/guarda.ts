import type { Memoria } from './motor/casa'

/** Só a lista e quem paga por quem ficam no aparelho. O extrato nunca é guardado. */
const CHAVE = 'quem-pagou'

export interface Guardado {
  lista: string
  memoria: Memoria
}

export function abre(): Guardado | null {
  try {
    const g = JSON.parse(localStorage.getItem(CHAVE) ?? 'null')
    if (!g || typeof g.lista !== 'string' || !g.lista.trim()) return null
    const memoria: Memoria = {}
    for (const [k, v] of Object.entries(g.memoria ?? {})) if (typeof v === 'string') memoria[k] = v
    return { lista: g.lista, memoria }
  } catch {
    return null
  }
}

export function guarda(g: Guardado) {
  try {
    localStorage.setItem(CHAVE, JSON.stringify(g))
  } catch {
    // Navegação anônima sem espaço: o site funciona igual, só não lembra.
  }
}

export function apaga() {
  try {
    localStorage.removeItem(CHAVE)
  } catch {
    /* nada guardado */
  }
}
