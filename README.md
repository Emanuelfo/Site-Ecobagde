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

O projeto **EcoBadge** está na região **South America (São Paulo)**. O esquema de `db/schema.sql` foi aplicado às 10 tabelas da aplicação, todas com RLS habilitado e sem permissão de leitura para a role pública `anon`.

- Painel: https://supabase.com/dashboard/project/darefqdbrecjiwtotnjd
- A aplicação acessa o PostgreSQL pela API Node existente; não usa Supabase Auth.
- A configuração local está em `.env`, ignorado pelo Git. Não publique nem copie esse arquivo para `public/`.
- `DATABASE_URL` usa a conexão **Session pooler**, disponível em **Connect → Direct → Session pooler**. Use a senha do banco na URL, codificando caracteres especiais quando necessário.
- `DATABASE_SSL_CA` contém o certificado oficial disponível em **Database → Settings → SSL configuration → Download certificate**, com quebras de linha representadas por `\n`. Essa configuração habilita a validação do certificado TLS.
- Ao hospedar a API, configure `DATABASE_URL`, `DATABASE_SSL_CA`, `JWT_SECRET` e `NODE_ENV=production` nas variáveis do servidor. Use o mesmo `JWT_SECRET` entre instâncias da mesma aplicação.

Após trocar a senha do banco, atualize `DATABASE_URL` e reinicie a API. Para iniciar localmente, execute `npm start` e abra http://localhost:3000.

### Hospedagem

- **Render** (API + site): comando de build `npm install`, de start `npm start`, variáveis do `.env.example`.
- **Vercel** (só frontend): edite o destino do rewrite em `vercel.json` para a URL da API. Como o `/api` passa pelo mesmo domínio, o cookie de sessão funciona sem CORS.

## Estrutura

```
public/                 frontend estático
  index.html            página inicial
  paginas/              scanner, comunidade, jogos, cupons, ranking, pontos-de-coleta, dicas, perfil, login, criar-conta, privacidade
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
npm test            # 20 testes unitários (nível, XP, parser, reciclagem, validação)
npm run test:e2e    # navegador (Playwright) contra o servidor simulado, com capturas opcionais
```

## O que não foi verificado

- O backend foi executado contra o PostgreSQL real do Supabase. Foram verificados cadastro, login, sessão, hash da senha, persistência de XP/Ecopontos no quiz e bloqueio de recompensa repetida. A conta temporária foi removida após a verificação. Scan real e resgate de cupom ainda precisam de validação nesse ambiente antes de publicar.
- A consulta à Open Food Facts, o ZXing (carregado do jsDelivr quando o navegador não tem `BarcodeDetector`) e o Overpass/Nominatim dependem de rede e foram testados apenas com respostas simuladas.
- A leitura real de código de barras pela câmera foi testada só até a abertura da câmera. Teste em um celular.
- Rate limit é em memória (uma instância). Com várias instâncias, mova para o banco.
- Revise a política de privacidade antes de abrir a usuários reais.
