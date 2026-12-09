<p align="center">
  <img src="docs/img/logo.png" width="120" alt="Logotipo do Interact Releases">
</p>

<h1 align="center">Interact Releases</h1>

<p align="center">
  Extensão de navegador que moderniza o <b>Interact MultiAgent</b>, o sistema de atendimento por chat da Central de TI do TJMA.<br>
  Macros com atalhos, resumo da conversa, chamado no GLPI preenchido, PDF da conversa e um visual novo. Tudo roda no próprio navegador.
</p>

<p align="center">
  <img alt="Manifest V3" src="https://img.shields.io/badge/Manifest-V3-1d4ed8">
  <img alt="Edge e Chrome" src="https://img.shields.io/badge/Edge%20%7C%20Chrome-compat%C3%ADvel-0d9488">
  <img alt="JavaScript puro" src="https://img.shields.io/badge/JavaScript-sem%20depend%C3%AAncias-f7df1e">
  <img alt="Privacidade" src="https://img.shields.io/badge/dados-ficam%20no%20navegador-334155">
</p>

<p align="center">
  <img src="docs/img/01-macros-claro.png" width="860" alt="Painel do Interact Releases aberto sobre a tela de atendimento, na aba Macros">
</p>

> As imagens usam uma **tela de demonstração** com nomes e dados fictícios.

## O problema

No suporte remoto (N1), quem atende passa o dia no Interact: responde várias conversas ao mesmo tempo, abre chamados no GLPI e registra o que foi feito. O sistema funciona, mas é antigo. As respostas prontas exigiam copiar e colar, o chamado era digitado do zero e o chat expirava se o atendente demorasse para responder.

O **Interact Releases** foi feito por um atendente para o dia a dia do atendimento. Ele não altera o sistema: só acrescenta ferramentas por cima da página.

## Recursos

### Macros (respostas prontas)
- Digite **`/`** no editor do chat para buscar e inserir uma macro sem tirar a mão do teclado.
- **Alt+Shift+1…9** inserem as favoritas. A ordem é a da lista, e você reorganiza arrastando.
- Variáveis preenchidas na hora: `{{saudacao}}` (Bom dia/Boa tarde), `{{nome}}`, `{{matricula}}`, `{{data}}`, `{{hora}}` e outras.
- Busca sem acento, categorias, favoritas, prévia, editor e importação/exportação em JSON.

<p align="center"><img src="docs/img/02-macros-escuro.png" width="760" alt="Painel de macros no tema escuro"></p>

### Resumo da conversa
- **Em poucas palavras:** quem é o cliente, o que pediu, o que já foi feito e em que pé está.
- Extrai os dados da conversa: matrícula, telefone, e-mail, número de processo, IP e patrimônio, com botões para copiar.
- Feito por regras locais, sem IA na nuvem: **nenhum texto sai do navegador**.

<p align="center"><img src="docs/img/03-resumo.png" width="760" alt="Aba Resumo com o resumo curto da conversa"></p>

### Chamado no GLPI em um clique
- **Alt+G** ou o botão **GLPI · Abrir chamado** montam o título e a descrição (solicitante, demanda em 3ª pessoa, dados informados e, se quiser, o que foi feito).
- Abre o formulário de Requisição ou de Incidente já preenchido. **Quem revisa e envia é sempre o atendente.**

<p align="center"><img src="docs/img/04-chamado-glpi.png" width="760" alt="Janela de abertura de chamado no GLPI"></p>

### Sugestões na tela
Um cartão discreto na coluna da direita sugere a próxima resposta conforme o momento da conversa (cumprimentar, pedir um instante, pedir o ID de acesso remoto, encerrar…). Também tem atalhos para os dados do cliente, o chamado e o PDF.

<p align="center"><img src="docs/img/05-sugestoes.png" width="760" alt="Cartão de sugestões no canto da tela, no tema escuro"></p>

### E mais
- **PDF da conversa** (Alt+P), no estilo print do chat e com as imagens enviadas, gerado localmente com [pdf-lib](https://github.com/Hopding/pdf-lib).
- **Aviso de chat expirando:** som, popup e título da aba piscando antes de o Interact encerrar a conversa por falta de resposta.
- **✨ Refinar** (Alt+R): corrige abreviações e acentos e oferece versões mais formal e mais cordial da mensagem.
- **Tema claro/escuro** e **modo leitura** (Alt+L), com contraste verificado automaticamente (WCAG 4,5:1).
- **Ocultar a lista de chamadas** (Alt+C) para dar mais espaço à conversa, além de áreas da tela que você não usa.
- Cor de destaque à sua escolha.

<p align="center"><img src="docs/img/06-modo-leitura.png" width="760" alt="Modo leitura com balões em tom sépia"></p>

## Atalhos

| Atalho | O que faz |
|---|---|
| `Alt+Z` | Abre e fecha o painel |
| `/` ou `Alt+/` | Busca de macros no editor |
| `Alt+Shift+1…9` | Insere a favorita de número N |
| `Alt+G` | Abrir chamado no GLPI |
| `Alt+P` | Exportar a conversa em PDF |
| `Alt+R` | Refinar a mensagem |
| `Alt+L` | Modo leitura |
| `Alt+C` | Mostrar ou ocultar a lista de chamadas |

## Privacidade

- Não há servidor, telemetria nem IA na nuvem. Resumo, sugestões, refinamento e PDF são feitos no computador do atendente.
- Macros, configurações e anotações ficam no armazenamento local do navegador.
- A extensão só atua em `interact.tjma.jus.br` e no formulário de chamados `atendimento.tjma.jus.br/Form/Render/*`.
- Ela **nunca** envia mensagens, finaliza conversas nem envia o formulário do GLPI por conta própria.

Detalhes em [PRIVACY.md](PRIVACY.md).

## Instalação

1. Baixe este repositório (**Code → Download ZIP**) e extraia.
2. No Edge, abra `edge://extensions` (no Chrome, `chrome://extensions`) e ligue o **Modo de desenvolvedor**.
3. Clique em **Carregar sem compactação** e escolha a pasta extraída.
4. Abra o Interact e clique no botão flutuante no canto inferior direito, ou aperte `Alt+Z`.

## Como funciona (para quem quer olhar o código)

| Parte | Arquivo | Papel |
|---|---|---|
| Painel e recursos no Interact | `interact/interact-releases.js` | Content script. A interface fica num **Shadow DOM**, isolada do CSS do sistema. |
| Formulário do GLPI | `glpi/glpi-form.js` | Preenche os campos com o rascunho criado no Interact, só na aba aberta pela extensão. |
| Service worker | `background.js` | Abre o formulário do GLPI ao lado e cuida do download do PDF. |
| PDF | `lib/pdf-lib.min.js` | Biblioteca MIT embutida. Nada é baixado em tempo de uso. |

Alguns desafios técnicos:
- **Página antiga (GWT + ExtJS) cheia de iframes:** o editor de mensagens é um iframe em `designMode` que o próprio sistema recria. Os ouvintes são religados periodicamente, e o texto é inserido com os eventos que o sistema espera.
- **Tema escuro em uma página que não foi feita para isso:** além do CSS, um verificador calcula o contraste real entre texto e fundo em todos os quadros e corrige o que fica abaixo de 4,5:1.
- **Resumo sem IA:** expressões regulares e regras identificam os papéis (cliente ou atendente), os dados, o assunto e a situação. A descrição do chamado é reescrita em 3ª pessoa.
- **Layout que se recalcula sozinho:** `MutationObserver` e uma rotina de manutenção reaplicam os ajustes quando o Interact redesenha a tela.

## Aviso

Projeto pessoal, sem vínculo oficial com o TJMA nem com a Dígitro. *Interact MultiAgent* é marca da Dígitro Tecnologia. Esta extensão só funciona dentro da rede e dos sistemas do TJMA.

## Autor

**Maxwell Araújo**, Técnico de Suporte Remoto N1 no TJMA, com interesse em segurança da informação e automação.
GitHub: [@mvsaraujo-ti](https://github.com/mvsaraujo-ti)
