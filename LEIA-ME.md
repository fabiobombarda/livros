# Livros — Improbabilis Labs — by Fabio Bombarda

Plataforma de escrita de livros a várias mãos, instalada na sua VPS da Hostinger.
Endereços: **https://livros.improbabilis.com.br** (plataforma) e **https://improbabilis.com.br** (página do laboratório).

---

## 1. DNS no registro.br (5 minutos)

No painel do registro.br → domínio **improbabilis.com.br** → **Editar zona**. Acrescente (troque `IP_DA_VPS` pelo IP que aparece no painel da Hostinger):

| Tipo | Nome | Valor |
|---|---|---|
| A | (vazio / @) | IP_DA_VPS |
| A | www | IP_DA_VPS |
| A | livros | IP_DA_VPS |

**Não mexa** nos registros que já existem:
- `vinoaracatuba` (CNAME para a Vercel): o site de reservas continua igual.
- Os registros **TXT/MX** do Resend (SPF/DKIM): são eles que fazem os e-mails das reservas chegarem.

Se já existir um registro A ou CNAME na raiz (@) apontando para outro lugar (página de estacionamento do registro.br, por exemplo), substitua-o pelo IP da VPS.
A propagação costuma levar de alguns minutos a algumas horas.

## 2. Instalar na VPS (10 minutos)

1. Envie o arquivo `livros-improbabilis.zip` para a VPS. Pode ser pelo terminal do navegador da Hostinger (botão "Terminal" do painel) ou com `scp`:
   ```
   scp livros-improbabilis.zip root@IP_DA_VPS:/root/
   ```
2. No terminal da VPS:
   ```
   cd /root && apt-get install -y unzip && unzip livros-improbabilis.zip -d livros-pacote
   cd livros-pacote && bash deploy/instalar.sh
   ```
3. O script instala o Docker (se faltar), confere se as portas 80 e 443 estão livres, pede um e-mail para o certificado HTTPS e sobe tudo.
   A primeira inicialização instala as dependências e compila a interface, o que leva de 2 a 4 minutos. Para acompanhar: `docker logs -f livros`.

**Se o script avisar que as portas 80/443 estão ocupadas:** algum serviço da VPS (às vezes o próprio template do Hermes) já usa essas portas. Não force. Me chame com a mensagem que apareceu e eu integro ao proxy que já existe.

Onde fica cada coisa na VPS:
- `/opt/livros/app`: o código, com histórico de versões (git).
- `/opt/livros/data`: banco de dados, imagens, backups e registros técnicos.

## 3. Primeiro acesso

1. Abra https://livros.improbabilis.com.br e crie a **conta do administrador** (a sua). Essa tela só aparece uma vez.
2. **Importar o manual:** Biblioteca → *Importar livro do Word* → escolha o .docx. A plataforma separa seções e capítulos e transforma a faixa "UTI-POP-001" e a linha "Versão · Elaboração · Autores" em dados de cada capítulo.
3. **Convidar autores:** *Pessoas e acessos* → *Novo participante* (a senha é gerada e os dados de acesso ficam copiados para você enviar). Depois escolha, livro a livro:
   - Não participa
   - Só visualiza
   - Edita capítulos escolhidos (marque os capítulos)
   - Edita o livro todo
4. **Prévia e PDF:** no livro, clique em *Ver o livro*. Ajuste formato, fonte, cabeçalho, rodapé e dados dos capítulos, depois use *Imprimir / salvar PDF* ou *Baixar Word*. Só você (organizador) e administradores veem esses botões.
   - O livro inteiro do manual tem cerca de 1.600 páginas no formato 16×23 e leva uns 3 minutos para paginar. Para conferir um trecho, escolha uma seção.
5. **Índice remissivo:** menu lateral → *Índice remissivo* → *Importar termos de um capítulo* (escolha "Índice remissivo — 350 termos"). As páginas são recalculadas a cada prévia.

## 4. Acesso do Claude (conectores)

1. *Pessoas e acessos* → aba **Acesso do Claude** → *Criar o participante "Claude (IA)"*.
2. Escolha em quais livros ele lê ou edita, como faria com qualquer autor.
3. Gere as chaves:
   - **Livros**: endereço `https://livros.improbabilis.com.br/mcp`. Serve para ler, revisar, editar, deixar notas, montar o índice e alterar dados de capítulos.
   - **Manutenção**: endereço `https://livros.improbabilis.com.br/mcp-admin`. Serve para diagnosticar erros, corrigir o código, testar, publicar, desfazer e fazer ou restaurar backups.
4. No Claude: **Configurações → Conectores → Adicionar conector personalizado**. Cole o endereço e, em *Cabeçalhos da requisição*, adicione `Authorization` com o valor `Bearer lvr_…` mostrado na plataforma. A chave aparece uma única vez.
5. Para cortar o acesso a qualquer momento: aba **Acesso do Claude** → *Revogar*.

Tudo o que o Claude altera vira versão no histórico e aparece no registro com a marca "✦ conector" ou "✦ manutenção".

## 5. Backups

- **Automático:** todo dia às 03:30, em `/opt/livros/data/backups`. São guardados os últimos 14 dias.
- **Antes de restaurar ou atualizar:** o sistema faz um backup do estado atual.
- **Recomendado: cópia fora da VPS.** Se a VPS tiver um problema sério, os backups locais vão junto. Duas opções:
  - Ativar os backups automáticos da Hostinger no painel da VPS.
  - Copiar a pasta de backups para o Google Drive com `rclone`. Me peça e eu configuro.

## 6. Atualizações

- **Pelo Claude (conector de manutenção):** o Claude corrige, roda os testes, publica e, se precisar, volta para a versão anterior. Sempre com a sua aprovação na conversa.
- **Por pacote:** `bash /opt/livros/app/deploy/atualizar.sh /root/livros-nova.zip`.

## 7. Comandos úteis na VPS

```
docker logs -f livros                       # registro do servidor
docker restart livros                       # reiniciar
cd /opt/livros/app && git log --oneline     # histórico de publicações
ls /opt/livros/data/backups                 # backups
```

## Detalhes técnicos

- Node.js 22 + SQLite (embutido) + React/TipTap (editor) + Paged.js (paginação), em Docker. Caddy serve o HTTPS.
- Senhas guardadas com scrypt. Sessões em cookie httpOnly. As permissões são checadas no servidor, em cada operação.
- O HTML dos capítulos é limpo no servidor, para que ninguém consiga injetar scripts.
- Testes automáticos: `npm test` (também rodam antes de cada publicação feita pelo Claude).
