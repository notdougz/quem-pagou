type Filho = Node | string | false | null | undefined

/** Cria elementos só com texto, nunca com HTML: o extrato vem de fora e não pode virar código. */
export function cria<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<Omit<HTMLElementTagNameMap[K], 'style'>> & { dados?: Record<string, string> } = {},
  ...filhos: Filho[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  const { dados, ...resto } = props
  Object.assign(e, resto)
  for (const [k, v] of Object.entries(dados ?? {})) e.dataset[k] = v
  e.append(...filhos.filter((f): f is Node | string => !!f))
  return e
}

export const botao = (texto: string, className: string, faz: () => void) =>
  cria('button', { type: 'button', className, onclick: faz }, texto)

const NS = 'http://www.w3.org/2000/svg'

/** O tique da caneta ao lado da linha do extrato. */
export function visto() {
  const s = document.createElementNS(NS, 'svg')
  s.setAttribute('class', 'visto')
  s.setAttribute('viewBox', '0 0 16 16')
  s.setAttribute('aria-hidden', 'true')
  const p = document.createElementNS(NS, 'path')
  p.setAttribute('d', 'M2 9 L6 14 L14 2')
  s.append(p)
  return s
}
