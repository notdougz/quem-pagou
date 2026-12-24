import type { Lancamento } from '../tipos'
import { dia } from './data'
import { leDinheiro } from './dinheiro'

const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

export const semEntidades = (t: string) =>
  t.replace(/&(#x?[\da-f]+|[a-z]+);/gi, (tudo, e: string) => {
    if (e[0] === '#') {
      const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
      return n > 0 && n < 0x10ffff ? String.fromCodePoint(n) : ''
    }
    return ENTIDADES[e.toLowerCase()] ?? tudo
  })

const campo = (bloco: string, nome: string) =>
  semEntidades(bloco.match(new RegExp(`<${nome}>([^<\\r\\n]*)`, 'i'))?.[1] ?? '').trim()

export const pareceOfx = (texto: string) => /<OFX>|OFXHEADER/i.test(texto.slice(0, 4000)) || /<STMTTRN>/i.test(texto)

/** O OFX dos bancos é um SGML sem fechar as marcas; por isso a leitura é por bloco, e não como XML. */
export function leOfx(texto: string): Omit<Lancamento, 'id'>[] {
  const vistos = new Set<string>()
  const saida: Omit<Lancamento, 'id'>[] = []
  for (const bloco of texto.split(/<STMTTRN>/i).slice(1)) {
    const valor = leDinheiro(campo(bloco, 'TRNAMT'))
    if (!valor) continue
    const quando = campo(bloco, 'DTPOSTED').match(/^(\d{4})(\d\d)(\d\d)/)
    const memo = campo(bloco, 'MEMO')
    const nome = campo(bloco, 'NAME')
    const texto = nome && !memo.toLowerCase().includes(nome.toLowerCase()) ? `${memo} ${nome}`.trim() : memo
    const chave = campo(bloco, 'FITID')
    if (chave) {
      // Alguns bancos repetem o mesmo código em lançamentos diferentes: só pula se tudo for igual.
      const tudo = [chave, quando?.[0], valor, texto].join('|')
      if (vistos.has(tudo)) continue
      vistos.add(tudo)
    }
    saida.push({ dia: quando ? dia(+quando[1], +quando[2], +quando[3]) : null, valor, texto })
  }
  return saida
}
