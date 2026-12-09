# Privacidade: Interact Releases

Última atualização: 09/12/2026

## Resumo

O Interact Releases **não coleta, não envia e não compartilha** dados. Tudo o que ele faz acontece no navegador de quem usa.

## O que fica guardado e onde

No armazenamento local do navegador (`localStorage` da página do Interact e `chrome.storage.local`):

- macros, artigos da Mini Wiki, configurações, cor e tema escolhidos;
- contagem de uso e ordem das macros;
- anotações feitas sobre um atendimento, que são apagadas automaticamente depois de 3 dias;
- áreas da tela que o usuário escolheu esconder;
- rascunho do chamado (título, descrição, telefone e matrícula). Ele só existe para a aba do GLPI aberta pela extensão poder lê-lo, vence em 30 minutos e é apagado assim que o formulário é preenchido.

Nada disso sai do computador. O desenvolvedor não tem acesso a esses dados.

## O que a extensão lê

- **Interact (`interact.tjma.jus.br`):** a conversa aberta na tela, para montar o resumo, as sugestões, o chamado e o PDF.
- **Formulário de chamados (`atendimento.tjma.jus.br/Form/Render/*`):** só para preencher os campos quando o usuário pede.

Ela não atua em nenhum outro site.

## O que a extensão nunca faz

- Enviar mensagens, finalizar conversas ou enviar o formulário do GLPI por conta própria.
- Mandar texto da conversa para servidores, serviços de IA ou ferramentas de análise.
- Rastrear navegação ou coletar senhas.

## Recursos opcionais

- **IA do próprio Edge no Refinar:** se o navegador oferecer a API de reescrita do Edge, que roda no computador e não na nuvem, a extensão mostra mais uma versão da mensagem. Sem ela, só regras locais são usadas.
- **Ponte com a extensão "TJMA - Automação GLPI":** se ela estiver instalada, título, telefone, descrição e matrícula são passados de uma extensão para a outra, dentro do navegador.

## Permissões

- `storage`: guardar as configurações e o rascunho do chamado.
- Acesso a `interact.tjma.jus.br` e `atendimento.tjma.jus.br`: os únicos sites onde a extensão atua.

## Contato

Maxwell Araújo · [github.com/mvsaraujo-ti](https://github.com/mvsaraujo-ti)
