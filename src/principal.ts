import { EXTRATO, LISTA } from './exemplo'
import { abre, apaga, guarda } from './guarda'
import { leArquivo, Recado } from './ler/arquivo'
import { emDiaMes } from './ler/data'
import { emReais } from './ler/dinheiro'
import { leExtrato, leLista } from './ler/texto'
import { acertaMes, emCsv, emTexto, numero, textoDeCobranca } from './lista'
import { casa, chaveDoNome, type Memoria, type Recusas, type Respostas, type Resultado } from './motor/casa'
import { lePagador } from './motor/memo'
import { palavras } from './motor/nomes'
import { bobina } from './tela/bobina'
import { caderno, separa } from './tela/caderno'
import { botao, cria } from './tela/dom'
import { entrada, recebeArquivo } from './tela/entrada'
import type { Cobranca, Lancamento } from './tipos'

const pega = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T

const papelLista = pega('lista')
const papelExtrato = pega('extrato')
const comecar = pega<HTMLButtonElement>('comecar')
const conferir = pega<HTMLButtonElement>('conferir')
const apagar = pega<HTMLButtonElement>('apagar')

const LIMITE_LINHAS = 20_000

let exemplo = true
let extrato: Lancamento[] = []
let textoLista = ''
let lista: Cobranca[] = []
let respostas: Respostas = new Map()
let recusas: Recusas = new Map()
let memoria: Memoria = {}
let jaRiscados = new Set<number>()
let recadoExtrato = ''
let recadoLista = ''
/** Enquanto não confere, os dois papéis recebem o que a pessoa trouxe. */
let montando = false

function mostra() {
  const comFoco = papelLista.contains(document.activeElement)
  comecar.textContent = exemplo ? 'Usar os meus' : 'Começar de novo'
  comecar.classList.toggle('quieto', !exemplo)
  apagar.hidden = !abre()
  document.body.classList.toggle('exemplo', exemplo)
  document.body.classList.toggle('montando', montando)
  conferir.hidden = !montando
  if (montando) return mostraEntrada()

  const r = casa(extrato, lista, { respostas, recusas, memoria })
  const pagos = new Set(r.pagos.map((p) => p.cobranca.id))
  papelExtrato.replaceChildren(bobina(extrato, r))
  const fim = Math.max(...extrato.map((l) => l.dia ?? 0))
  papelLista.replaceChildren(
    caderno(r, fim, new Set([...pagos].filter((id) => !jaRiscados.has(id))), {
      baixa: (id, quem) => {
        respostas.set(id, quem)
        aprende(id, quem)
        mostra()
      },
      recusa: (id, quem) => {
        recusas.set(id, new Set([...(recusas.get(id) ?? []), ...quem]))
        mostra()
      },
      desfaz: (ids) => {
        for (const id of ids) {
          delete memoria[chaveDoNome(lePagador(extrato.find((l) => l.id === id)!.texto).palavras)]
          respostas.delete(id)
        }
        salva()
        mostra()
      },
      baixaTodas: (duvidas) => {
        for (const d of duvidas) {
          const quem = d.opcoes[0].cobrancas.map((c) => c.id)
          respostas.set(d.lancamento.id, quem)
          aprende(d.lancamento.id, quem)
        }
        mostra()
      },
    }),
    saida(r),
  )
  jaRiscados = pagos
  if (comFoco) (papelLista.querySelector<HTMLElement>('.duvida .cheio') ?? papelLista.querySelector<HTMLElement>('.saida button'))?.focus()
}

/** Guarda "Carlos Duarte paga por Beatriz Duarte" para o mês que vem. */
function aprende(id: number, quem: number[]) {
  if (exemplo || quem.length !== 1) return
  const pagador = lePagador(extrato.find((l) => l.id === id)!.texto).palavras
  const dono = lista.find((c) => c.id === quem[0])
  if (dono && pagador.length > 1) memoria[chaveDoNome(pagador)] = chaveDoNome(palavras(dono.nome))
  salva()
}

const salva = () => {
  if (!exemplo && textoLista.trim()) guarda({ lista: textoLista, memoria })
}

function saida(r: Resultado) {
  const { faltam } = separa(r)
  const copia = botao('Copiar quem falta', 'cheio', async () => {
    const texto = textoDeCobranca(faltam)
    try {
      await navigator.clipboard.writeText(texto)
      copia.textContent = 'Copiado'
    } catch {
      window.prompt('Copie daqui:', texto)
    }
    setTimeout(() => (copia.textContent = 'Copiar quem falta'), 2000)
  })
  return cria(
    'div',
    { className: 'saida botoes' },
    faltam.length > 0 && copia,
    botao('Baixar planilha', 'leve', () => baixaPlanilha(r)),
    !exemplo &&
      botao('Mudar a lista ou o extrato', 'leve', () => {
        montando = true
        mostra()
      }),
  )
}

function baixaPlanilha(r: Resultado) {
  const { faltam } = separa(r)
  const deQuem = new Set(faltam.map((c) => c.id))
  const linhas = lista.map((c) => {
    const p = r.pagos.find((p) => p.cobranca.id === c.id)
    const pago = p?.lancamentos.reduce((s, l) => s + l.valor, 0)
    const quando = p?.lancamentos[0].dia
    return [
      c.nome,
      numero(c.valor),
      c.vence === null ? '' : emDiaMes(c.vence),
      p ? 'pagou' : deQuem.has(c.id) ? 'não pagou' : 'conferir',
      pago === undefined ? '' : numero(pago),
      quando === null || quando === undefined ? '' : emDiaMes(quando),
      p ? p.lancamentos.map((l) => l.texto).join(' + ') : (r.avisos.get(c.id) ?? ''),
    ]
  })
  const csv = emCsv([['Nome', 'Valor', 'Vencimento', 'Situação', 'Pago', 'Data', 'No extrato'], ...linhas])
  const a = cria('a', { href: URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })), download: 'quem-pagou.csv' })
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

function mostraEntrada() {
  papelExtrato.replaceChildren(
    extrato.length
      ? cria(
          'div',
          { className: 'lido' },
          cria('p', { role: 'status' }, resumoDoExtrato()),
          bobina(extrato.slice(0, 8), { pagos: [], duvidas: [], faltam: [], fora: [], avisos: new Map() }),
          botao('Trocar', 'leve', () => {
            extrato = []
            mostra()
          }),
        )
      : entrada({
          rotulo: 'Extrato do banco',
          dica: 'Solte aqui o arquivo que você baixou do banco, ou cole o texto do extrato.',
          aceita: '.ofx,.csv,.xlsx,.xls,.txt,.pdf',
          botao: 'Escolher arquivo',
          recado: recadoExtrato,
          arquivo: abreExtrato,
          colou: (t) => recebeExtrato(t),
        }),
  )
  papelLista.replaceChildren(
    entrada({
      rotulo: 'Quem precisa te pagar',
      dica: 'Uma pessoa por linha. Assim:\nMaria Peixoto 150,00 10/12\nJoão Reis 90,00 15/12',
      aceita: '.csv,.xlsx,.xls,.txt',
      botao: 'Escolher planilha',
      texto: textoLista,
      recado: recadoLista,
      arquivo: abreLista,
      colou: (t) => {
        textoLista = t
        recadoLista = ''
        contaLista()
      },
    }),
  )
  contaLista()
}

function resumoDoExtrato() {
  const dias = extrato.map((l) => l.dia).filter((d): d is number => d !== null)
  const entradas = extrato.filter((l) => l.valor > 0)
  const periodo = dias.length ? `De ${emDiaMes(Math.min(...dias))} a ${emDiaMes(Math.max(...dias))}: ` : ''
  return `${periodo}${entradas.length} ${entradas.length === 1 ? 'entrada' : 'entradas'}, ${emReais(entradas.reduce((s, l) => s + l.valor, 0))}`
}

/** Diz na hora o que foi entendido da lista, para a pessoa corrigir antes de conferir. */
function contaLista() {
  lista = leLista(textoLista, extrato)
  const recado = papelLista.querySelector('.recado')
  const escritas = textoLista.split('\n').filter((l) => l.trim()).length
  if (recado && !recadoLista)
    recado.textContent = lista.length
      ? `${lista.length} ${lista.length === 1 ? 'pessoa' : 'pessoas'}, ${emReais(lista.reduce((s, c) => s + c.valor, 0))}`
      : escritas > 0
        ? 'Escreva o nome e o valor em cada linha.'
        : ''
  conferir.disabled = !lista.length || !extrato.length
  conferir.textContent = !extrato.length ? 'Falta o extrato' : !lista.length ? 'Falta a lista' : 'Conferir'
}

function recebeExtrato(bruto: Parameters<typeof leExtrato>[0]) {
  if (typeof bruto === 'string' && bruto.trim().length < 12) return
  const lido = leExtrato(bruto)
  if (lido.length) {
    recadoExtrato = lido.length > LIMITE_LINHAS ? 'Esse extrato é grande demais. Exporte um período menor.' : ''
    extrato = recadoExtrato ? [] : lido
    respostas = new Map()
    recusas = new Map()
    mostra()
    return
  }
  recadoExtrato = 'Não achei data e valor aqui. Tente o arquivo OFX ou CSV, que todo banco deixa baixar.'
  const recado = papelExtrato.querySelector('.recado')
  if (recado) recado.textContent = recadoExtrato
}

async function abreArquivo(f: File, usa: (lido: Awaited<ReturnType<typeof leArquivo>>) => void, avisa: (r: string) => void) {
  if (!montando) comecaOsMeus()
  try {
    usa(await leArquivo(f))
  } catch (e) {
    avisa(e instanceof Recado ? e.message : 'Não consegui ler esse arquivo.')
    mostra()
  }
}

const abreExtrato = (f: File) => abreArquivo(f, recebeExtrato, (r) => (recadoExtrato = r))

const abreLista = (f: File) =>
  abreArquivo(
    f,
    (lido) => {
      const lida = leLista(lido, extrato)
      if (lida.length) {
        textoLista = emTexto(lida)
        recadoLista = ''
      } else recadoLista = 'Não achei nome e valor nessa planilha.'
      mostra()
    },
    (r) => (recadoLista = r),
  )

function comecaOsMeus() {
  const g = abre()
  exemplo = false
  montando = true
  extrato = []
  textoLista = g?.lista ?? ''
  memoria = g?.memoria ?? {}
  respostas = new Map()
  recusas = new Map()
  jaRiscados = new Set()
  recadoExtrato = recadoLista = ''
}

comecar.onclick = () => {
  comecaOsMeus()
  mostra()
  papelLista.querySelector('textarea')?.focus({ preventScroll: true })
  pega('mesa').scrollIntoView({ block: 'nearest' })
}

conferir.onclick = () => {
  lista = acertaMes(leLista(textoLista, extrato), extrato)
  montando = false
  jaRiscados = new Set()
  salva()
  mostra()
  scrollTo({ top: 0 })
}

apagar.onclick = () => {
  apaga()
  apagar.hidden = true
  memoria = {}
  if (!exemplo) {
    textoLista = ''
    montando = true
    extrato = []
    mostra()
  }
}

recebeArquivo(pega('papel-extrato'), abreExtrato)
recebeArquivo(pega('papel-lista'), abreLista)
// Arquivo solto fora dos papéis não pode trocar a página pelo arquivo.
for (const tipo of ['dragover', 'drop'] as const) addEventListener(tipo, (e) => e.preventDefault())

/** Passar em um nome acende a linha do banco que o quitou, e o contrário. */
pega('mesa').addEventListener('pointerover', (e) => acende(e.target as Element))
pega('mesa').addEventListener('pointerleave', () => acende(null))
function acende(alvo: Element | null) {
  const li = alvo?.closest<HTMLElement>('[data-linhas], [data-linha]')
  const ids = new Set((li?.dataset.linhas ?? li?.dataset.linha ?? '').split(' ').filter(Boolean))
  for (const e of document.querySelectorAll<HTMLElement>('#mesa [data-linhas], #mesa [data-linha]'))
    e.classList.toggle('acesa', (e.dataset.linhas ?? e.dataset.linha ?? '').split(' ').some((x) => ids.has(x)))
}

if (abre()) comecaOsMeus()
else {
  extrato = leExtrato(EXTRATO)
  lista = leLista(LISTA, extrato)
}
mostra()
