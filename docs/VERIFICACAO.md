# Verificação da Opa! Speed Utils 1.2.3

Verificação realizada em 06/11/2026.

## Resultado

- Sintaxe, recursos de manifesto/HTML, versões e quatro catálogos: válidos, com 696 vídeos.
- Suíte Node.js/jsdom: 159 testes, incluindo 29 testes da fila, 24 testes dos templates e a integração do serviço com os recursos anteriores.
- Interfaces verificadas em Chromium Headless Shell com APIs de extensão simuladas e HTML fictício: opções, cartões da fila, menu e campos de formulários/editores.
- Nenhum erro de página registrado na validação do navegador. Menu de 450 × 590 pixels e opções em larguras de 1.200 e 420 pixels sem rolagem horizontal.

Na versão 1.2.3, a alteração é visual. A verificação de sintaxe/pacote e a conferência em Chromium foram repetidas. Os 159 testes funcionais abaixo passaram na versão 1.2.2; a lógica permanece igual.

## Comportamentos cobertos

- Padrões 3+ pendências, Considerar somente, ordenação por inatividade desligada e aviso após 12 horas.
- Conversão dos padrões anteriores, preservação de nomes/tempos personalizados e manutenção das escolhas explícitas depois de salvar a nova versão.
- Horas e minutos carregam tempos anteriores como 1h30, salvam a duração correta e rejeitam zero, frações e combinações fora dos limites.
- Prioridades salvas criam tags prontas sem duplicação e incluem os itens novos no filtro Considerar somente. Criar a tarefa pela tag atualiza o agrupamento em duas abas.
- Cadastro de prioridade e edição de tags compartilham a fila de gravações. Limites são validados antes de gravar os dois conjuntos de dados.
- Avisos Sem interação há e Abra para mapear o tempo com fonte de 12 px, altura mínima de 26 px e largura limitada ao cartão. Sem fundo ou faixa aplicada ao cartão; cores, imagens de fundo, sombras e filtros de outra personalização são preservados, conforme comparação de estilos computados no Chromium.

- Templates com nome/comando/texto, preservação de mensagens multilinha e mais de 20 registros.
- Prefixos proibidos nos dois sentidos, em cadastro, edição, comandos desativados, gravações concorrentes e importação.
- Inserção no editor nativo do Chromium com texto anterior/posterior preservado, linhas em branco exatas e desfazer.
- Texto com marcação HTML permanece literal e não executa código.
- Confirmação de comando por Enter insere a mensagem sem disparar o envio nativo.
- Campos editáveis de texto, busca, URL, telefone, e-mail e senha, textarea e contenteditable recebem expansão. Em e-mail, o teste cobre o comando sozinho e a notificação do formulário.
- Campos desativados, somente leitura, ocultos, áreas inertes e seleções não recolhidas são ignorados.
- Componentes com Shadow DOM aberto, campos criados dinamicamente e editores com formatação herdada são cobertos.
- Mudanças de templates e ativação alcançam abas de domínios diferentes; troca do editor cancela inserções pendentes.
- Edição concorrente mantém o rascunho e exige recarregar a revisão salva antes de sobrescrever.
- Exclusão depende da confirmação no editor; duplicação pede outro comando independente.
- Backup JSON exportado, importação com conflitos ignorados e cópia pelo menu conferidos no navegador.
- Editor de templates em 420 px e menu em 450 × 590 px sem rolagem horizontal.

- Opções com somente um dos quatro painéis visível por vez: fila, pendências, vídeos ou mensagens.
- Troca de aba a partir do fim da página, navegação fixa no topo e retorno ao início.
- Rascunhos de nomes de grupos, mensagem e título de vídeo preservados ao alternar entre painéis.
- Navegação por teclado e links diretos, incluindo os antigos links de título de seção.


- Cabeçalhos laranja de 38/32 pixels, sem barra de status ou configuração na fila.
- Largura conferida na lateral de 365 pixels e em uma lateral de 300 pixels com padding nativo.
- Ausência do subgrupo Outros; tarefas pontuais ficam visíveis diretamente após os subgrupos.
- Subgrupos de tags prontas começam recolhidos e preservam a escolha de abertura entre abas.
- Tags prontas personalizadas e itens configurados nas prioridades/lista permitida podem criar subgrupos.
- A troca para Meus departamentos restaura a visibilidade antes do manipulador nativo, inclusive com classes de seleção desatualizadas; a volta para Meus atendimentos retoma a organização.
- Estados ARIA dos filtros e ocultação nativa no elemento interno do cartão são respeitados.

- Grupos de 3+ pendências, 2, 1 e nenhuma pendência, com exclusão das tarefas concluídas.
- Etiquetas nativas como Aguardando cartão em Sem pendências, mesmo quando as etiquetas nativas estão ocultas por CSS.
- Filtros ignorar/considerar somente, fontes tarefas/etiquetas/ambas e prioridades configuráveis.
- Cada cartão aparece uma vez, mantendo seus nós e eventos de clique originais.
- Fixados, ordenação, recolhimento salvo e indicação de mensagens não lidas nos grupos fechados.
- Concluir uma tarefa muda o grupo em duas abas e preserva o rascunho de mensagem.
- Alertas a partir da mensagem mais recente carregada, exceções e indicação de tempo ainda não mapeado.
- Notificação nova sem horário disponível invalida o tempo anterior em vez de exibir um alerta desatualizado.
- Conferência de protocolo/ID e espera pela atualização das mensagens durante a troca de atendimento.
- Cartões reciclados, lista substituída, alternância de filtros e restauração de ordem/visibilidade.
- Marcadores ativos da OpaAlert pausam o organizador para evitar disputa pela fila.
- Atualizações da própria extensão e alterações em partes não relacionadas da página não criam ciclos de observadores.
- Configurações e horários passam por validação de dados, remetente, origem e frame.

## Limites

Não foi acessada uma sessão autenticada do Opa! nem foram enviados dados de clientes. A validação utiliza seletores observados no código distribuído da OpaAlert e no adaptador existente da Speed Utils, com páginas e APIs simuladas. O carregamento nativo da extensão completa e o HTML atual do ambiente de atendimento devem ser conferidos após instalar. Mudanças futuras no HTML do Opa! podem exigir ajuste de seletores.

A expansão de templates foi testada em campos e editores HTML fictícios, incluindo o editor identificado por `input_envio_msg`, com inserção nativa de texto e linhas em branco. Não foi usada uma sessão autenticada do Opa! ou de outros serviços. Editores com canvas, Shadow DOM fechado ou modelo de edição próprio podem exigir integração específica. A barra de endereços e as páginas internas/protegidas pelo Chrome ficam fora do alcance dos scripts de conteúdo.

O agrupamento considera os cartões carregados em Meus atendimentos. A inatividade considera a última mensagem carregada no atendimento, de qualquer lado, e não mede o SLA de resposta do atendente. Sem um horário mapeado, o módulo não calcula um tempo presumido. Notificações cujo estado não muda no HTML podem não revelar a chegada de outra mensagem até abrir o atendimento.

## Conferência após atualizar

1. Substitua os arquivos dentro da mesma pasta da Speed Utils instalada, recarregue a extensão, conceda acesso aos sites se o Chrome solicitar e recarregue as páginas abertas. Desative a OpaAlert para usar a fila da Speed Utils.
2. Em Meus atendimentos, adicione uma tarefa e confira o grupo de 1 pendência e o subgrupo correspondente.
3. Adicione outras tarefas e confira os grupos de 2 e de 3+ pendências.
4. Conclua todas e confira Sem pendências. Um atendimento com etiqueta nativa Aguardando cartão deve ter esse subgrupo quando essa etiqueta estiver considerada nas configurações.
5. Confira uma tarefa pontual solta após os subgrupos; abra um subgrupo e confira que o estado é mantido. Troque para Meus departamentos e confirme o filtro nativo; volte para Meus atendimentos.
6. Abra um atendimento para mapear o horário e ajuste Horas e Minutos em Opções → Organização da fila para conferir o alerta. O padrão é 12h e 0min.
7. Em Opções → Mensagens, crie um template e confira a expansão no chat e em um campo de texto de outro site. Tente cadastrar /nf e /nfcom e confirme o bloqueio. Templates já cadastrados devem funcionar sem recadastro.
8. Confira os quatro recursos no menu e nas opções.
9. Adicione um item de prioridade, salve e confira sua tag pronta em Pendências. Use a tag para criar uma tarefa e confira o subgrupo correspondente.

Os comandos de desenvolvimento estão no README.md. As dependências npm são necessárias somente para os testes.
