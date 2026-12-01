# Templates de mensagem

## Cadastrar

1. Abra as opções da extensão e selecione Mensagens.
2. Clique em Novo template.
3. Preencha Nome, Comando e Texto que será inserido.
4. Clique em Salvar template.

Exemplo de comando: `/solicitarxml`. O texto pode conter várias linhas e linhas em branco. Selecionar uma linha da lista exibe o nome, o comando e a mensagem completa no editor. A busca encontra nome, comando e texto.

## Usar no navegador

Por padrão, digitar o comando completo em um campo de texto ou editor compatível de qualquer site HTTP/HTTPS expande o texto. Os mesmos cadastros funcionam no Opa!, em formulários e em outros editores de mensagens. O comando deve começar o texto ou vir depois de um espaço, quebra de linha ou abertura de parênteses/colchetes. Ele não é expandido dentro de URLs ou de outra palavra.

Em Quando expandir, escolha confirmação por Espaço ou Tab se preferir. Um Enter com comando ainda pendente confirma a expansão sem enviar a mensagem ou o formulário; depois de expandido, o envio segue a ação normal do site.

As quebras de linha em caixas multilinha e o texto antes/depois do cursor são preservados. Nos campos de uma linha, as quebras viram espaços para evitar juntar palavras. Não há campos dinâmicos ou execução de marcação: tudo é texto literal.

São compatíveis campos editáveis, como textarea, caixas de texto, busca, URL, telefone, e-mail, senha e editores contenteditable. A extensão também atende campos inseridos dinamicamente, frames de sites e componentes com Shadow DOM aberto. Em campos cujo cursor não está disponível, como e-mail, digite o atalho sozinho. O navegador precisa aceitar o valor inserido.

A barra de endereços e páginas internas/protegidas pelo Chrome não permitem esse tipo de expansão. Editores que desenham o texto em canvas ou têm seu próprio modelo de edição podem exigir integração específica. Não é uma garantia de compatibilidade com todos os sites.

Ao atualizar, permita o acesso aos sites se o Chrome solicitar e recarregue as páginas abertas. Você não precisa recadastrar os templates. Apenas o módulo de mensagens é carregado nos demais sites; as ferramentas do Opa! continuam restritas ao portal de atendimento.

## Regra dos comandos

Comandos não podem ser iguais ou ser prefixos entre si, inclusive quando desativados. Se já existe `/nf`, não se pode criar `/nfcom`, `/nfe` ou `/nf_extra`. Se já existe `/nfcom`, também não se pode criar `/nf`. A regra vale no cadastro, na edição, na importação e em duas gravações simultâneas.

Comandos são normalizados para minúsculas e aceitam letras, números, hífen e sublinhado após a barra, até 64 caracteres. O nome aceita 120 caracteres e cada mensagem aceita até 100.000 caracteres. Não existe limite de 20 templates; aplica-se o armazenamento local disponível no navegador.

## Gerenciar e compartilhar

- Duplicar copia o texto para um novo rascunho e exige escolher outro comando independente.
- Excluir pede confirmação antes de remover o template.
- Desativar um comando mantém o cadastro e reserva seu nome. A ativação global dos atalhos também pode ser desligada separadamente.
- Recarregar salvo descarta a edição local daquele template e carrega a revisão persistida.
- Os rascunhos são preservados ao selecionar outro template ou trocar de seção enquanto a página estiver aberta. Salve antes de fechar ou recarregar a página.
- Se o mesmo template for alterado em outra janela, o editor preserva o rascunho e informa o conflito, impedindo sobrescrita silenciosa.
- Exportar baixa um backup JSON com os templates salvos. Importar aceita esse formato e ignora comandos iguais ou em conflito, sem sobrescrever os existentes.
- A aba Mensagens no menu da extensão oferece consulta, prévia e Copiar texto.

Os dados são pessoais a este perfil do Chrome. A extensão não busca automaticamente templates de outros serviços. Se mantiver outro expansor instalado, evite deixar o mesmo comando ativo nos dois.
