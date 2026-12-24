import { emReais } from '../ler/dinheiro'
import { emDiaMes } from '../ler/data'
import type { Centavos, Cobranca, Lancamento } from '../tipos'
import { ehDevolucao, lePagador, mesmoDocumento, type Pagador } from './memo'
import { compara, palavras, type Semelhanca } from './nomes'

/**
 * Cruza o extrato com a lista.
 *
 * A regra da casa: "pagou" só sai quando o nome E o valor fecham e não existe outra explicação.
 * Todo o resto vira pergunta. Cobrar quem já pagou é chato; dar baixa em quem não pagou custa dinheiro.
 */

export interface Pago {
  cobranca: Cobranca
  lancamentos: Lancamento[]
  porque: string
  confirmado: boolean
}

export interface Opcao {
  cobrancas: Cobranca[]
  porque: string
  /** O nome aponta para esta pessoa, e não só o valor. */
  peloNome: boolean
}

export interface Duvida {
  lancamento: Lancamento
  pagador: string
  opcoes: Opcao[]
}

export interface Resultado {
  pagos: Pago[]
  duvidas: Duvida[]
  faltam: Cobranca[]
  /** O que vale saber antes de cobrar, por cobrança: "Caiu R$ 150,00 em 09/11". */
  avisos: Map<number, string>
  fora: Lancamento[]
}

/** Resposta da pessoa para uma linha do extrato: de quem é, ou de ninguém da lista. */
export type Respostas = Map<number, number[]>

/** "Não é": a cobrança que a pessoa recusou para aquela linha. */
export type Recusas = Map<number, Set<number>>

/** Quem pagou por quem em outro mês: "carlos souza" costuma pagar a conta de "maria souza". */
export type Memoria = Record<string, string>

export const chaveDoNome = (p: string[]) => [...p].sort().join(' ')

const VENCEU_ANTES = 20
const ATRASO_MAXIMO = 0.12

interface Credito {
  l: Lancamento
  pagador: Pagador
  livre: boolean
  /** Semelhança com cada cliente da lista, pelo id da cobrança. */
  nomes: Map<number, Semelhanca>
}

type Valor = 'igual' | 'juros' | 'menos' | 'mais'

function comparaValor(l: Lancamento, valor: Centavos, vence: number | null): Valor {
  if (l.valor === valor) return 'igual'
  if (l.valor < valor) return 'menos'
  const atrasado = vence !== null && l.dia !== null && l.dia > vence
  return atrasado && l.valor <= valor * (1 + ATRASO_MAXIMO) ? 'juros' : 'mais'
}

/** Pagamento muito antes do vencimento costuma ser o do mês passado. */
const cedoDemais = (l: Lancamento, c: Cobranca) => c.vence !== null && l.dia !== null && l.dia < c.vence - VENCEU_ANTES

const distancia = (l: Lancamento, c: Cobranca) => (c.vence !== null && l.dia !== null ? Math.abs(l.dia - c.vence) : 0)

export interface JaSei {
  respostas?: Respostas
  recusas?: Recusas
  memoria?: Memoria
}

export function casa(extrato: Lancamento[], lista: Cobranca[], { respostas = new Map(), recusas = new Map(), memoria = {} }: JaSei = {}): Resultado {
  const nomesDaLista = lista.map((c) => palavras(c.nome))
  const cliente = nomesDaLista.map((p, i) => chaveDoNome(p) + lista[i].documento)
  const abertas = new Set(lista.map((c) => c.id))
  const porId = new Map(lista.map((c) => [c.id, c]))
  const indice = new Map(lista.map((c, i) => [c.id, i]))
  const pagos: Pago[] = []

  const prepara = (l: Lancamento): Credito => {
    const pagador = lePagador(l.texto)
    return { l, pagador, livre: true, nomes: semelhancas(pagador, lista, nomesDaLista, memoria) }
  }
  const { validas, devolvidas } = tiraDevolvidos(extrato)
  const creditos = validas.map(prepara)
  const recusou = (u: Credito, c: Cobranca) => !!recusas.get(u.l.id)?.has(c.id)

  const baixa = (cobrancas: Cobranca[], usados: Credito[], porque: string, confirmado = false) => {
    for (const c of cobrancas) {
      abertas.delete(c.id)
      pagos.push({ cobranca: c, lancamentos: usados.map((u) => u.l), porque, confirmado })
    }
    for (const u of usados) u.livre = false
  }

  // 1. O que a pessoa já respondeu.
  for (const u of creditos) {
    const resposta = respostas.get(u.l.id)
    if (!resposta) continue
    u.livre = false
    const escolhidas = resposta.map((id) => porId.get(id)).filter((c): c is Cobranca => !!c && abertas.has(c.id))
    if (escolhidas.length) baixa(escolhidas, [u], diferenca(u.l.valor, escolhidas), true)
  }

  const certas = (u: Credito) => lista.filter((c) => abertas.has(c.id) && !recusou(u, c) && u.nomes.get(c.id)?.nivel === 'certo')

  // 2. Nome e valor fecham. Cada grupo de créditos e cobranças ligados entre si é resolvido junto.
  const liga = (u: Credito) =>
    certas(u).filter((c) => ['igual', 'juros'].includes(comparaValor(u.l, c.valor, c.vence)) && !cedoDemais(u.l, c))
  for (const grupo of grupos(creditos.filter((u) => u.livre), liga)) {
    const clientes = new Set(grupo.cobrancas.map((c) => cliente[indice.get(c.id)!]))
    // Dois clientes com o mesmo nome e um pagamento só: não dá para saber de quem é.
    if (clientes.size > 1 && grupo.creditos.length < grupo.cobrancas.length) continue
    const pares = emparelha(grupo, liga)
    if (clientes.size > 1 && pares.length < grupo.cobrancas.length) continue
    for (const [u, c] of pares) baixa([c], [u], diferenca(u.l.valor, [c]))
  }

  // 3. Um Pix que paga duas contas da mesma pessoa, ou dois Pix que fecham uma conta.
  for (const u of creditos.filter((u) => u.livre)) {
    const suas = certas(u).filter((c) => !cedoDemais(u.l, c))
    if (new Set(suas.map((c) => cliente[indice.get(c.id)!])).size !== 1) continue
    const soma = somaExata(suas, u.l.valor)
    if (soma) baixa(soma, [u], 'Um pagamento só para as duas contas')
  }
  for (const c of lista.filter((c) => abertas.has(c.id))) {
    const partes = creditos.filter(
      (u) => u.livre && !cedoDemais(u.l, c) && certas(u).length === 1 && certas(u)[0] === c && u.l.valor < c.valor,
    )
    if (partes.length > 1 && partes.reduce((s, u) => s + u.l.valor, 0) === c.valor) baixa([c], partes, `Pagou em ${partes.length} vezes`)
  }

  // 4. O que sobrou vira pergunta, se houver para quem perguntar.
  const sobraram = lista.filter((c) => abertas.has(c.id))
  const avisos = new Map<number, string>()
  for (const u of devolvidas.map(prepara))
    for (const c of sobraram)
      if (u.l.valor === c.valor && u.nomes.get(c.id)?.nivel === 'certo') avisos.set(c.id, `Caiu${u.l.dia ? ` em ${emDiaMes(u.l.dia)}` : ''} e foi devolvido`)
  const fora: Lancamento[] = []
  const perguntas: { u: Credito; opcoes: Avaliada[] }[] = []
  for (const u of creditos.filter((u) => u.livre)) {
    for (const c of sobraram)
      if (cedoDemais(u.l, c) && u.nomes.get(c.id)?.nivel === 'certo') avisos.set(c.id, `Caiu ${emReais(u.l.valor)} em ${emDiaMes(u.l.dia!)}`)
    const opcoes = opcoesPara(u, sobraram.filter((c) => !recusou(u, c)), nomesDaLista, indice)
    if (opcoes.length) perguntas.push({ u, opcoes })
    else fora.push(u.l)
  }
  espalha(perguntas.map((p) => p.opcoes))
  perguntas.sort((a, b) => b.opcoes[0].nota - a.opcoes[0].nota || a.u.l.id - b.u.l.id)
  const duvidas = perguntas.map(({ u, opcoes }) => ({
    lancamento: u.l,
    pagador: u.pagador.nome,
    opcoes: opcoes.map(({ nota: _, ...o }) => o),
  }))
  pagos.sort((a, b) => a.cobranca.id - b.cobranca.id)
  return { pagos, duvidas, faltam: sobraram, avisos, fora }
}

/** Pix devolvido não é pagamento: a saída com "devolução" anula a entrada de mesmo valor que veio antes. */
function tiraDevolvidos(extrato: Lancamento[]): { validas: Lancamento[]; devolvidas: Lancamento[] } {
  const entradas = extrato.filter((l) => l.valor > 0 && !ehDevolucao(l.texto))
  const anuladas = new Set<Lancamento>()
  for (const s of extrato) {
    if (s.valor >= 0 || !ehDevolucao(s.texto)) continue
    const quem = lePagador(s.texto).palavras
    const iguais = entradas.filter((e) => e.valor === -s.valor && !anuladas.has(e) && (e.dia === null || s.dia === null || e.dia <= s.dia))
    const parecidas = iguais
      .map((e) => ({ e, s: compara(lePagador(e.texto).palavras, quem) }))
      .filter(({ s }) => s.nivel !== 'nenhum' && !s.briga)
      .sort((a, b) => a.s.casadas - b.s.casadas)
    const alvo = parecidas.at(-1)?.e ?? (iguais.length === 1 ? iguais[0] : undefined)
    if (alvo) anuladas.add(alvo)
  }
  return { validas: entradas.filter((e) => !anuladas.has(e)), devolvidas: [...anuladas] }
}

function semelhancas(p: Pagador, lista: Cobranca[], nomes: string[][], memoria: Memoria): Map<number, Semelhanca> {
  const saida = new Map<number, Semelhanca>()
  const lembrado = memoria[chaveDoNome(p.palavras)]
  lista.forEach((c, i) => {
    let s = compara(p.palavras, nomes[i])
    const documento = mesmoDocumento(p.documento, c.documento)
    if (documento) s = { nivel: 'certo', casadas: 9, identico: true, primeiro: true, briga: false, raro: true }
    else if (documento === false && s.nivel === 'certo') s = { ...s, nivel: 'parecido' }
    else if (lembrado && lembrado === chaveDoNome(nomes[i])) s = { nivel: 'certo', casadas: 8, identico: true, primeiro: true, briga: false, raro: true }
    if (s.nivel !== 'nenhum') saida.set(c.id, s)
  })
  // Com "Maria Souza" e "Maria Souza Lima" na lista, MARIA SOUZA LIMA é só da segunda.
  const certos = [...saida.values()].filter((s) => s.nivel === 'certo')
  const maximo = Math.max(0, ...certos.map((s) => s.casadas + (s.identico ? 0.5 : 0)))
  for (const [id, s] of saida) if (s.nivel === 'certo' && s.casadas + (s.identico ? 0.5 : 0) < maximo) saida.set(id, { ...s, nivel: 'parecido' })
  return saida
}

interface Grupo {
  creditos: Credito[]
  cobrancas: Cobranca[]
}

function grupos(creditos: Credito[], liga: (u: Credito) => Cobranca[]): Grupo[] {
  const saida: Grupo[] = []
  for (const u of creditos) {
    const suas = liga(u)
    if (!suas.length) continue
    const juntos = saida.filter((g) => g.cobrancas.some((c) => suas.includes(c)))
    const novo: Grupo = {
      creditos: [...juntos.flatMap((g) => g.creditos), u],
      cobrancas: [...new Set([...juntos.flatMap((g) => g.cobrancas), ...suas])],
    }
    for (const g of juntos) saida.splice(saida.indexOf(g), 1)
    saida.push(novo)
  }
  return saida
}

/** Dentro do grupo, casa primeiro quem está mais perto do vencimento e troca de par quando precisar. */
function emparelha(g: Grupo, liga: (u: Credito) => Cobranca[]): [Credito, Cobranca][] {
  const dono = new Map<Cobranca, Credito>()
  const opcoes = new Map(g.creditos.map((u) => [u, liga(u).sort((a, b) => distancia(u.l, a) - distancia(u.l, b) || a.id - b.id)]))
  const tenta = (u: Credito, vistas: Set<Cobranca>): boolean => {
    for (const c of opcoes.get(u)!) {
      if (vistas.has(c)) continue
      vistas.add(c)
      const atual = dono.get(c)
      if (!atual || tenta(atual, vistas)) {
        dono.set(c, u)
        return true
      }
    }
    return false
  }
  const ordem = [...g.creditos].sort((a, b) => distancia(a.l, opcoes.get(a)![0]) - distancia(b.l, opcoes.get(b)![0]))
  for (const u of ordem) tenta(u, new Set())
  return [...dono].map(([c, u]) => [u, c])
}

/** Procura duas ou mais contas que somem exatamente o valor. Listas de uma pessoa são curtas. */
function somaExata(contas: Cobranca[], alvo: Centavos): Cobranca[] | null {
  const c = contas.slice(0, 10)
  for (let m = 1; m < 1 << c.length; m++) {
    const escolha = c.filter((_, i) => m & (1 << i))
    if (escolha.length > 1 && escolha.reduce((s, x) => s + x.valor, 0) === alvo) return escolha
  }
  return null
}

function diferenca(pago: Centavos, contas: Cobranca[]): string {
  const falta = contas.reduce((s, c) => s + c.valor, 0) - pago
  if (falta > 0) return `Pagou ${emReais(falta)} a menos`
  if (falta < 0) return `Com ${emReais(-falta)} a mais`
  return ''
}

type Avaliada = Opcao & { nota: number }

function opcoesPara(u: Credito, abertas: Cobranca[], nomes: string[][], indice: Map<number, number>): Avaliada[] {
  const saida: Avaliada[] = []
  for (const c of abertas) {
    if (cedoDemais(u.l, c)) continue
    const s = u.nomes.get(c.id)
    const valor = comparaValor(u.l, c.valor, c.vence)
    const valorFecha = valor === 'igual' || valor === 'juros'
    const perto = 1 - Math.min(distancia(u.l, c), 60) / 60
    if (s?.nivel === 'certo') {
      const falta = c.valor - u.l.valor
      const porque = valorFecha ? 'Existe mais de uma pessoa com esse nome' : falta > 0 ? `Falta ${emReais(falta)}` : diferenca(u.l.valor, [c])
      saida.push({ cobrancas: [c], porque, peloNome: true, nota: 100 + s.casadas * 5 + (valorFecha ? 30 : 0) + perto })
    } else if (valorFecha) {
      if (s?.primeiro && !s.briga) saida.push({ cobrancas: [c], porque: 'Mesmo primeiro nome e mesmo valor', peloNome: true, nota: 80 + s.casadas * 5 + perto })
      else if (s && !s.primeiro) saida.push({ cobrancas: [c], porque: 'Mesmo sobrenome e mesmo valor', peloNome: true, nota: (s.raro ? 60 : 45) + s.casadas * 5 + perto })
      else saida.push({ cobrancas: [c], porque: 'Mesmo valor', peloNome: false, nota: (s ? 5 : 0) + perto })
    }
  }
  // Pai ou mãe que paga a conta de dois filhos com um Pix só.
  const familia = abertas.filter((c) => u.nomes.has(c.id) && c.valor < u.l.valor && !cedoDemais(u.l, c))
  if (familia.length > 1 && familia.length <= 10) {
    const soma = somaExata(familia, u.l.valor)
    if (soma && new Set(soma.map((c) => chaveDoNome(nomes[indice.get(c.id)!]))).size > 1)
      saida.push({ cobrancas: soma, porque: 'Mesmo sobrenome, e as contas somadas dão o valor', peloNome: true, nota: 90 })
  }
  return saida.sort((a, b) => b.nota - a.nota)
}

/** Duas perguntas não sugerem a mesma pessoa: a mais provável fica com ela e a outra sugere a próxima. */
function espalha(perguntas: Avaliada[][]) {
  const todas = perguntas.flatMap((opcoes, p) => opcoes.map((o) => ({ o, p }))).sort((a, b) => b.o.nota - a.o.nota)
  const tomadas = new Set<number>()
  const prontas = new Set<number>()
  for (const { o, p } of todas) {
    if (prontas.has(p) || o.cobrancas.some((c) => tomadas.has(c.id))) continue
    prontas.add(p)
    for (const c of o.cobrancas) tomadas.add(c.id)
    perguntas[p].splice(perguntas[p].indexOf(o), 1)
    perguntas[p].unshift(o)
  }
}
