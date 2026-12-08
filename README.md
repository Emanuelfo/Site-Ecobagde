# EcoBadge web

Versão web do EcoBadge: escaneie o código de barras de um produto, veja a nota de sustentabilidade, o impacto ambiental e como descartar a embalagem. Ganhe XP e Ecopontos com scans, quiz e missões, e troque por cupons.

Frontend em **HTML, CSS e JavaScript puro** (sem frameworks). API em **Node.js + Express + PostgreSQL**, na mesma organização do projeto Nexa Quest (cookie HttpOnly com JWT, revogação no banco, CSP, `X-EcoBadge-Request` nas escritas).

## Como rodar

### Só para ver a interface (sem banco)

```bash
node tests/mock-server.js        # http://localhost:3000
```

O servidor simulado implementa o mesmo contrato `/api` com dados em memória (somem ao reiniciar). Os produtos reais (Open Food Facts) não são consultados nele: ele usa 3 produtos de demonstração e 3 respostas de exemplo.
Códigos para testar: `7891910000197`, `7894900011517`, `7891000315507` (demonstração, use o botão "Usar produto de demonstração") e `7896004000014`, `7891000100103`, `7890000000017` (exemplos que passam pelo interpretador real). `1111111` simula a base fora do ar.

### Versão completa (PostgreSQL)

```bash
npm install
cp .env.example .env             # preencha DATABASE_URL e JWT_SECRET
psql "$DATABASE_URL" -f db/schema.sql
npm start                        # http://localhost:3000
```

O Express serve `public/` e a API no mesmo endereço. A câmera exige **HTTPS** (ou `localhost`).

### Banco do EcoBadge no Supabase

O projeto **EcoBadge** está na região **South America (São Paulo)**. O esquema de `db/schema.sql` contém as 11 tabelas da aplicação, incluindo `rate_limit_windows` para limites compartilhados entre instâncias. As tabelas têm RLS habilitado; a API Node usa a conexão privada do servidor.

- Painel: https://supabase.com/dashboard/project/darefqdbrecjiwtotnjd
- A aplicação acessa o PostgreSQL pela API Node existente; não usa Supabase Auth.
- A configuração local está em `.env`, ignorado pelo Git. Não publique nem copie esse arquivo para `public/`.
- Para a Vercel, copie **Connect → Direct → Transaction pooler** (porta **6543**) para `DATABASE_URL`. O Session pooler (5432) também pode ser usado localmente. Use a senha do banco na URL, codificando caracteres especiais quando necessário. As consultas usam parâmetros substituídos pelo Sequelize, sem prepared statements nomeados.
- `DATABASE_SSL_CA` contém o certificado oficial disponível em **Database → Settings → SSL configuration → Download certificate**, com quebras de linha representadas por `\n`. Essa configuração habilita a validação do certificado TLS.
- Ao hospedar a API, configure `DATABASE_URL`, `DATABASE_SSL_CA`, `JWT_SECRET` e `NODE_ENV=production` nas variáveis do servidor. Use o mesmo `JWT_SECRET` entre instâncias da mesma aplicação.

Após trocar a senha do banco, atualize `DATABASE_URL` e reinicie a API. Para iniciar localmente, execute `npm start` e abra http://localhost:3000.

### Deploy na Vercel (site + API)

O `vercel.json` usa o suporte nativo a **Express** com **Fluid compute**, região **gru1 (São Paulo)** e duração máxima de 60 segundos. `src/app.js` exporta a aplicação sem abrir uma porta quando importado. A Vercel publica `public/` pela CDN e atende `/api/*` pela função Express no mesmo domínio. Não é necessário um servidor Render nem uma URL de API no frontend.

1. Importe este repositório na Vercel. Use a raiz do projeto e o preset **Express**. Remova eventuais overrides antigos de Build Command e Output Directory; não configure `public` manualmente como saída de um projeto estático.
2. Em **Settings → Environment Variables**, configure as variáveis abaixo no ambiente **Production**.

   | Variável | Valor |
   | --- | --- |
   | `DATABASE_URL` | URI do Transaction pooler do Supabase, com a senha do banco, porta 6543 |
   | `DATABASE_SSL_CA` | Conteúdo PEM do certificado oficial do banco; aceita quebras de linha ou `\n` |
   | `JWT_SECRET` | Segredo aleatório de pelo menos 32 bytes, estável entre deploys/instâncias |
   | `NODE_ENV` | `production` |

   Mantenha as credenciais como variáveis sensíveis do servidor. Não use prefixos públicos como `NEXT_PUBLIC_`. O arquivo `.env` não é enviado no deploy. A configuração local já possui os valores, mas eles não são copiados automaticamente para o painel da Vercel.

3. Em um banco novo, execute `db/schema.sql` no SQL Editor do Supabase. Em um banco já criado pela versão anterior, execute apenas `db/migrations/001_rate_limit_windows.sql`. **Essa migração já foi aplicada ao projeto EcoBadge desta configuração.** Não execute migrações durante o build ou em cada requisição.
4. Faça o deploy. A Vercel usa Node.js 24 conforme `package.json`.
5. Confira `/`, `/paginas/scanner.html`, `/health` e `/api/quiz`. `/health` verifica que o servidor responde; faça também um cadastro e um quiz para confirmar acesso ao banco. Um cadastro deve manter a sessão ao trocar de página.

Para Preview Deployments, use preferencialmente um projeto Supabase de teste e outro `JWT_SECRET`, configurados no ambiente **Preview**. Evite apontar previews de código não confiável para o banco de produção.

O frontend usa `/api` no mesmo domínio; `CORS_ORIGINS` não é necessário nesse deploy. As sessões usam cookies `HttpOnly`, `SameSite=Lax` e `Secure` em produção. O pool local de cada função tem no máximo duas conexões e mantém o processo ativo brevemente após consultas para liberar conexões ociosas. Não é fechado a cada resposta, pois a Vercel pode processar requisições simultâneas na mesma instância.

Os limites de requisição usam contadores atômicos em `rate_limit_windows` em produção. Dados expirados de limites e revogações de sessão são limpos durante o tráfego usando `waitUntil`, sem depender de um processo permanente ou de Cron. Sem tráfego, os registros expirados continuam no banco até a próxima limpeza, mas não bloqueiam novas janelas nem sessões válidas.

Referências: [Express na Vercel](https://vercel.com/docs/frameworks/backend/express), [conexões PostgreSQL no Supabase](https://supabase.com/docs/guides/database/connecting-to-postgres), [trabalho após a resposta com waitUntil](https://vercel.com/docs/functions/functions-api-reference/vercel-functions-package#waituntil).

### Servidor Node permanente (alternativa)

Em Render ou outro servidor Node, use `npm install` e `npm start`, com as mesmas variáveis do `.env.example`. O Express continua servindo tanto o site quanto a API localmente. No desenvolvimento, os limites ficam em memória; em produção, usam o banco.

## Estrutura

```
public/                 frontend estático
  index.html            Início (página curta de apresentação)
  paginas/              como-funciona, sobre (com Início, as três páginas públicas do menu), scanner, comunidade, jogos, cupons, ranking, pontos-de-coleta, dicas, perfil, login, criar-conta, privacidade
  css/                  fontes, base (tokens e componentes), app (shell), publico, auth e um CSS por grupo de páginas
  js/                   functions.js (objeto EB: API, sessão, DOM, ícones), shell.js (navegação) e um JS por página
  assets/               imagens originais do app, ícones e fontes (Bitter e DM Sans, locais)
src/                    API
  config/ routes/ controllers/ middlewares/ services/ utils/
  services/             regras puras: gamificacao, catalogo (quiz/missões/cupons/conquistas), produtos (Open Food Facts)
db/schema.sql           tabelas do PostgreSQL
tests/                  testes unitários, servidor simulado e teste de navegador
```

## O que veio do app Flutter

| App Flutter | Versão web |
| --- | --- |
| Login, cadastro, "continuar sem cadastro" | `login.html`, `criar-conta.html`; visitante usa scanner, quiz e leitura, sem guardar pontos |
| Scanner com câmera e código manual | `scanner.html` (BarcodeDetector; ZXing como alternativa; lanterna e troca de câmera) |
| Consulta Open Food Facts, nota A–E, impacto, reciclagem, motivos | mesmas regras, no servidor (`src/services/produtos.js`) |
| XP, níveis e títulos (100 + 50 por nível) | `src/services/gamificacao.js`, com testes |
| Quiz de 6 perguntas, +15 XP | `jogos.html`; respostas só no servidor |
| 6 missões | `jogos.html#missoes`, progresso real a partir da atividade |
| Cupons e Ecopontos | `cupons.html` |
| Comunidade (tags, curtir, comentar, publicar) | `comunidade.html`, com banco, exclusão, compartilhar por link |
| Configurações | `perfil.html` (nome, avisos, sair, excluir conta) |

Itens **novos**, pedidos para a web e ausentes no código Flutter: **ranking**, **conquistas (badges)**, **pontos de coleta** (Overpass/Nominatim do OpenStreetMap, no navegador) e **dicas**.

## Decisões que mudam o comportamento do app

- **Pontos sem dados falsos.** O app começava com 320 Ecopontos fixos e missões com progresso inventado; na web tudo começa em 0 e vem da atividade real. Cupons e parceiros continuam ilustrativos (avisado na tela); as validades de 2026 foram renovadas para 2027.
- **XP e Ecopontos sobem juntos** (o app misturava os dois). Resgatar cupom só gasta Ecopontos. O XP do scan usa divisão inteira (`ecoScore ÷ 10`) nos dois.
- **Uma recompensa por produto/pergunta a cada 24 h**, para o ranking não ser inflado por repetição. A leitura é mostrada normalmente e o aviso fica na tela.
- **Origem da pontuação sempre visível**: Eco-Score da Open Food Facts, estimativa via Nutri-Score, pontuação neutra 50 sem dados, ou demonstração. Produtos de demonstração não geram pontos.
- **Login** responde "e-mail ou senha incorretos" (o app dizia qual dos dois errou, o que revela quem tem conta). O usuário de teste `eco@badge.com / 123456` do app **não** foi levado.
- Nomes públicos aparecem abreviados ("Ana C."); e-mail nunca é exibido.
- Fix: `\bpet\b` no lugar de `contains('pet')`, e vidro/papel contam como embalagem reciclável nos motivos.

## Testes

```bash
npm test            # 42 testes: regras, HTTP/TLS e segurança com PostgreSQL local descartável
npm run test:e2e    # navegador (Playwright) contra o servidor simulado, com capturas opcionais
```

## O que não foi verificado

- O backend foi executado contra o PostgreSQL real do Supabase, inclusive com Transaction pooler (6543), `NODE_ENV=production` e `VERCEL=1`. Foram verificados cadastro, login, cookie seguro, persistência de XP/Ecopontos no quiz, bloqueio de recompensa repetida, limite compartilhado sob concorrência e reinício de janela expirada. As contas temporárias foram removidas após a verificação. Scan real e resgate de cupom ainda precisam de validação nesse ambiente antes de publicar.
- A consulta à Open Food Facts e ao Overpass/Nominatim depende de rede e foi testada com respostas simuladas. O fallback ZXing agora é servido localmente em `public/js/vendor/`, sem script externo.
- A leitura real de código de barras pela câmera foi testada só até a abertura da câmera. Teste em um celular.
- A versão anterior foi publicada e validada na Vercel. As alterações da revisão de segurança abaixo ainda são locais e exigem migração/homologação antes de um novo deploy.
- Revise a política de privacidade antes de abrir a usuários reais.

## Revisão de segurança

### Arquitetura e limites de confiança

O navegador chama a API Express no mesmo domínio. A API verifica o JWT no cookie HttpOnly, consulta revogações e carrega o usuário no banco. Ela calcula pontos e permissões; o cliente não fornece saldos confiáveis. O banco é PostgreSQL/Supabase por TLS validado e pool de transações. O frontend não utiliza Supabase Auth, Storage nem chaves administrativas. Open Food Facts recebe o código de barras pelo servidor; Overpass/Nominatim recebem buscas e localização pelo navegador após a ação do visitante. Não há upload, recuperação de senha ou troca de senha neste projeto.

### Achados e correções

| Gravidade | Achado | Correção local |
| --- | --- | --- |
| Média | GET de produto modificava histórico e XP, inclusive por navegação com cookie SameSite=Lax | GET/HEAD apenas consultam; registro exige POST autenticado, JSON e cabeçalho da aplicação. Links compartilhados não pontuam automaticamente. |
| Média | Reenvio de resgate podia descontar pontos outra vez | Identificador UUID por ação e índice único por usuário; repetição devolve o mesmo código sem novo débito. O bloqueio de saldo/transação foi preservado. |
| Média | Falha de banco no auth opcional era tratada como visitante, permitindo falso sucesso no logout | Falha de verificação responde 503; o frontend só sai após confirmação da API. |
| Média | Senhas novas de seis caracteres e limite de login apenas por IP | Novas senhas com mínimo de 8 caracteres, máximo de 72 bytes para bcrypt; limite adicional por conta. Senhas antigas continuam funcionando no login. |
| Média | Tipos JSON inesperados eram convertidos implicitamente; campos extras eram ignorados | Tipos estritos e listas de campos em autenticação, perfil, quiz, comunidade e scanner. Permissões e saldos não são editáveis pelo cliente. |
| Média, risco condicional | Mensagens de erro do driver podiam incluir entradas privadas | Logs preservam evento, código e request ID sem mensagem bruta, SQL, corpo ou credenciais. Não foi identificado vazamento público de dados pelos endpoints revisados. |
| Média, defesa adicional | Cabeçalhos de proxy eram aceitos também em acesso direto local | Proxy confiável apenas na Vercel por padrão; outros hosts precisam configurar `TRUST_PROXY_HOPS` e impedir acesso direto à porta do backend. |
| Baixa, privacidade | Autorização tardia da câmera ou falha no vídeo podia deixar a captura aberta | Cancelamento por geração, encerramento de tracks e testes do fluxo assíncrono. |
| Moderada, dependência | `uuid` transitivo vulnerável segundo GHSA-w5hq-g745-h8pq | Override compatível para uuid 11.1.1 ou superior. Nenhum caminho de exploração pelo site foi demonstrado; as chamadas identificadas no Sequelize usam v1/v4. |

Também foram reforçados HSTS, enquadramento, origem com esquema/host completos e validação Fetch Metadata. A CSP de scripts aceita apenas o próprio site. O ZXing 0.21.3 foi incorporado com licença e SHA-256 `d7cc8f69dd70bdcf3ac00c9ae572bf2acb9f4132ba379c72df842e4db918652d`. Respostas de produtos têm limite de 1 MiB, tempo máximo e redirecionamentos bloqueados; as coordenadas externas são validadas antes do uso. A consulta de produtos utiliza um host fixo e códigos numéricos, sem aceitar URLs arbitrárias.

### Aplicação no Supabase e na Vercel

1. Antes de publicar esta revisão, faça backup protegido e teste restauração em homologação. Backups podem conter dados pessoais e hashes de senha; não os coloque no repositório ou na pasta `public/`. A existência/restauração de backups do painel não foi verificada nesta revisão.
2. Execute `db/migrations/002_security.sql` no SQL Editor. Ela acrescenta a chave de idempotência sem apagar resgates antigos, reafirma RLS e remove privilégios da Data API para `anon` e `authenticated`. Bancos novos usam `db/schema.sql`, mas a migração 002 também deve ser aplicada para os grants e o search_path.
3. Para reduzir privilégios, execute `db/migrations/003_api_role.sql`. Ela cria a role **sem login** `ecobadge_api`, sem bypass de RLS ou privilégios de DDL. Essa role tem apenas os comandos usados pela API; não pode promover `editor` nem alterar hashes de senha por UPDATE.
4. Crie um login privado para o servidor em uma sessão administrativa. Defina uma senha nova e longa fora do código e conceda apenas a role da aplicação. Exemplo, substituindo o marcador antes de executar:

   ```sql
   CREATE ROLE ecobadge_server LOGIN INHERIT PASSWORD '<SENHA_NOVA_DEFINIDA_FORA_DO_REPOSITORIO>';
   GRANT ecobadge_api TO ecobadge_server;
   ```

   Atualize `DATABASE_URL` local e na Vercel para o usuário `ecobadge_server.PROJECT_REF` do pooler, com a senha codificada. Preserve `DATABASE_SSL_CA`. Reinicie/republique e teste cadastro, login, quiz, scan e resgate antes de desativar credenciais antigas. Não desabilite RLS para resolver erros de conexão.
5. A inspeção **somente de metadados** do projeto existente confirmou 11 tabelas com RLS, sem SELECT para `anon`/`authenticated`, e zero buckets no Storage. A conexão atual usa `postgres` com `BYPASSRLS`, um risco de alcance excessivo se a credencial for comprometida; a alteração para o login restrito acima permanece pendente. O isolamento entre usuários acontece na API; as políticas da role do servidor não usam `auth.uid()`, pois a autenticação é própria.
6. A senha de banco anteriormente enviada no chat precisa ser substituída. Nenhum segredo real foi encontrado nos arquivos versionados ou no histórico selecionado de código/configuração. Se `JWT_SECRET` for substituído por suspeita de exposição, todas as sessões antigas precisarão de novo login. Não envie novas senhas por chat.
7. Publique frontend e backend juntos após a migração 002. O scanner passa a usar `POST /api/produtos/:codigo/registrar` com corpo `{}` e os resgates exigem `{ "requisicaoId": "UUID-v4" }`. O backend consulta os dados ambientais novamente e não aceita pontuação do cliente. Atualize clientes antigos que chamem esses endpoints.

Nenhuma das migrações 002/003 foi aplicada ao projeto de produção nesta revisão, e nenhuma alteração desta revisão foi enviada ao GitHub/Vercel.

### Evidências e limites dos testes

Arquivos alterados nesta revisão:

- Backend: `src/app.js`, controllers `authController.js`, `usuarioController.js`, `publicacaoController.js`, `produtoController.js`, `jogoController.js`, `cupomController.js`; middlewares `auth.js`, `rateLimit.js`, `validateJsonBody.js`; rotas `authRoutes.js`, `produtoRoutes.js`, `jogoRoutes.js`, `cupomRoutes.js`; serviços `session.js`, `produtos.js`; utilitários `validacao.js`, `logErro.js` e o novo `jsonLimitado.js`.
- Frontend: `public/js/auth.js`, `functions.js`, `scanner.js`, `cupons.js`, `coleta.js`, `leitor-camera.js`, `public/paginas/criar-conta.html` e novos arquivos em `public/js/vendor/`.
- Banco/configuração: `db/schema.sql`, migrações `002_security.sql` e `003_api_role.sql`, `.env.example`, `.vercelignore`, `vercel.json`, `package.json` e `package-lock.json`.
- Testes: novos `tests/security-integration.test.js` e `tests/security-utils.test.js`; ajustes em `validacao.test.js`, `mock-server.js` e `e2e.js`.

`npm test` passou nos 42 casos, incluindo um PostgreSQL WASM (PGlite) em memória, sockets apenas no loopback e respostas externas simuladas. Os testes exercitam código real de controllers/SQL, isolamento de dados, campos indevidos, papéis públicos, expiração/revogação de tokens, concorrência de scan/quiz/missão/cupom, débito sem saldo negativo, idempotência e indisponibilidade da revogação. Esse banco usa um multiplexador de conexões sobre um backend único; os testes não equivalem a um teste de carga ou de concorrência em múltiplos servidores PostgreSQL reais.

`PLAYWRIGHT_CHANNEL=msedge npm run test:e2e` passou nos fluxos de desktop/celular contra o servidor simulado. No PowerShell, use `$env:PLAYWRIGHT_CHANNEL='msedge'; npm run test:e2e`. Os serviços externos desse teste são simulados. `npm audit` não apontou vulnerabilidades nas versões instaladas após o override; isso não prova ausência de outras falhas.

Não foram executados ataques, testes de carga nem testes de segurança contra contas reais. Recuperação e verificação de e-mail, MFA, bloqueio de senhas comprometidas e um registro persistente de auditoria de autenticação ainda não existem. O fluxo de cadastro com login imediato ainda permite inferir que um e-mail já possui conta; remover essa inferência exige um fluxo de confirmação de e-mail. A precisão das avaliações ambientais é um tema separado desta revisão.

Referências: [CSRF/GET na OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html), [logs seguros na OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html), [roles no Supabase](https://supabase.com/docs/guides/database/postgres/roles), [aviso de segurança do uuid](https://github.com/advisories/GHSA-w5hq-g745-h8pq).


### Fotos de perfil

O perfil permite escolher entre 12 avatares do mascote (6 femininos e 6 masculinos), usar um link HTTPS público ou voltar à inicial. A escolha é salva na conta e aparece no perfil, na navegação, na comunidade e no ranking. Links são carregados pelo navegador, sem encaminhar credenciais; imagens indisponíveis voltam à inicial.

Antes de publicar esta versão, execute `db/migrations/004_profile_avatar.sql` no banco existente, após as migrações anteriores. Ela adiciona `usuarios.avatar_url` e concede atualização dessa coluna à role `ecobadge_api`, quando presente. Para bancos novos, execute também a 004 após criar a role 003. Frontend e backend devem ser publicados juntos. A migração 004 foi aplicada ao banco configurado durante a correção do login: a ausência de `avatar_url` causava erro 500 na autenticação. A consulta do login e a resposta HTTP 401 para credenciais de diagnóstico inválidas foram verificadas após a aplicação. Nenhuma publicação foi executada nessa correção.


### Comunidade: espaços, amizades, grupos e privacidade

A parte social tem quatro espaços, cada um em sua própria página e com a mesma navegação no topo (`social-nav`):

- **Comunidade geral** (`comunidade.html`): publicações abertas a qualquer pessoa, com categorias, curtidas e comentários na própria página (sem diálogos). A aba "De quem eu sigo" filtra pelos autores seguidos.
- **Pessoas e amizades** (`pessoas.html`): abas Descobrir, Amigos, Recebidos, Enviados, Seguindo e Bloqueados. O perfil público fica em `pessoa.html?id=`.
- **Grupos** (`grupos.html`, `grupo-novo.html`, `grupo.html?id=`): "Meus grupos" separado de "Descobrir grupos", filtro por tema, criação em página própria e página do grupo com Publicações, Membros e Sobre.
- **Meu perfil** (`perfil.html`): apresentação, foto, publicações, conexões, grupos, progresso e conta/privacidade. Notificações em `notificacoes.html` (sino na barra superior e no menu lateral).

Regras principais, todas verificadas pela API:

- **Seguir x amizade**: seguir não precisa de aprovação e só alimenta "De quem eu sigo". Amizade exige aceite. Cancelar (quem pediu), recusar (quem recebeu) e desfazer são o mesmo `DELETE /api/pessoas/:id/amizade`, interpretado pelo estado. A recusa é silenciosa e quem pediu só pode tentar de novo depois de 7 dias; há limite de 50 pedidos pendentes.
- **Grupos**: temas fixos (reciclagem, compostagem, hortas, consumo consciente, preservação ambiental e outros), imagem de capa opcional por link HTTPS. Papéis: criação (tudo, incluindo transferir ou excluir o grupo e nomear administradores), administração (edita informações, remove publicações, comentários e membros comuns) e membro (publica, comenta, sai). A criação não sai do grupo sem antes transferi-la. Cada pessoa pode criar até 10 grupos.
- **Destino da publicação**: o compositor sempre mostra "Publicando em Comunidade geral" ou "Grupo X" e quem poderá ler. Publicações de grupo não aparecem na comunidade geral.
- **Privacidade**: nunca saem pela API e-mail, hash, localização, lista de amigos nem pedidos de outras pessoas. A busca só considera o primeiro nome. Apresentação (até 160 caracteres), foto, nível, grupos e publicações são visíveis a quem tem conta; publicações de comunidade e grupos também a visitantes.
- **Bloqueio**: desfaz amizade e seguir, apaga avisos entre as duas pessoas, esconde posts e comentários nos dois sentidos e impede pedidos e comentários (a resposta é "não encontrada").
- **Denúncia**: publicação, comentário, pessoa ou grupo, com motivo; é confidencial, idempotente e o conteúdo some para quem denunciou. Para consultar as denúncias abertas, use o SQL Editor do Supabase (`select * from denuncias where status = 'aberta' order by id desc`). Não há painel de moderação nesta etapa.
- **Notificações internas**: pedido de amizade, pedido aceito, comentário em publicação sua, entrada em grupo seu, mudança de papel, remoção do grupo e conteúdo removido por moderação. Ficam só no site (as últimas 200 por pessoa).

A migração `db/migrations/006_social_v2.sql` é reaplicável e também foi anexada ao `db/schema.sql`. Ela **ainda não foi aplicada a nenhum banco real**: execute-a (depois da 005) antes de publicar backend e frontend juntos, pois a API passa a ler `usuarios.bio`. Ela adiciona colunas (`bio`, `tema`, `imagem_url`, `papel`, `recusada_em`...) e as tabelas `bloqueios`, `denuncias` e `notificacoes`, com RLS e privilégios mínimos para a role `ecobadge_api`. Não houve publicação nesta alteração.

Validação: `npm test` inclui `tests/social-v2.test.js` (amizades, bloqueios, denúncias, grupos e papéis, notificações e privilégios da role restrita). `npm run test:e2e:social` usa PostgreSQL descartável em memória e duas contas no navegador (desktop e celular), sem dados de produção. No Windows usa Edge por padrão; `PLAYWRIGHT_CHANNEL` escolhe outro navegador e `CHROME_PATH` aponta um executável. `E2E_SCREENSHOTS=pasta` salva capturas de tela. O `dev:mock` ainda não cobre as rotas sociais novas.