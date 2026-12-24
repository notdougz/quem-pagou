import type { Cobranca, Dia, Lancamento } from '../tipos'
import { achaData, dia, hoje, partes } from './data'
import { leDinheiro } from './dinheiro'
import { leOfx, pareceOfx, semEntidades } from './ofx'
import { extratoDaTabela, leCsv, listaDaTabela, type Linhas } from './tabela'

/** Valor no meio de uma frase: pede centavos ou R$, para não confundir com número de documento. */
const VALOR = /(?:([+\-−–])\s*)?(?:r\$\s*([+\-−–]?)\s*)?(?<![\d.,])(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{2}))?(?![\d.,]*\d)\s*([+\-−–](?!\s*\S)|[DC]\b)?/gi

interface Achado {
  valor: number
  inicio: number
  fim: number
}

function achaValores(linha: string, aceitaInteiro: boolean): Achado[] {
  const saida: Achado[] = []
  for (const m of linha.matchAll(VALOR)) {
    const temReal = /r\$/i.test(m[0])
    if (!m[4] && !temReal && !(aceitaInteiro && m[3].length <= 6)) continue
    const bruto = leDinheiro(`${m[3]}${m[4] ? `,${m[4]}` : ''}`)
    if (bruto === null) continue
    const negativo = [m[1], m[2], m[5]].some((s) => s && /[\-−–]/.test(s)) || /^d$/i.test(m[5] ?? '')
    saida.push({ valor: negativo ? -bruto : bruto, inicio: m.index, fim: m.index + m[0].length })
  }
  return saida
}

const SALDO = /\bsaldo\b|total de (entradas|sa[ií]das)|^\s*total\b/i
const SAIU = /\b(enviad[oa]|pagamento efetuado|compra|d[eé]bito|saque|tarifa|pago a|pix enviado)\b/i

/** Texto copiado do aplicativo ou do PDF do banco. A data pode estar na linha ou num título acima. */
export function extratoDoTexto(texto: string, ano: number): Omit<Lancamento, 'id'>[] {
  const saida: Omit<Lancamento, 'id'>[] = []
  let doTitulo: Dia | null = null
  let pendente = ''
  for (const bruta of texto.split(/\r?\n/)) {
    const linha = bruta.replace(/\s+/g, ' ').trim()
    if (!linha) continue
    const data = achaData(linha, ano)
    const semData = data ? `${linha.slice(0, data.inicio)} ${linha.slice(data.fim)}`.trim() : linha
    const valores = achaValores(semData, false)
    if (SALDO.test(semData)) {
      if (data) doTitulo = data.dia
      pendente = ''
      continue
    }
    if (!valores.length) {
      if (data && data.inicio < 4) {
        doTitulo = data.dia
        pendente = semData
      } else pendente = /\p{L}{2}/u.test(linha) ? `${pendente} ${linha}`.trim().slice(-200) : pendente
      continue
    }
    // Com duas quantias na linha, a segunda é o saldo.
    const v = valores[0]
    // Linha com data e nome já está completa: o que veio antes era título.
    if (data && data.inicio < 6 && /\p{L}{2}/u.test(semData.slice(0, v.inicio))) pendente = ''
    const descricao = `${pendente} ${semData.slice(0, v.inicio)} ${semData.slice(valores.at(-1)!.fim)}`.replace(/\s+/g, ' ').trim()
    pendente = ''
    if (!v.valor) continue
    const valor = v.valor > 0 && SAIU.test(descricao) ? -v.valor : v.valor
    saida.push({ dia: data && data.inicio < 6 ? data.dia : (doTitulo ?? data?.dia ?? null), valor, texto: descricao })
  }
  return saida
}

const DOCUMENTO = /(?<!\d)(\d{3}\.\d{3}\.\d{3}-\d{2}|\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}|\d{11}|\d{14})(?!\d)/

/** Lista escrita à mão: "Maria Souza 150,00 10/12", "- João, R$ 200, dia 5". */
export function listaDoTexto(texto: string, ano: number, mes: number): Omit<Cobranca, 'id'>[] {
  const saida: Omit<Cobranca, 'id'>[] = []
  for (const bruta of texto.split(/\r?\n/)) {
    let linha = ` ${bruta.replace(/\s+/g, ' ').trim()} `
    if (!/\p{L}{2}/u.test(linha) || /^\s*(sub)?total\b/i.test(linha)) continue
    const documento = linha.match(DOCUMENTO)?.[1] ?? ''
    if (documento) linha = linha.replace(documento, ' ')
    let vence: Dia | null = null
    const data = achaData(linha, ano)
    if (data) {
      vence = data.dia
      linha = `${linha.slice(0, data.inicio)} ${linha.slice(data.fim)}`
    } else {
      const soDia = linha.match(/\b(?:todo )?dia (\d{1,2})\b/i)
      if (soDia) {
        vence = dia(ano, mes, +soDia[1])
        linha = linha.replace(soDia[0], ' ')
      }
    }
    linha = linha.replace(/^\s*\d{1,3}\s*[).\-–]\s+(?=\p{L})/u, ' ')
    const comCentavos = achaValores(linha, false)
    const valores = comCentavos.length ? comCentavos : achaValores(linha, true)
    const v = valores.at(-1)
    if (!v || !v.valor) continue
    const nome = `${linha.slice(0, v.inicio)} ${linha.slice(v.fim)}`
      .replace(/\b(venc\w*|vence|valor|deve|devendo|reais)\b:?/gi, ' ')
      .replace(/[^\p{L}\p{N}.'&/ -]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .replace(/^[\s.\-/]+|[\s.\-/]+$/g, '')
    if (!/\p{L}{2}/u.test(nome)) continue
    saida.push({ nome: nome.slice(0, 80), valor: Math.abs(v.valor), vence, documento: documento.replace(/\D/g, '') })
  }
  return saida
}

const numera = <T extends object>(l: T[]) => l.map((x, id) => ({ ...x, id }))

/** Bancos exportam ".xls" que por dentro é uma página HTML. */
function tabelaDoHtml(texto: string): Linhas {
  return [...texto.matchAll(/<tr[\s>][\s\S]*?(?=<\/tr|<tr[\s>]|$)/gi)].map((l) =>
    [...l[0].matchAll(/<t[dh][^>]*>([\s\S]*?)(?=<\/?t[dhr]|$)/gi)].map((c) =>
      semEntidades(c[1].replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim(),
    ),
  )
}

const anoProvavel = (texto: string) => {
  const vezes = new Map<string, number>()
  for (const m of texto.matchAll(/(?<!\d)20[2-4]\d(?!\d)/g)) vezes.set(m[0], (vezes.get(m[0]) ?? 0) + 1)
  const mais = [...vezes].sort((a, b) => b[1] - a[1])[0]
  return mais ? +mais[0] : hoje().ano
}

export function leExtrato(entrada: string | Linhas): Lancamento[] {
  if (typeof entrada !== 'string') return numera(extratoDaTabela(entrada, anoProvavel(entrada.flat().join(' '))))
  if (pareceOfx(entrada)) return numera(leOfx(entrada))
  const ano = anoProvavel(entrada)
  if (/<t[dr][\s>]/i.test(entrada)) return numera(extratoDaTabela(tabelaDoHtml(entrada), ano))
  const daTabela = extratoDaTabela(leCsv(entrada), ano)
  const doTexto = daTabela.length > 1 ? [] : extratoDoTexto(entrada, ano)
  return numera(daTabela.length >= doTexto.length ? daTabela : doTexto)
}

export function leLista(entrada: string | Linhas, extrato: Lancamento[]): Cobranca[] {
  // "dia 10" e "10/12" sem ano são do mês em que o extrato termina.
  const ultimo = Math.max(...extrato.map((l) => l.dia ?? 0), 0) || hoje().dia
  const { ano, mes } = partes(ultimo)
  if (typeof entrada !== 'string') return numera(listaDaTabela(entrada, ano))
  if (/<t[dr][\s>]/i.test(entrada)) return numera(listaDaTabela(tabelaDoHtml(entrada), ano))
  const daTabela = listaDaTabela(leCsv(entrada), ano)
  const doTexto = listaDoTexto(entrada, ano, mes)
  return numera(daTabela.length >= doTexto.length ? daTabela : doTexto)
}
