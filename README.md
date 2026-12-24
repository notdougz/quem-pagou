# Quem Pagou?

Escola, academia, contador, síndico, professor particular: todo mês é a mesma coisa. O Pix cai na conta e alguém precisa abrir o extrato e procurar, um por um, quem pagou e quem não pagou.

Este site cruza o extrato do banco com a sua lista, risca quem pagou e mostra quem falta.

**[quempagou.techdoug.com](https://quempagou.techdoug.com)**

![Lista com os nomes de quem pagou riscados de caneta, ao lado do extrato](public/compartilhar.png)

## Como usar

1. Baixe o extrato no site do banco (OFX, CSV, Excel ou PDF) e solte na página.
2. Cole a lista de quem precisa te pagar: nome, valor e vencimento.
3. Clique em Conferir. Responda as dúvidas e copie a lista de quem falta.

O extrato não sai do seu aparelho. O servidor manda uma regra que proíbe a página de se conectar a qualquer lugar, então nem um erro no código conseguiria enviar os dados.

## Quando ele risca, e quando ele pergunta

Só risca quando o nome e o valor fecham e não existe outra explicação. Cobrar quem já pagou é chato, mas dar baixa em quem não pagou custa dinheiro. Por isso vira pergunta:

- o parente que pagou no lugar (mesmo sobrenome, mesmo valor);
- o nome que o banco cortou, como `PIX TRANSF MARIA S10/12`;
- o valor menor que o combinado;
- duas pessoas com o mesmo nome e um pagamento só;
- a mãe que pagou os dois filhos em um Pix só.

Pix devolvido não conta como pagamento, e o pagamento do mês passado não quita o deste mês. Quando você responde que Carlos paga por Beatriz, ele lembra no mês seguinte.

## Dá para confiar?

O teste em `test/sorteio.test.ts` inventa mil comércios, com o Pix escrito do jeito de sete bancos, e guarda a verdade de cada pagamento para comparar:

| | |
| --- | --- |
| Contas a receber | 36.723 |
| Baixas que ele deu sozinho | 17.691 |
| Baixas em quem não tinha pagado | 20 |
| De quem pagou, resolvidos sem perguntar | 63% |
| Nas dúvidas, a primeira sugestão era a certa | 81% |

Os 20 erros são, quase todos, dois xarás com o mesmo valor. São dados inventados, não extratos reais: confira antes de cobrar alguém.

## Usar na sua empresa

Pode copiar, mudar e usar em sistema fechado, de graça. A licença é MIT.

**Ter a sua cópia.** `npm run build` gera um site parado em `dist/`. Ele roda em qualquer hospedagem ou servidor interno: não precisa de banco de dados, chave nem servidor de aplicação. Fora da raiz do domínio, use `npx vite build --base=/sua-pasta/`.

Duas coisas para acertar na cópia: o endereço em `index.html`, que é `quempagou.techdoug.com`, e as regras de segurança. Elas estão em `public/.htaccess`, que só o Apache e o LiteSpeed leem. Em Nginx, IIS ou CDN, repita aqueles cabeçalhos na configuração.

**Encaixar no seu sistema.** A conferência fica em `src/motor` e a leitura de arquivo em `src/ler`. Só o PDF usa biblioteca de fora:

```ts
import { leArquivo } from './ler/arquivo'
import { leExtrato, leLista } from './ler/texto'
import { casa } from './motor/casa'

const extrato = leExtrato(await leArquivo(arquivo)) // OFX, CSV, Excel ou PDF
const lista = leLista('Larissa Moura 150,00\nTiago Nogueira 150,00', extrato)
const { pagos, duvidas, faltam } = casa(extrato, lista)
```

`duvidas` é o que precisa de uma pessoa. Dar baixa nelas sem perguntar estraga a conta. O exemplo é testado em `test/encaixe.test.ts`.

## Rodar na sua máquina

```sh
npm install
npm run dev
```

`npm test` roda os testes. `npm run build` gera o site em `dist/`.

A leitura de planilha, OFX e CSV foi escrita aqui, sem biblioteca. O PDF usa o [pdf.js](https://github.com/mozilla/pdf.js), que só é baixado quando alguém solta um PDF.

## Licença

[MIT](LICENSE). Use, mude e publique à vontade.
