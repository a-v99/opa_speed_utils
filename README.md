# Opa! Speed Utils

Versão 1.5.7. Extensão com vídeos, checklist, agrupamento da fila e avisos no Opa! Suite, além de templates de mensagens nos sites do navegador.

## Instalação

1. Extraia `Opa-Speed-Utils-v1.5.7.zip` em uma pasta permanente.
2. Abra `chrome://extensions` e ative o Modo do desenvolvedor.
3. Clique em Carregar sem compactação e selecione a pasta `opa-speed-utils`, que contém `manifest.json`.
4. Desative as extensões antigas Speed Vídeos, Pendências e OpaAlert.
5. Recarregue a página `https://suporte.ixcsoft.com.br` e fixe a Opa! Speed Utils na barra do navegador.

Na primeira instalação, os catálogos e quatro tags prontas estão incluídos e o checklist começa vazio. Se já usa uma versão anterior da Speed Utils, siga a atualização abaixo para manter as tarefas e personalizações.

## Atualizar de uma versão anterior

1. Extraia o pacote novo.
2. Copie o conteúdo da nova pasta `opa-speed-utils` para dentro da mesma pasta que já está instalada, substituindo os arquivos.
3. Em `chrome://extensions`, clique em Recarregar na Opa! Speed Utils. Mantenha a extensão instalada, para preservar seus dados.
4. Desative a OpaAlert e recarregue a página do Opa!.
5. Abra a aba Fila no menu da extensão ou Opções → Organização da fila.

As chaves de tarefas, tags, catálogos e favoritos da 1.0.0 foram mantidas. A atualização usa a mesma extensão, instalada no mesmo caminho.

## Organização da fila

- Funciona na lista Meus atendimentos e considera os cartões carregados na página. Ao trocar para Meus departamentos, restaura os cartões antes da filtragem nativa e retira seus cabeçalhos.
- No novo visual, os grupos aparecem quando a lista está inteira na página. Durante o carregamento parcial, a extensão mantém a rolagem do Opa! e exibe os indicadores nos cartões carregados.
- Grupos de 3+ pendências, 2, 1 e nenhuma pendência, com nomes e ordem configuráveis. Grupos vazios não são exibidos.
- Subgrupos por tags prontas, etiquetas nativas do Opa! ou ambas. Por exemplo: `1 pendência → Abrir extra setor` e `Sem pendências → Aguardando cartão`.
- Tarefas pontuais digitadas para um evento, como Validar com fulano, permanecem soltas ao final do grupo de quantidade. Não existe um subgrupo Outros.
- Tags prontas personalizadas também podem formar subgrupos. Para tornar uma tarefa pontual um subgrupo, cadastre seu nome nas prioridades ou em Considerar somente.
- Subgrupos começam recolhidos; a preferência de abrir ou fechar fica salva. Os cartões soltos continuam visíveis quando o grupo de quantidade está aberto.
- Cabeçalhos com laranja e fundo discreto: 38 pixels no grupo principal e 32 no subgrupo, com fontes maiores e largura ajustada à lateral. As configurações ficam no menu da extensão.
- Quando um atendimento tem vários itens, o de maior prioridade define seu subgrupo. Ele aparece uma vez; a contagem usa todas as tarefas ainda abertas.
- O filtro padrão é Considerar somente, com as tags prontas padrão já listadas. Também é possível ignorar itens. O filtro não altera a contagem de pendências.
- Prioridades personalizadas, com arrastar e soltar ou botões de subir/descer. Ao salvar, cada prioridade fica disponível nas tags prontas de Pendências, sem duplicar nomes equivalentes. Itens novos também entram na lista de subgrupos quando Considerar somente está selecionado. Remover uma prioridade mantém sua tag pronta e as tarefas já criadas.
- Fixados em um grupo próprio, contadores e recolhimento salvo. Uma bolinha laranja ao lado do nome do grupo ou subgrupo indica mensagens não lidas, inclusive quando estiver recolhido.
- Ordem automática dos cartões por mensagens não lidas, prioridade e ordem original do Opa! nos empates. A ordenação por inatividade vem desmarcada e pode ser ativada nas opções.
- Ao adicionar, concluir ou remover tarefas, os grupos são atualizados nas abas abertas do mesmo perfil.
- Agrupamento, ordem automática e alertas podem ser ligados ou desligados separadamente na aba Fila. Nas opções, use Salvar organização para aplicar as personalizações.

Para agrupar apenas por etiqueta/tarefa, desmarque Separar por quantidade. Para usar somente os quatro grupos de quantidade, desmarque Criar subgrupos.

## Avisos de inatividade

O limite padrão é 12 horas. Configure nos campos Horas e Minutos, entre 1 minuto e 7 dias. Os avisos Sem interação há e Abra para mapear o tempo têm fonte de 12 px e mais espaço. O aviso fica somente na mensagem do cartão, sem alterar seu fundo, filtro ou faixa lateral. As cores do Opa! e de outras extensões são preservadas. Não envia mensagens ao cliente.

O tempo considera a última mensagem carregada no atendimento, de qualquer lado. Abra o atendimento para mapear o horário. A extensão lê os atributos de horário já presentes na página, sem consultar a API do Opa!. Se uma nova notificação indicar que o horário pode estar desatualizado, o cartão volta a solicitar o mapeamento até carregar a mensagem mais recente.

É possível ignorar os alertas por nome de tarefa pendente ou etiqueta nativa e ocultar a indicação dos tempos ainda não mapeados. Esse cálculo representa inatividade desde a última mensagem carregada; não equivale ao SLA de resposta do atendente.

A organização altera a apresentação local dos cartões com CSS. Desligá-la restaura a ordem e visibilidade do Opa!. Se a extensão detectar marcadores ativos da OpaAlert, pausa a própria organização para evitar disputa pela fila; desative a OpaAlert e recarregue o Opa!.

## Avisos no atendimento

O cabeçalho do chat mostra o protocolo em um botão. Clique nele para copiar o valor.

O canto inferior direito dos seus cartões mostra um P com confirmação verde quando há Pendência externa ou Aguardando resposta do cliente marcada. Passe o mouse para ver qual marcação está ativa. O indicador acompanha as marcações que o Opa! recebe do servidor, inclusive após marcar ou desmarcar, sem ler o texto do chat.

Na lateral do atendimento aberto, o seletor de motivo ganha uma borda vermelha enquanto estiver vazio.

## Pendência externa no menu

Abra Meus atendimentos no Opa! para a extensão confirmar quem está logado. No ícone da extensão, selecione Pendência externa para listar os atendimentos em aberto atribuídos ao seu perfil. Marcados inclui atendimentos com pelo menos uma das duas opções confirmadas. Sem marcação reúne os que têm as duas opções desmarcadas. A confirmar indica que ainda falta um estado para classificar o atendimento. Clique em um item para copiar o protocolo.

A lista e o P acompanham as mudanças recebidas na aba aberta, sem precisar recarregar a página a cada marcação. Para marcar ou desmarcar, use o controle do próprio Opa!.

## Vídeos

- Botão Vídeos junto ao campo de mensagem do atendimento.
- Catálogos Fiscal, Estoque, Financeiro e Integrações Gerais, com 775 vídeos. Estoque tem 250 vídeos de ordens de serviço, estoque geral, itens patrimoniais e relatórios.
- Pesquisa, favoritos, links úteis, mensagem personalizada e títulos editáveis.
- Pastas públicas pessoais do Drive e atualização manual de pastas e subpastas.
- Inserção no rascunho do chat; o atendente revisa e envia a mensagem.
- Nomes sinalizados para descarte e pastas de regravação continuam seguindo as regras do Speed Vídeos.

## Pendências

- Checklist individual na lateral de cada atendimento. Na aba Detalhes do novo Opa!, a seção recolhível fica entre o Painel do cliente e Informações.
- Tags prontas personalizáveis: adicionar e remover pelo botão Gerenciar.
- Indicador de quantidade e tarefas em formato de tags nos cartões.
- Enquanto houver pendências, as tags nativas ficam ocultas apenas naquele cartão. Ao concluir todas, voltam a aparecer; as tags da lateral permanecem disponíveis.
- Aba Pendências no ícone da extensão, com resumo dos atendimentos e opção de concluir/reabrir tarefas.
- O resumo mostra o protocolo de cada atendimento. Para tarefas já salvas, o protocolo aparece quando a extensão o identifica na fila ou ao abrir o atendimento no Opa!.
- Alterações refletidas entre abas abertas do mesmo perfil do navegador.

## Templates de mensagem

- Abra Opções → Mensagens. A lista mostra nome e comando; selecionar um template abre o texto completo no editor ao lado.
- Use Novo template, informe Nome, Comando e Texto, e clique em Salvar template. Um exemplo de comando é `.fim5`.
- Atalhos antigos e backups com barra passam a usar ponto ao carregar.
- Por padrão, terminar de digitar o comando em um campo de texto ou editor compatível de qualquer site HTTP/HTTPS expande o texto. Também é possível escolher confirmação por Espaço ou Tab.
- Se um comando ainda estiver aguardando expansão, Enter confirma a inserção sem enviar a mensagem ou o formulário. Depois da expansão, o envio segue o comportamento normal do site e depende da sua ação.
- Preserva o texto anterior/posterior ao comando e as quebras de linha em caixas multilinha. Em campos de uma linha, as quebras viram espaços. Funciona também em campos de busca, observações e outros editores compatíveis do Opa!.
- Funciona em campos editáveis de sites HTTP/HTTPS, como caixas de texto, busca, URL, telefone, e-mail, senha, textarea e contenteditable. Em campos como os de e-mail, digite o comando sozinho para preencher o valor inteiro.
- A atualização amplia o acesso dos templates aos sites. Se o Chrome solicitar, conceda o acesso para usar os comandos e recarregue as páginas abertas. Vídeos, pendências e fila continuam vinculados ao Opa!.
- O cadastro e a importação reservam o comando e seus prefixos. Se existir `.nf`, por exemplo, o cadastro de `.nfcom` fica bloqueado mesmo com `.nf` desativado.
- Permite pesquisar, editar, duplicar, ativar/desativar e excluir templates. A duplicação exige um comando novo e independente.
- A aba Mensagens do menu da extensão permite consultar, visualizar e copiar os textos.
- Exportar gera um backup JSON local. Importar aceita backups Speed Utils e ignora comandos repetidos ou em conflito, preservando os existentes.
- Não há limite de 20 templates nem serviço pago. Os dados ficam no perfil do navegador e usam o armazenamento local já disponível.
- A primeira instalação começa sem templates; não existe importação automática de dados do TextBlaze. Evite manter o mesmo comando ativo em dois expansores.

Mais detalhes em `docs/MENSAGENS.md`.

## Opções e dados

As opções têm quatro abas: Organização da fila, Pendências, Vídeos e Mensagens. Apenas o conteúdo da aba selecionada é exibido. As configurações de mensagem, títulos e catálogo ficam em Vídeos; os controles de checklist ficam em Pendências.

A navegação permanece disponível no topo durante a rolagem. Trocar de aba volta ao início da página e preserva os campos em edição enquanto a página estiver aberta. Use os botões de salvar de cada formulário para persistir as alterações. Os links diretos continuam abrindo a seção correspondente.


Abra Opções pelo menu da extensão. Vídeos, exibição de pendências, agrupamento, ordenação e alertas têm controles separados. Desativar um recurso mantém seus dados salvos; o organizador continua contando as tarefas salvas mesmo se a exibição do checklist estiver desligada.

Tarefas, tags, favoritos, configurações de fila, horários mapeados e templates ficam no perfil local do navegador. Não há sincronização entre computadores ou atendentes. O mapa de horários mantém no máximo 1.000 atendimentos, descartando registros sem atualização há mais de 30 dias. Não são salvos nomes de clientes nem textos de mensagens nesse mapa. A integração de atendimentos atende `https://suporte.ixcsoft.com.br`; os templates operam nos campos compatíveis dos sites HTTP/HTTPS.

Na atualização, os padrões anteriores de 7 horas, ordenação por inatividade ativa, nome 3 ou mais pendências e filtro ignorar com lista vazia são ajustados aos novos padrões. Nomes de grupos, outros tempos e filtros com listas personalizadas são mantidos. Depois de salvar nesta versão, as escolhas explícitas passam a ser preservadas nas próximas aberturas.

## Atualizações e compartilhamento

Distribua o mesmo ZIP para todos os usuários. Para atualizar esta extensão futuramente, substitua os arquivos dentro da mesma pasta instalada, clique em Recarregar em `chrome://extensions` e recarregue as páginas onde deseja usar os recursos.

A consulta Atualizar do catálogo busca vídeos no Drive; ela não instala versões novas da extensão. Este pacote usa instalação manual.

## Desenvolvimento

O pacote inclui código-fonte, testes, catálogos e rotina de empacotamento. Não é necessário instalar Node.js para usar a extensão.

Para verificar o código, use Node.js 22 ou superior:

```bash
npm ci --ignore-scripts
npm run check
npm test
npm run package
```

O ZIP é gerado em `dist/`. As dependências npm são usadas apenas nos testes.

A versão 1.0.0 foi construída a partir dos arquivos `opa_speed_videos-v0.8.7-github.zip` e `Opa-Pendencias-v0.4.0.zip`. O código-fonte está em [a-v99/opa_speed_utils](https://github.com/a-v99/opa_speed_utils).

Consulte `docs/VERIFICACAO.md` para os testes e suas limitações.
