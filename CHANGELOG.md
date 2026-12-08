# Alterações

## 1.5.7 — 04/12/2026

- O catálogo de Estoque passa a consultar a pasta-mãe do setor e inclui 66 vídeos de Estoque Geral, Itens Patrimoniais e Query Builder, chegando a 250 vídeos.

## 1.5.6 — 01/12/2026

- Fixados exibe a bolinha de mensagens não lidas mesmo recolhido. A extensão também reconhece o aviso quando o Opa! o coloca na linha do atendimento ou na parte externa do cartão.

## 1.5.5 — 01/12/2026

- Grupos e subgrupos mostram uma bolinha laranja ao lado do nome quando algum atendimento tem mensagem não lida no Opa!, inclusive com os cartões recolhidos.

## 1.5.4 — 30/11/2026

- O resumo de Pendências mostra o protocolo do Opa! no título de cada atendimento. As tarefas antigas recebem o protocolo quando a extensão o identifica na fila ou no atendimento aberto.

## 1.5.3 — 26/11/2026

- A aba Pendência externa e o P✓ são limitados aos atendimentos atribuídos ao perfil logado no Opa!. A extensão confirma o usuário pela fila Meus atendimentos e remove a seleção de outros atendentes.

## 1.5.2 — 25/11/2026

- O P✓ e a tabela acompanham as chamadas de Pendência externa e Aguardando cliente do novo Opa! quando o servidor confirma a ação, mesmo quando a resposta omite o novo estado.

## 1.5.1 — 25/11/2026

- O P e a lista do menu acompanham a marcação e a desmarcação na aba aberta, incluindo as respostas do Opa! por Fetch e XMLHttpRequest.
- Aguardando cliente e Pendência externa seguem a mesma regra. Basta uma das duas opções ativa para o atendimento ficar em Marcados.
- O indicador usa os dados recebidos do Opa!. A validação por texto do chat foi removida.

## 1.5.0 — 25/11/2026

- Aba Pendência externa no menu, com atendimentos marcados, sem marcação ou a confirmar e cópia de protocolo.
- O P com confirmação verde usa o estado de Pendência externa recebido pelo Opa! e os avisos de Aguardando resposta do cliente.
- A leitura da fila é passiva e a marcação continua disponível no próprio Opa!.

## 1.4.0 — 19/11/2026

- O link no rodapé das opções passa a apontar para o repositório [a-v99/opa_speed_utils](https://github.com/a-v99/opa_speed_utils), com o nome atual do projeto.

## 1.3.13 — 19/11/2026

- Reconhece `unchecked waiting for customer` e `unchecked external pending` como desmarcações, inclusive após avisos de marcação em outro idioma.
- Aceita também `checked` para marcações em inglês. O P permanece apenas enquanto alguma marcação conhecida estiver ativa.
- Catálogos atualizados pelas pastas públicas do Speed Vídeos em 19/11/2026: 14 vídeos novos (1 Fiscal, 10 Financeiro e 3 Integrações), totalizando 709 vídeos disponíveis no pacote.
- Instalações com catálogos salvos anteriores recebem também os vídeos novos do pacote.

## 1.3.12 — 17/11/2026

- Reconhece os avisos de pendência externa e aguardando cliente em português, espanhol e inglês.
- Um único P com confirmação verde indica qualquer uma das marcações ativas. Sem marcação conhecida ativa, o indicador fica oculto, sem X vermelho.
- Reconhece os nomes de Meus atendimentos nos três idiomas para manter o indicador com a interface traduzida.

## 1.3.11 — 17/11/2026

- Indicador discreto PE ou AC no canto inferior do cartão, com confirmação verde ou X vermelho e prioridade para PE.

## 1.3.10 — 17/11/2026

- O cabeçalho passa a oferecer somente a cópia do protocolo.

## 1.3.9 — 17/11/2026

- Botões no cabeçalho do atendimento para copiar o protocolo e o IP externo do IXC Sistema.

## 1.3.8 — 17/11/2026

- Cartões mostram Pendência externa e Aguardando resposta do cliente a partir das marcações do histórico carregado no chat.

## 1.3.7 — 17/11/2026

- A fila agrupa os cartões presentes e atualiza os grupos conforme outros cartões aparecem, independentemente da altura disponível na tela.

## 1.3.6 — 17/11/2026

- A organização da fila carrega os cartões fora da área visível antes de agrupar filas maiores, como a do N2.

## 1.3.5 — 17/11/2026

- Mensagens identifica campos editáveis pelo navegador e aceita atalhos em campos de e-mail e outros campos compatíveis.

## 1.3.4 — 17/11/2026

- O Speed Vídeos lembra a última escolha de “Incluir mensagem e título ao inserir”.

## 1.3.3 — 17/11/2026

- A pesquisa de vídeos bloqueia os atalhos de teclado do Opa! enquanto o campo está em foco.

## 1.3.2 — 17/11/2026

- O campo Comando da seção Mensagens mostra `.início` como exemplo.

## 1.3.1 — 17/11/2026

- Pendências fica entre o Painel do cliente e Informações, com seta à esquerda para abrir ou recolher.

## 1.3.0 — 17/11/2026

- Pendências, indicadores na fila e botão de Vídeos compatíveis com o novo layout do Opa! Suite.
- Checklist na lateral do atendimento, logo abaixo de Detalhes e Mídias. Os cartões usam o mesmo identificador do atendimento para consultar as tarefas.
- Agrupamento na lista de Meus atendimentos quando todos os cartões estão carregados, com horários de interação lidos do novo chat.
- Templates passam a expandir com ponto, como `.fim5`. Atalhos e backups antigos são reconhecidos no formato novo.

## 1.2.5 — 16/11/2026

- Borda vermelha no seletor “Informar motivo do atendimento” quando o motivo estiver vazio.
- Texto vermelho em “Aguardando resposta do cliente” e “Pendência externa” quando as duas opções estiverem desmarcadas.

## 1.2.4 — 16/11/2026

- O atendimento aberto mostra um aviso quando estiver sem motivo vinculado.
- Um segundo aviso aparece quando “Aguardando resposta do cliente” e “Pendência externa” estiverem desmarcadas. Os avisos acompanham o estado de cada campo.

## 1.2.3 — 06/11/2026

- Removidos o fundo vermelho e as faixas laterais dos cartões com alertas de inatividade ou horário não mapeado.
- Mantidas as mensagens Sem interação há e Abra para mapear o tempo, com o mesmo tamanho e funcionamento.
- Cores, filtros e destaques dos cartões aplicados pelo Opa! ou por outras extensões são preservados.

## 1.2.2 — 06/11/2026

- Nome padrão do grupo maior alterado para 3+ pendências.
- Considerar somente fica selecionado por padrão, com as tags padrão na lista. A ordenação por inatividade vem desmarcada.
- Prioridades salvas também criam as tags prontas correspondentes em Pendências, preservando IDs e evitando duplicações. Novos itens entram na lista de subgrupos quando Considerar somente está selecionado.
- Cadastro de prioridades e tags feito em uma gravação conjunta, com validação dos limites antes de salvar.
- Tempo sem interação configurado em Horas e Minutos, com padrão de 12 horas.
- Avisos dos cartões ampliados para fonte de 12 px e altura mínima de 26 px.
- Padrões antigos convertidos uma vez, mantendo nomes, tempos e filtros personalizados diferentes dos padrões anteriores.

## 1.2.1 — 2026-11-06

- Templates de mensagem passam a funcionar nos campos de texto e editores compatíveis dos sites HTTP/HTTPS, além do Opa!, usando os mesmos cadastros.
- Suporte a textarea, inputs de texto/busca/URL/telefone, contenteditable, frames e componentes com Shadow DOM aberto. Campos de uma linha recebem espaços no lugar das quebras de linha.
- Campos de senha, ocultos, somente leitura, desativados ou inertes são ignorados.
- Somente os scripts dos templates recebem o novo alcance; a fila, as pendências e os vídeos permanecem no Opa!.
- Ajustadas as orientações no menu e nas opções para o uso geral no navegador.

## 1.2.0 — 06/11/2026

- Novo módulo Mensagens com templates locais: nome, comando e texto completo.
- Editor com lista lateral, pesquisa, prévia, duplicação, ativação e exclusão confirmada.
- Expansão automática no campo de mensagem do Opa!, com modo opcional de confirmação por Espaço ou Tab.
- Preservação do rascunho, texto após o cursor, linhas em branco e operação nativa de desfazer.
- Bloqueio de comandos iguais ou prefixos entre si, nas duas direções, com validação serial no serviço.
- Configurações e templates atualizados entre as abas abertas, sem limite de 20 cadastros.
- Backup e importação de arquivos JSON Speed Utils; conflitos são ignorados sem sobrescrever templates existentes.
- Quarta aba no menu e nas opções, com consulta e cópia de mensagens.
- Controle de revisão protege contra sobrescrita de edições feitas em outra janela.
- Cabeçalhos de grupos ampliados para 38 px e subgrupos para 32 px, com fonte maior.
- Sem novas permissões ou chamadas à API do Opa!.


## 1.1.2 — 06/11/2026

- Tela de opções dividida em três abas: Organização da fila, Pendências e Vídeos.
- Apenas o painel selecionado fica visível; todas as configurações de vídeos ficam juntas.
- Campos em edição preservados ao alternar entre abas, sem recriar os formulários.
- Navegação disponível no topo durante a rolagem e retorno ao início ao trocar de aba.
- Links diretos para as seções preservados e navegação por setas, Home e End.


## 1.1.1 — 06/11/2026

- Tema laranja alinhado ao Opa! nos cabeçalhos, menu, opções e ícone.
- Cabeçalhos de 26 px e subgrupos de 24 px, sem exceder a largura da lateral.
- Remoção da barra de quantidade/agrupamento ativo e do botão de configuração dentro da fila.
- Remoção do subgrupo Outros: cartões sem classificação ficam soltos após os subgrupos, dentro do grupo de quantidade.
- Tarefas pontuais não criam subgrupos automaticamente; tags prontas e itens configurados continuam agrupáveis.
- Subgrupos inicialmente recolhidos, com estado aberto/fechado salvo e contadores de mensagens preservados.
- Grupos vazios sempre ocultos e retirada da opção de mostrá-los.
- Restauração de cartões antes da troca de filtro; agrupamento suspenso em Meus departamentos, respeitando classes e estados ARIA.
- Contagem respeita cartões ocultados pelo Opa!, inclusive quando a ocultação está no elemento interno do cartão.
- Preservação das tarefas, preferências, horários mapeados e permissões anteriores.

## 1.1.0 — 06/11/2026

- Organização de Meus atendimentos por quantidade de pendências: 3 ou mais, 2, 1 e nenhuma.
- Subgrupos por tarefas e/ou etiquetas nativas, incluindo Aguardando cartão em Sem pendências.
- Filtros para ignorar ou considerar somente determinados itens e prioridades com arrastar e setas.
- Nomes e ordem dos grupos, fixados no topo, contadores e grupos recolhidos salvos por perfil.
- Indicadores de mensagens não lidas em grupos recolhidos e organização opcional dos cartões.
- Alertas visuais de inatividade com limite ajustável, exceções e mapeamento dos horários presentes na página.
- Aba Fila com controles rápidos e configurações completas em Opções.
- Proteção contra disputa de organização com marcadores ativos da OpaAlert.
- Preservação de dados e permissões da versão 1.0.0; nenhuma nova permissão de navegador.
- Testes da organização e validação visual em Chromium Headless Shell.

## 1.0.0 — 05/11/2026

- Speed Vídeos e Pendências reunidos na Opa! Speed Utils.
- Um manifesto, um serviço em segundo plano e uma fila compartilhada de gravações.
- Menu com abas Vídeos e Pendências, resumo das tarefas e conclusão pelo menu.
- Opções centralizadas e ativação independente dos dois recursos.
- Catálogos, personalizações de vídeos, tags prontas e tarefas nos cartões preservados como funcionalidades.
- Instalação nova, com dados padrão e checklist vazio.
- Ícone próprio, instruções e empacotamento de instalação/código-fonte.
