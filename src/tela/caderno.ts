import { emDiaMes } from '../ler/data'
import { emReais } from '../ler/dinheiro'
import type { Duvida, Pago, Resultado } from '../motor/casa'
import type { Cobranca } from '../tipos'
import { botao, cria } from './dom'

export interface Acoes {
  baixa: (lancamento: number, cobrancas: number[]) => void
  recusa: (lancamento: number, cobrancas: number[]) => void
  desfaz: (lancamentos: number[]) => void
  baixaTodas: (duvidas: Duvida[]) => void
}

const soma = (l: Cobranca[]) => l.reduce((s, c) => s + c.valor, 0)
const pessoas = (n: number) => (n === 1 ? '1 pessoa' : `${n} pessoas`)
const nomes = (l: Cobranca[]) => l.map((c) => c.nome).join(' e ')
const alguem = (t: string) => t || 'alguém sem nome no extrato'

/** Uma dúvida mora na linha da pessoa que ela sugere. Sem sugestão pelo nome, vai para o fim. */
export function separa(r: Resultado) {
  const naLinha = new Map<number, Duvida>()
  const soltas: Duvida[] = []
  for (const d of r.duvidas) {
    const o = d.opcoes[0]
    if (o.peloNome && !o.cobrancas.some((c) => naLinha.has(c.id))) o.cobrancas.forEach((c) => naLinha.set(c.id, d))
    else soltas.push(d)
  }
  const faltam = r.faltam.filter((c) => !naLinha.has(c.id))
  return { naLinha, soltas, faltam }
}

/** `fim` é o último dia do extrato: quem vence depois dele ainda não está devendo. */
export function caderno(r: Resultado, fim: number, novos: Set<number>, acoes: Acoes): DocumentFragment {
  const { naLinha, soltas, faltam } = separa(r)
  const perguntas = [...new Set(naLinha.values())]
  const tudo = document.createDocumentFragment()
  tudo.append(placar(faltam, perguntas.length + soltas.length))

  const folha = cria('ul', { className: 'folha' })
  const seguras = perguntas.filter((d) => soma(d.opcoes[0].cobrancas) <= d.lancamento.valor)
  if (seguras.length > 3)
    folha.append(
      cria('li', { className: 'todas' }, botao(`Dar baixa nas ${seguras.length} sugestões`, 'leve', () => acoes.baixaTodas(seguras))),
    )
  for (const d of perguntas) folha.append(linhaDeDuvida(d, acoes))
  for (const c of faltam) folha.append(linhaDeFalta(c, fim, r.avisos.get(c.id)))
  r.pagos.forEach((p, i) => folha.append(linhaPaga(p, i, novos.has(p.cobranca.id), acoes)))
  tudo.append(folha)
  if (soltas.length) tudo.append(semDono(soltas, r.faltam, acoes))
  return tudo
}

function placar(faltam: Cobranca[], duvidas: number): HTMLElement {
  const texto = faltam.length ? `${faltam.length === 1 ? 'Falta' : 'Faltam'} ${pessoas(faltam.length)}, ${emReais(soma(faltam))}` : duvidas ? 'Falta só conferir' : 'Todo mundo pagou'
  return cria(
    'p',
    { className: 'placar', role: 'status' },
    cria('strong', {}, texto),
    duvidas > 0 && cria('span', {}, duvidas === 1 ? '1 dúvida para você resolver' : `${duvidas} dúvidas para você resolver`),
  )
}

const linha = (classe: string, c: Cobranca, lancamentos: number[], ...resto: (Node | string | false)[]) =>
  cria('li', { className: classe, dados: { linhas: lancamentos.join(' ') } }, ...resto, cria('span', { className: 'valor' }, emReais(c.valor)))

function linhaDeFalta(c: Cobranca, fim: number, aviso?: string) {
  const vence = c.vence === null ? '' : `${c.vence > fim ? 'Vence' : 'Venceu'} em ${emDiaMes(c.vence)}`
  return linha('falta', c, [], cria('span', { className: 'nome' }, c.nome), cria('span', { className: 'nota' }, aviso ?? vence))
}

function linhaPaga(p: Pago, i: number, novo: boolean, acoes: Acoes) {
  const ids = p.lancamentos.map((l) => l.id)
  const quando = p.lancamentos[0].dia
  const nota = p.porque || (quando === null ? 'Pagou' : `Pagou em ${emDiaMes(quando)}`)
  const li = linha(
    `pago${novo ? ' novo' : ''}`,
    p.cobranca,
    ids,
    cria('span', { className: 'nome' }, cria('s', {}, p.cobranca.nome)),
    cria('span', { className: 'nota' }, nota, p.confirmado && botao('desfazer', 'desfazer', () => acoes.desfaz(ids))),
  )
  li.style.setProperty('--vez', String(Math.min(i, 14)))
  return li
}

function linhaDeDuvida(d: Duvida, acoes: Acoes) {
  const o = d.opcoes[0]
  const { valor, dia, id } = d.lancamento
  const ids = o.cobrancas.map((c) => c.id)
  const menos = valor < soma(o.cobrancas)
  const quando = dia === null ? '' : ` em ${emDiaMes(dia)}`
  return cria(
    'li',
    { className: 'duvida', dados: { linhas: String(id) } },
    cria('span', { className: 'nome' }, nomes(o.cobrancas)),
    cria('span', { className: 'valor' }, emReais(soma(o.cobrancas))),
    cria(
      'div',
      { className: 'pergunta' },
      cria('p', {}, `Caiu ${emReais(valor)} de ${alguem(d.pagador)}${quando}. ${o.porque}.`),
      cria(
        'div',
        { className: 'botoes' },
        botao(menos ? 'Aceitar assim' : 'Dar baixa', menos ? 'leve' : 'cheio', () => acoes.baixa(id, ids)),
        botao(menos ? 'Ainda deve' : 'Não é', 'leve', () => acoes.recusa(id, ids)),
      ),
    ),
  )
}

const MOSTRA = 4

/** Entradas com o valor de alguém da lista, mas com um nome que não diz nada. */
function semDono(duvidas: Duvida[], abertas: Cobranca[], acoes: Acoes) {
  const ul = cria('ul')
  const linhas = duvidas.map((d) => {
    const { valor, dia, id } = d.lancamento
    const quem = `${emReais(valor)} de ${alguem(d.pagador)}${dia === null ? '' : `, ${emDiaMes(dia)}`}`
    const mesmos = new Set(d.opcoes.map((o) => o.cobrancas[0].id))
    const opcao = (c: Cobranca) => cria('option', { value: String(c.id) }, `${c.nome}, ${emReais(c.valor)}`)
    const outros = abertas.filter((c) => !mesmos.has(c.id))
    const escolha = cria(
      'select',
      { ariaLabel: `De quem é ${quem}?` },
      cria('option', { value: '' }, 'De quem é?'),
      cria('option', { value: 'nao' }, 'Não é da lista'),
      cria('optgroup', { label: 'Mesmo valor' }, ...abertas.filter((c) => mesmos.has(c.id)).map(opcao)),
      outros.length > 0 && cria('optgroup', { label: 'Outros' }, ...outros.map(opcao)),
    )
    escolha.onchange = () => escolha.value && acoes.baixa(id, escolha.value === 'nao' ? [] : [+escolha.value])
    return cria('li', { dados: { linhas: String(id) } }, cria('span', {}, quem), escolha)
  })
  ul.append(...linhas.slice(0, MOSTRA))
  const resto = linhas.slice(MOSTRA)
  const mais = resto.length > 0 && botao(`Mostrar mais ${resto.length}`, 'leve', () => {
    ul.append(...resto)
    if (mais) mais.remove()
  })
  return cria('div', { className: 'sem-dono' }, cria('h3', {}, 'Caiu na conta, mas de quem é?'), ul, mais)
}
