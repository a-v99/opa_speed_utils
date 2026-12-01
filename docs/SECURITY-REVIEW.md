# Revisão técnica — Opa! Speed Utils 1.2.3

## Acesso

O manifesto usa Manifest V3. O acesso da integração de atendimentos é `https://suporte.ixcsoft.com.br/*`. Os scripts isolados de templates são declarados separadamente para sites HTTP/HTTPS e seus frames compatíveis, inclusive about:blank de um site autorizado. Isso amplia o acesso aos sites em relação à versão 1.2.0. A consulta a `https://drive.google.com/*` é opcional e solicitada ao atualizar/adicionar uma pasta pública.

As permissões são storage (dados locais), scripting (integração dos vídeos) e clipboardWrite (cópia de links). As pendências usam scripts declarados para o mesmo endereço do Opa!.

## Dados e mensagens

As gravações de vídeos, pendências, fila e templates compartilham a fila serial do serviço em segundo plano. As tarefas são indexadas por ID do atendimento, com prefixo próprio. A importação de templates aceita o formato JSON da Speed Utils, validando o arquivo antes da gravação.

Mensagens dos módulos verificam a identidade da extensão e o contexto de origem. As alterações de configurações exigem uma página da extensão. Alterações das tarefas também aceitam o quadro principal de um atendimento no domínio autorizado.

Rótulos de tarefas e tags são renderizados com textContent; listas e valores são validados antes das gravações. O módulo de vídeos mantém a validação de catálogos, URLs, pastas e títulos existente no Speed Vídeos.

## Comportamento no atendimento

A inserção de vídeos escreve texto simples no rascunho. A extensão não envia mensagens automaticamente. As tarefas não são gravadas na API do Opa!: seus dados ficam no perfil do navegador.

A ocultação das tags nativas depende da presença das etiquetas de tarefas apenas no cartão correspondente. Desativar o recurso ou concluir todas as tarefas remove essas etiquetas e restaura a exibição das tags.

Os scripts não carregam bibliotecas remotas. As dependências npm são exclusivas dos testes e não são necessárias para usar a extensão.

## Organização da fila

O novo módulo usa apenas o domínio já autorizado e storage.local; não adiciona permissões. Nomes de grupos e itens são inseridos como texto. As gravações de configuração são aceitas somente de páginas da extensão. Mapeamentos de tempo e recolhimento de grupos também aceitam o contexto principal do Opa! autorizado, verificando ID da extensão, origem e frame.

O mapa de atividade contém ID do atendimento, horário da última mensagem carregada, horário de observação, assinatura curta da indicação de mensagem não lida e estado de atualização. Não copia nomes ou textos das mensagens. As gravações usam a fila serial compartilhada, validam timestamps/IDs e limitam o mapa a 1.000 entradas atualizadas nos últimos 30 dias.

Os cartões originais permanecem nos seus nós nativos. O agrupamento aplica ordem e visibilidade por CSS e acrescenta cabeçalhos; ao sair de Meus atendimentos ou desligar o recurso, restaura os estilos controlados pelo módulo. Mudanças de ordem feitas pelo Opa! são consideradas antes da restauração. A extensão não usa endpoints da API do Opa!, não envia mensagens e não altera a distribuição dos atendimentos.

O mapeamento confere a identificação da lateral e o protocolo carregado e evita usar mensagens antigas durante a troca de atendimento. Horários desconhecidos ou identificados como desatualizados ficam sem alerta de inatividade até o carregamento de uma mensagem mais recente.

A troca entre Meus atendimentos e Meus departamentos restaura os estilos da extensão na fase de captura do clique, antes do filtro nativo. Não impede nem substitui os eventos do Opa!. A abertura explícita dos subgrupos usa uma chave local adicional, sem migração ou remoção de tarefas.

Salvar a organização também cria as tags prontas que faltam para as prioridades configuradas. A operação valida a lista existente, preserva seus IDs, compara nomes sem distinguir maiúsculas/acentos e verifica o limite antes de gravar configurações e tags na mesma chamada storage.local.set. Remover uma prioridade não exclui a tag nem as tarefas existentes. Novas prioridades entram na lista permitida quando o filtro está em Considerar somente.

Os campos Horas e Minutos são convertidos para a duração já utilizada pelo organizador, validando inteiros, minutos de 0 a 59 e o total entre 1 minuto e 7 dias. Os novos padrões são 12 horas, Considerar somente, grupo 3+ pendências e ordenação por inatividade desligada. Um marcador de padrões evita reaplicar a conversão de valores legados às escolhas explícitas salvas nesta versão.

A versão 1.2.3 remove as regras que pintavam o fundo e a faixa lateral dos cartões por inatividade ou horário não mapeado. Os estados e o cálculo do alerta continuam iguais; somente a mensagem recebe estilo próprio. Nenhuma regra de redefinição de fundo/sombra/filtro é aplicada ao cartão, preservando as personalizações de outras extensões.

## Templates

Os templates usam chaves locais por ID e mantêm nome, comando, texto, ativação e revisão. O módulo amplia o alcance dos seus scripts para os sites HTTP/HTTPS, sem ampliar os scripts de atendimentos. Operações de cadastro, edição, exclusão, configurações e importação exigem uma página da própria extensão e passam pela fila serial compartilhada. Um script de conteúdo de outro site continua sem autorização para essas operações de gerenciamento.

As verificações de prefixo são simétricas e consideram também templates desativados. Duas gravações simultâneas não podem criar comandos conflitantes. A revisão esperada impede sobrescrever ou remover um registro alterado em outra janela. Importações validam os dados antes de escrever e preservam os comandos já existentes.

A expansão opera no campo editável visível em que o usuário está digitando. Inclui campos com cursor acessível, frames e componentes com Shadow DOM aberto. Quando o navegador expõe apenas o valor inteiro, a expansão exige que o campo contenha apenas o comando e testa o texto em um elemento separado antes de inserir. O conteúdo é texto literal. Na inserção nativa de quebras de linha, os caracteres HTML são escapados antes de inserir somente texto e BR. Em campos de uma linha, as quebras viram espaços. Não são executados HTML, scripts ou campos dinâmicos do template.

Não há envio de mensagens, cliques no botão Enviar ou consultas à API do Opa!. O módulo confirma os comandos pendentes sem deixar o Enter de confirmação alcançar o manipulador de envio. Composição de teclado, histórico de desfazer e colagens são tratados separadamente. Nenhum texto de atendimento é armazenado pelo expansor; somente os templates cadastrados pelo usuário são persistidos.
