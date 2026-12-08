# Opa! Speed Utils 1.5.7

Vídeos, pendências, organização da fila e templates na mesma extensão.

## Se você já usa uma versão anterior

1. Extraia o ZIP novo.
2. Copie o conteúdo da pasta `opa-speed-utils` para a mesma pasta da versão instalada, substituindo os arquivos.
3. Abra `chrome://extensions` e clique em Recarregar na Opa! Speed Utils. Mantenha a extensão instalada para preservar as tarefas e personalizações.
4. Se o Chrome solicitar, conceda acesso aos sites para usar os templates. Recarregue as páginas abertas; desative a OpaAlert para usar a organização da fila da Speed Utils.

## Primeira instalação

1. Extraia o ZIP em uma pasta permanente.
2. Em `chrome://extensions`, ative o Modo do desenvolvedor.
3. Clique em Carregar sem compactação e escolha a pasta `opa-speed-utils`, que contém `manifest.json`.
4. Desative Speed Vídeos, Pendências e OpaAlert se estiverem instaladas separadamente.
5. Recarregue o Opa! e fixe a nova extensão na barra do navegador.

## Como usar

- Vídeos: botão junto ao campo de mensagem, com pesquisa, favoritos e atualização das pastas públicas. O pacote reúne 775 vídeos em quatro setores, com 250 em Estoque.
- Na aba Detalhes, Pendências fica entre o Painel do cliente e Informações. O ícone da extensão mostra o resumo.
- O cabeçalho permite copiar o protocolo com um clique.
- O cartão mostra um P com confirmação verde quando Pendência externa ou Aguardando cliente está marcada. O indicador acompanha a confirmação do Opa! na aba aberta.
- No ícone da extensão, abra Pendência externa para consultar as duas opções. Um atendimento permanece em Marcados enquanto pelo menos uma estiver ativa. Clique em um item para copiar o protocolo.
- O seletor de motivo recebe uma borda vermelha quando vazio.
- Fila: em Meus atendimentos, grupos de 3+ pendências, 2, 1 e nenhuma pendência, com subgrupos como Abrir extra setor e Aguardando cartão.
- Grupos vazios ficam ocultos. Tarefas pontuais ficam soltas ao final de cada grupo; os subgrupos por tags prontas e etiquetas começam fechados.
- Mensagens: em Opções → Mensagens, cadastre Nome, Comando e Texto. Ao digitar o comando em um campo de texto ou editor compatível dos sites, ele se transforma na mensagem. Os mesmos templates funcionam no Opa! e nos demais sites.
- Digite comandos com ponto, como .fim5. Os atalhos antigos passam a usar ponto automaticamente e a proteção contra prefixos vale nas importações.
- Mensagens no ícone da extensão: consulte e copie os templates ou abra Gerenciar.
- Opções: escolha Organização da fila, Pendências, Vídeos ou Mensagens para mostrar somente as configurações daquele recurso.
- Opções → Organização da fila: personalize os nomes, itens considerados/ignorados, prioridades e aviso de inatividade. Considerar somente vem selecionado. Ao salvar, os itens de prioridade também aparecem como tags prontas em Pendências; os novos itens entram na lista de agrupamento.
- Aba Fila no ícone da extensão: ligue ou desligue agrupamento, ordem automática e avisos rapidamente.

O aviso aparece somente na mensagem do cartão e preserva as cores aplicadas pelo Opa! e por outras extensões. O aviso padrão é de 12 horas sem interação, configurável nos campos Horas e Minutos. Destacar os atendimentos sem interação na ordenação vem desmarcado. Abra cada atendimento para mapear o horário da última mensagem carregada. O cálculo inclui mensagens de qualquer lado e não é um SLA de resposta. Itens sem horário conhecido recebem uma indicação de mapeamento, que pode ser ocultada nas opções.

Ao trocar para Meus departamentos, a organização da extensão é suspensa para deixar o filtro do Opa! trabalhar sobre os cartões originais.

Os templates não têm limite de 20 cadastros e ficam neste perfil do navegador. Use Exportar para fazer backup ou compartilhar um arquivo e Importar para carregar um backup da Speed Utils. As mensagens são inseridas como texto, com suas quebras de linha em caixas multilinha e espaços em campos de uma linha. O envio depende da sua ação. Para preencher um campo de e-mail, digite o comando sozinho.

As tarefas e configurações ficam neste perfil do navegador. Concluir uma tarefa atualiza o grupo do atendimento e sua etiqueta no cartão. Não há consulta à API do Opa! nem alteração da fila dos outros atendentes.

Mais detalhes e exemplos no README.md. A verificação e os limites dos testes constam em docs/VERIFICACAO.md.
