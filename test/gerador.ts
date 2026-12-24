import type { Cobranca, Lancamento } from '../src/tipos'

/** Sorteio repetível: a mesma semente gera sempre o mesmo comércio. */
export function sorteio(semente: number) {
  let s = semente >>> 0
  const r = () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return { r, um: <T>(l: T[]) => l[Math.floor(r() * l.length)], entre: (a: number, b: number) => a + Math.floor(r() * (b - a + 1)) }
}

// Os primeiros aparecem mais, como na vida: é o que cria duas "Maria Silva" na mesma lista.
const PRIMEIROS = `Maria José Ana João Antônio Francisco Carlos Paulo Pedro Lucas Luiz Marcos Luís Gabriel Rafael Daniel Marcelo Bruno
Eduardo Felipe Juliana Márcia Fernanda Patrícia Aline Sandra Camila Amanda Bruna Jéssica Letícia Júlia Luciana Vanessa Mariana
Gabriela Vera Vitória Larissa Cláudia Beatriz Rita Luana Sônia Renata Eliane Thiago Mateus Rodrigo Gustavo Leandro Fábio
Débora Simone Tatiane Cristiane Raquel Priscila Roberto Sérgio Vinícius Caio Henrique Heloísa Noemi Kauã Wesley Yasmin`.split(/\s+/)
const SOBRENOMES = `Silva Santos Oliveira Souza Rodrigues Ferreira Alves Pereira Lima Gomes Costa Ribeiro Martins Carvalho Almeida Lopes
Soares Fernandes Vieira Barbosa Rocha Dias Nascimento Andrade Moreira Nunes Marques Machado Mendes Freitas Cardoso Ramos Gonçalves
Santana Teixeira Araújo Melo Barros Pinto Campos Correia Moura Cruz Castro Reis Batista Duarte Peixoto Siqueira Queiroz Tavares
Bittencourt Figueiredo Guimarães Medeiros Sampaio Vasconcelos Zanetti Kowalski Yamamoto`.split(/\s+/)

export interface Caso {
  extrato: Lancamento[]
  lista: Cobranca[]
  /** Para cada cobrança, a verdade: os lançamentos que a pagaram, ou nada. */
  verdade: Map<number, number[]>
  /** Para cada lançamento, de quais cobranças ele é. */
  dono: Map<number, number[]>
}

const semAcento = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '')

export function comercio(semente: number): Caso {
  const { r, um, entre } = sorteio(semente)
  const comum = <T>(l: T[]) => l[Math.floor(r() ** 1.8 * l.length)]
  const pessoa = () => {
    const partes = [comum(PRIMEIROS)]
    if (r() < 0.2) partes.push(comum(PRIMEIROS))
    const n = r() < 0.55 ? 1 : 2
    for (let i = 0; i < n; i++) partes.push((r() < 0.2 ? um(['da ', 'de ', 'dos ']) : '') + comum(SOBRENOMES))
    return partes.join(' ')
  }
  const banco = um(['nubank', 'inter', 'itau', 'bradesco', 'santander', 'bb', 'c6'])
  const cpf = () => String(entre(100, 999)) + String(entre(100, 999)) + String(entre(100, 999)) + String(entre(10, 99))
  const memo = (nome: string, doc: string, d: number) => {
    const N = semAcento(nome).toUpperCase()
    const dd = `${String(d).padStart(2, '0')}/12`
    switch (banco) {
      case 'nubank':
        return `Transferência recebida pelo Pix - ${N} - •••.${doc.slice(3, 6)}.${doc.slice(6, 9)}-•• - ${um(['ITAÚ UNIBANCO S.A. (0341)', 'BCO DO BRASIL S.A. (0001)', 'CAIXA ECONOMICA FEDERAL (0104)', 'NEON PAGAMENTOS S.A. IP (0536)'])} Agência: ${entre(1, 9999)} Conta: ${entre(10000, 99999)}-1`
      case 'inter':
        return `Pix recebido: "Cp :${entre(10000000, 99999999)}-${nome}"`
      case 'itau':
        return `PIX TRANSF ${N.slice(0, 7)}${dd}`
      case 'bradesco':
        return `TRANSFERENCIA PIX REM: ${N.slice(0, 20)} ${dd}`
      case 'santander':
        return `PIX RECEBIDO ${N.slice(0, 22)}`
      case 'bb':
        return `Pix - Recebido - ${dd} ${entre(8, 21)}:${entre(10, 59)} 000${doc} ${N.slice(0, 16)}`
      default:
        return `Pix recebido de ${N}`
    }
  }

  const quantos = entre(12, 60)
  const precos = Array.from({ length: entre(1, 5) }, () => um([entre(5, 40) * 1000, entre(80, 900) * 100, entre(8000, 60000)]))
  const lista: Cobranca[] = []
  const extrato: Lancamento[] = []
  const verdade = new Map<number, number[]>()
  const dono = new Map<number, number[]>()
  const base = Date.UTC(2026, 11, 1) / 864e5 - 1
  let id = 0
  const credito = (nome: string, doc: string, valor: number, d: number, de: number[], texto?: string) => {
    const dd = Math.min(31, Math.max(-25, d))
    const l = { id: 1000 + id++, dia: base + dd, valor, texto: texto ?? memo(nome, doc, Math.max(1, dd)) }
    extrato.push(l)
    dono.set(l.id, de)
    for (const c of de) verdade.set(c, [...(verdade.get(c) ?? []), l.id])
    return l
  }

  for (let i = 0; i < quantos; i++) {
    const inteiro = pessoa()
    const p = inteiro.split(' ')
    // Na lista o nome aparece como a pessoa é conhecida: inteiro, sem o do meio, ou só o primeiro.
    const x = r()
    const naLista = x < 0.62 || p.length < 3 ? inteiro : x < 0.93 ? `${p[0]} ${p.at(-1)}` : p[0]
    const vence = um([5, 10, 15, 20])
    const valor = um(precos)
    const c: Cobranca = { id: i, nome: naLista, valor, vence: base + vence, documento: '' }
    lista.push(c)
    verdade.set(i, [])
    const doc = cpf()
    const quando = vence + entre(-6, 3)
    const caso = r()
    if (caso < 0.58) credito(inteiro, doc, valor, quando, [i])
    else if (caso < 0.63) credito(inteiro, doc, Math.round(valor * (1.02 + entre(1, 12) * 0.00033)), vence + entre(1, 12), [i])
    else if (caso < 0.7) {
      // Quem paga é da família: outro primeiro nome, mesmo sobrenome.
      credito(`${comum(PRIMEIROS)} ${p.at(-1)}`, cpf(), valor, quando, [i])
    } else if (caso < 0.74) credito(pessoa(), cpf(), valor, quando, [i])
    else if (caso < 0.77) credito(inteiro, doc, Math.round(valor * 0.5), quando, [], undefined)
    else if (caso < 0.79) {
      credito(inteiro, doc, Math.round(valor / 2), quando, [i])
      credito(inteiro, doc, valor - Math.round(valor / 2), quando + 2, [i])
    } else if (caso < 0.82) credito(inteiro, doc, valor, vence - 30, []) // o do mês passado
    else if (caso < 0.84) {
      // Pagou, e o dinheiro foi devolvido.
      const l = credito(inteiro, doc, valor, quando, [])
      extrato.push({ id: 1000 + id++, dia: l.dia, valor: -valor, texto: `Pix devolvido ${semAcento(inteiro).toUpperCase()}` })
    }
  }
  // Dinheiro que não tem nada a ver com a lista.
  for (let i = 0; i < entre(3, 20); i++) credito(pessoa(), cpf(), r() < 0.25 ? um(precos) : entre(500, 90000), entre(1, 30), [])
  for (let i = 0; i < entre(3, 15); i++)
    extrato.push({ id: 1000 + id++, dia: base + entre(1, 30), valor: -entre(500, 200000), texto: `PIX ENVIADO ${semAcento(pessoa()).toUpperCase()}` })
  extrato.sort((a, b) => a.dia! - b.dia!)
  return { extrato, lista, verdade, dono }
}
