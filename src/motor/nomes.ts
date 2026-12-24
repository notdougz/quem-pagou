/** Compara o nome que o banco escreveu com o nome que está na lista. */

export const semAcento = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

const LIGACAO = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'di', 'del'])
const EMPRESA = new Set(['ltda', 'me', 'epp', 'eireli', 'sa', 'mei', 'cia', 'slu', 'ss'])

/** Sobrenomes tão comuns que nunca são o pedaço cortado de outro ("Silva" não é começo de "Silvano"). */
const INTEIROS = new Set(
  `silva santos oliveira souza sousa rodrigues ferreira alves pereira lima gomes costa ribeiro martins carvalho almeida lopes
  soares fernandes vieira barbosa rocha dias nascimento andrade moreira nunes marques machado mendes freitas cardoso ramos
  goncalves santana teixeira araujo melo barros pinto campos correia moura cruz castro reis maria jose joao ana carlos paulo
  pedro luis marcos antonio francisco lucas daniel rafael bruno marcelo eduardo felipe rosa`.split(/\s+/),
)

/** Diferenças que só existem na grafia: Luiz/Luis, Thiago/Tiago, Victor/Vitor, Sousa/Souza. */
export const som = (t: string) =>
  t
    .replace(/ph/g, 'f')
    .replace(/th/g, 't')
    .replace(/ct/g, 't')
    .replace(/y/g, 'i')
    .replace(/w/g, 'v')
    .replace(/k/g, 'c')
    .replace(/z/g, 's')
    .replace(/(.)\1+/g, '$1')
    .replace(/^h/, '')

export const palavras = (nome: string): string[] =>
  semAcento(nome)
    .replace(/[^a-z\d ]+/g, ' ')
    .split(' ')
    .filter((p) => p && !/\d/.test(p) && !LIGACAO.has(p) && !EMPRESA.has(p))

/** Uma letra de diferença (troca, falta, sobra ou inversão), nunca na última: Paulo e Paula são duas pessoas. */
function umaLetra(a: string, b: string): boolean {
  if (Math.min(a.length, b.length) < 6 || Math.abs(a.length - b.length) > 1 || a[0] !== b[0]) return false
  if (a[a.length - 1] !== b[b.length - 1]) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  let j = 0
  while (j < Math.min(a.length, b.length) - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++
  const restoA = a.slice(i, a.length - j)
  const restoB = b.slice(i, b.length - j)
  if (restoA.length <= 1 && restoB.length <= 1) return true
  return restoA.length === 2 && restoB.length === 2 && restoA[0] === restoB[1] && restoA[1] === restoB[0]
}

export type Nivel = 'certo' | 'parecido' | 'nenhum'

export interface Semelhanca {
  nivel: Nivel
  /** Quantas palavras bateram. Serve para escolher entre dois clientes parecidos. */
  casadas: number
  identico: boolean
  primeiro: boolean
  /** Sobrou nome dos dois lados: JOSE CARDOSO e José Freitas são duas pessoas. */
  briga: boolean
  /** O que bateu é incomum. Dois Zanetti são parentes; dois Silva, quase nunca. */
  raro: boolean
}

const NADA: Semelhanca = { nivel: 'nenhum', casadas: 0, identico: false, primeiro: false, briga: false, raro: false }

/**
 * "certo" pede primeiro nome e sobrenome, sem sobra dos dois lados ao mesmo tempo:
 * MARIA SOUZA e Maria Souza Lima podem ser a mesma pessoa; MARIA SOUZA COSTA e Maria Souza Lima, não.
 */
export function compara(doBanco: string[], daLista: string[]): Semelhanca {
  if (!doBanco.length || !daLista.length) return NADA
  const livres = daLista.map((p) => ({ p, s: som(p), usada: false }))
  let casadas = 0
  let iniciais = 0
  let sobraBanco = 0
  let primeiro = false
  let raro = false
  const inexatas: string[] = []

  doBanco.forEach((a, i) => {
    const sa = som(a)
    const ultima = i === doBanco.length - 1
    let achou = livres.find((l) => !l.usada && (l.p === a || (l.s === sa && a.length > 2)))
    if (!achou && a.length > 1) {
      achou = livres.find(
        (l) =>
          !l.usada &&
          ((ultima && a.length >= 3 && !INTEIROS.has(a) && l.p.startsWith(a)) || umaLetra(a, l.p)),
      )
      if (achou) inexatas.push(a)
    }
    if (achou) {
      achou.usada = true
      casadas++
      if (!INTEIROS.has(achou.p)) raro = true
      if (i === 0 && achou === livres[0]) primeiro = true
      return
    }
    // O banco corta o nome no fim da linha: "MARIA S", "MARIA SO".
    const inicial = livres.find(
      (l) => !l.usada && (l.p.length === 1 ? l.p === a[0] : a.length <= (ultima ? 2 : 1) && l.p.startsWith(a)),
    )
    if (inicial) {
      inicial.usada = true
      iniciais++
    } else sobraBanco++
  })
  if (!casadas) return NADA

  const sobraLista = livres.filter((l) => !l.usada && l.p.length > 1).length
  const identico = !sobraBanco && !sobraLista && !iniciais
  const briga = sobraBanco > 0 && sobraLista > 0
  const certo = casadas >= 2 && (raro || casadas > 2 || !(sobraBanco || sobraLista)) && inexatas.length <= 1 && (primeiro || identico) && !briga
  return { nivel: certo ? 'certo' : 'parecido', casadas: casadas + iniciais * 0.4, identico, primeiro, briga, raro }
}
