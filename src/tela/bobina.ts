import { emDiaMes } from '../ler/data'
import { emReais } from '../ler/dinheiro'
import type { Resultado } from '../motor/casa'
import type { Lancamento } from '../tipos'
import { cria, visto } from './dom'

const sinal = (v: number) => (v < 0 ? '-' : '') + emReais(Math.abs(v)).replace(/R\$\s/, '')

/** O extrato impresso, com a marca da caneta em cada linha que já tem dono. */
export function bobina(extrato: Lancamento[], r: Resultado, partes: Lancamento[] = []): HTMLElement {
  const pagos = new Set([...r.pagos.flatMap((p) => p.lancamentos), ...partes].map((l) => l.id))
  const duvidas = new Set(r.duvidas.map((d) => d.lancamento.id))
  const ol = cria('ol', { className: 'linhas' })
  for (const l of extrato) {
    const estado = pagos.has(l.id) ? 'pago' : duvidas.has(l.id) ? 'duvida' : l.valor < 0 ? 'saiu' : 'fora'
    ol.append(
      cria(
        'li',
        { className: estado, dados: { linha: String(l.id) } },
        cria('span', { className: 'marca' }, estado === 'pago' ? visto() : estado === 'duvida' ? '?' : ''),
        cria('time', {}, l.dia === null ? '' : emDiaMes(l.dia)),
        cria('span', { className: 'historico' }, l.texto),
        cria('span', { className: 'valor' }, sinal(l.valor)),
      ),
    )
  }
  return ol
}
