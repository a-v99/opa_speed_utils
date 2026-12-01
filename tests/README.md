# Testes

`npm test` executa a suíte Node.js com jsdom e simulações das APIs do Chrome.

A suíte cobre os catálogos e controles de vídeos, atualização das pastas públicas com respostas locais, edição de títulos e mensagens, permissões, concorrência de gravações, checklist por atendimento, troca e reciclagem de cartões, duas abas abertas, tags prontas, ativação independente e o menu unificado.

`organization.cjs` acrescenta agrupamento por quantidade e itens, etiquetas em Sem pendências, prioridades e filtros independentes, ordenação, grupos recolhidos e mensagens não lidas, conclusão de tarefa em duas abas, mapeamento de tempo, mensagens antigas durante troca de atendimento, cartões reciclados, troca de lista, restauração dos estilos, detecção de conflito com OpaAlert, interfaces de opções/menu e ausência de ciclos de observadores. Inclui os padrões de 12 horas, migração dos valores padrão anteriores, conversão/validação dos campos Horas e Minutos, criação conjunta de prioridades e tags prontas, concorrência e limites sem gravação parcial. As mensagens do serviço são testadas com remetentes válidos e inválidos.

O contexto de scripts do jsdom é compartilhado para reproduzir as declarações globais entre os arquivos carregados pelo navegador. As páginas de teste encerram observadores e assinaturas ao fechar.

As respostas de pastas públicas em fixtures/drive são dados de teste; a suíte não acessa atendimentos reais.

A revisão 1.1.1 inclui casos para tarefas pontuais soltas, tags prontas personalizadas, remoção de Outros/grupos vazios, subgrupos recolhidos por padrão e persistência de abertura, filtragem nativa antes da seleção de departamento e mudanças de seleção via ARIA.

`templates.cjs` cobre validação, mais de 20 registros, bloqueio simétrico de prefixos, importação/backup, concorrência, falhas de armazenamento, inserção no rascunho, marcação literal, preservação de texto/linhas, confirmação sem envio, seleção/IME, campos excluídos, editores substituídos e editor/menu de templates. O alcance geral inclui sites HTTP/HTTPS, campos editáveis como texto, busca, URL, telefone, e-mail, senha e números compatíveis, textarea, contenteditable herdado, áreas protegidas, componentes com Shadow DOM aberto e alterações entre abas de domínios diferentes. O serviço completo também é testado com gravações simultâneas de template, favorito de vídeo e checklist.
