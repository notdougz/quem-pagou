import { cria } from './dom'

export interface Entrada {
  rotulo: string
  dica: string
  aceita: string
  botao: string
  texto?: string
  recado?: string
  arquivo: (f: File) => void
  colou: (texto: string) => void
  pronto?: { texto: string; faz: () => void }
}

/** O próprio papel vira o lugar de soltar o arquivo ou colar o texto. */
export function entrada(e: Entrada): HTMLElement {
  const seletor = cria('input', { type: 'file', accept: e.aceita, className: 'escondido', tabIndex: -1, ariaHidden: 'true' })
  seletor.onchange = () => seletor.files?.[0] && e.arquivo(seletor.files[0])
  const area = cria('textarea', { placeholder: e.dica, value: e.texto ?? '', spellcheck: false, ariaLabel: e.rotulo, autocomplete: 'off' })
  const recado = cria('p', { className: 'recado', role: 'alert' }, e.recado ?? '')
  area.oninput = () => e.colou(area.value)
  const caixa = cria(
    'div',
    { className: 'entrada' },
    area,
    recado,
    cria(
      'div',
      { className: 'botoes' },
      cria('button', { type: 'button', className: e.pronto ? 'leve' : 'cheio', onclick: () => seletor.click() }, e.botao),
      e.pronto && cria('button', { type: 'button', className: 'cheio', onclick: e.pronto.faz }, e.pronto.texto),
    ),
    seletor,
  )
  return caixa
}

/** Soltar um arquivo em qualquer ponto do papel. */
export function recebeArquivo(papel: HTMLElement, pega: (f: File) => void) {
  let dentro = 0
  const marca = (n: number) => {
    dentro = Math.max(0, n)
    papel.classList.toggle('solta-aqui', dentro > 0)
  }
  papel.addEventListener('dragenter', (ev) => {
    ev.preventDefault()
    marca(dentro + 1)
  })
  papel.addEventListener('dragleave', () => marca(dentro - 1))
  papel.addEventListener('dragover', (ev) => ev.preventDefault())
  papel.addEventListener('drop', (ev) => {
    ev.preventDefault()
    marca(0)
    const f = ev.dataTransfer?.files[0]
    if (f) pega(f)
  })
}
