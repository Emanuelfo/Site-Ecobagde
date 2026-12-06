-- EcoBadge web: esquema PostgreSQL.
-- Execute uma vez no banco (psql, Supabase SQL Editor ou equivalente).
-- Os comandos usam IF NOT EXISTS e podem ser reaplicados sem perda de dados.
-- A aplicação não chama sequelize.sync(): a estrutura vem deste arquivo.

BEGIN;

CREATE OR REPLACE FUNCTION set_atualizado_em() RETURNS trigger AS $$
BEGIN
  NEW.atualizado_em = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Identidade, pontuação e nível ------------------------------------------
-- O nível não é gravado: é calculado a partir do XP (src/services/gamificacao.js).
CREATE TABLE IF NOT EXISTS usuarios (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nome          varchar(80)  NOT NULL,
  email         varchar(254) NOT NULL,
  senha_hash    varchar(100) NOT NULL,
  xp            integer      NOT NULL DEFAULT 0 CHECK (xp >= 0),
  ecopontos     integer      NOT NULL DEFAULT 0 CHECK (ecopontos >= 0),
  notificacoes  boolean      NOT NULL DEFAULT true,
  editor        boolean      NOT NULL DEFAULT false,
  avatar_url    varchar(2048),
  criado_em     timestamptz  NOT NULL DEFAULT now(),
  atualizado_em timestamptz  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS usuarios_email_uq ON usuarios (lower(email));
CREATE INDEX IF NOT EXISTS usuarios_xp_idx ON usuarios (xp DESC, id ASC);
DROP TRIGGER IF EXISTS usuarios_atualizado_em ON usuarios;
CREATE TRIGGER usuarios_atualizado_em BEFORE UPDATE ON usuarios
  FOR EACH ROW EXECUTE FUNCTION set_atualizado_em();

-- Leituras do scanner ------------------------------------------------------
-- pontuou = true quando a leitura gerou XP (uma recompensa por produto a cada 24 h).
CREATE TABLE IF NOT EXISTS leituras (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  usuario_id    bigint       NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  codigo        varchar(20)  NOT NULL,
  nome_produto  varchar(200) NOT NULL,
  marca         varchar(120) NOT NULL DEFAULT '',
  eco_score     smallint     NOT NULL CHECK (eco_score BETWEEN 0 AND 100),
  origem_score  varchar(20)  NOT NULL CHECK (origem_score IN ('ecoscore', 'nutriscore', 'sem-dados')),
  xp_ganho      integer      NOT NULL DEFAULT 0,
  pontuou       boolean      NOT NULL DEFAULT false,
  criado_em     timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS leituras_usuario_idx ON leituras (usuario_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS leituras_codigo_idx ON leituras (usuario_id, codigo, criado_em DESC);

-- Quiz ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS quiz_respostas (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  usuario_id  bigint      NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  pergunta_id smallint    NOT NULL,
  correta     boolean     NOT NULL,
  pontuou     boolean     NOT NULL DEFAULT false,
  criado_em   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS quiz_respostas_usuario_idx ON quiz_respostas (usuario_id, pergunta_id, criado_em DESC);

-- Missões, cupons e conquistas ------------------------------------------------
CREATE TABLE IF NOT EXISTS missoes_resgatadas (
  usuario_id   bigint      NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  missao_id    varchar(40) NOT NULL,
  resgatado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (usuario_id, missao_id)
);

CREATE TABLE IF NOT EXISTS cupons_resgatados (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  usuario_id  bigint      NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  cupom_id    varchar(40) NOT NULL,
  custo       integer     NOT NULL CHECK (custo > 0),
  codigo      varchar(24) NOT NULL,
  requisicao_id uuid,
  criado_em   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cupons_resgatados_usuario_idx ON cupons_resgatados (usuario_id, criado_em DESC);
CREATE UNIQUE INDEX IF NOT EXISTS cupons_resgatados_requisicao_uq ON cupons_resgatados (usuario_id, requisicao_id);

CREATE TABLE IF NOT EXISTS usuario_conquistas (
  usuario_id    bigint      NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  conquista_id  varchar(40) NOT NULL,
  desbloqueada_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (usuario_id, conquista_id)
);

-- Comunidade -----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS publicacoes (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  usuario_id  bigint       NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  tag         varchar(20)  NOT NULL CHECK (tag IN ('Dica', 'Novidade', 'Curiosidade', 'Ação', 'Experiência')),
  corpo       varchar(280) NOT NULL CHECK (length(btrim(corpo)) > 0),
  criado_em   timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS publicacoes_tag_idx ON publicacoes (tag, id DESC);

CREATE TABLE IF NOT EXISTS curtidas (
  publicacao_id bigint      NOT NULL REFERENCES publicacoes(id) ON DELETE CASCADE,
  usuario_id    bigint      NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  criado_em     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (publicacao_id, usuario_id)
);

CREATE TABLE IF NOT EXISTS comentarios (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  publicacao_id bigint       NOT NULL REFERENCES publicacoes(id) ON DELETE CASCADE,
  usuario_id    bigint       NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  corpo         varchar(280) NOT NULL CHECK (length(btrim(corpo)) > 0),
  criado_em     timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS comentarios_publicacao_idx ON comentarios (publicacao_id, id);

-- Infraestrutura de sessão ---------------------------------------------------
CREATE TABLE IF NOT EXISTS jwt_revocations (
  token_hash char(64)    PRIMARY KEY,
  expira_em  timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS jwt_revocations_expira_idx ON jwt_revocations (expira_em);

-- Limites compartilhados entre as funções da Vercel; IPs não são armazenados.
CREATE TABLE IF NOT EXISTS rate_limit_windows (
  chave       char(64) PRIMARY KEY,
  contagem    integer NOT NULL DEFAULT 1 CHECK (contagem > 0),
  reinicia_em timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS rate_limit_windows_expira_idx ON rate_limit_windows (reinicia_em);

-- RLS habilitado sem políticas: o acesso acontece apenas pela API, que usa a role do servidor.
ALTER TABLE usuarios           ENABLE ROW LEVEL SECURITY;
ALTER TABLE leituras           ENABLE ROW LEVEL SECURITY;
ALTER TABLE quiz_respostas     ENABLE ROW LEVEL SECURITY;
ALTER TABLE missoes_resgatadas ENABLE ROW LEVEL SECURITY;
ALTER TABLE cupons_resgatados  ENABLE ROW LEVEL SECURITY;
ALTER TABLE usuario_conquistas ENABLE ROW LEVEL SECURITY;
ALTER TABLE publicacoes        ENABLE ROW LEVEL SECURITY;
ALTER TABLE curtidas           ENABLE ROW LEVEL SECURITY;
ALTER TABLE comentarios        ENABLE ROW LEVEL SECURITY;
ALTER TABLE jwt_revocations    ENABLE ROW LEVEL SECURITY;
ALTER TABLE rate_limit_windows ENABLE ROW LEVEL SECURITY;

COMMIT;

-- Relações sociais e grupos públicos. Aplicar antes de publicar o backend.
BEGIN;
CREATE TABLE IF NOT EXISTS seguidores (
  usuario_id bigint NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  seguido_id bigint NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  PRIMARY KEY (usuario_id, seguido_id), CHECK (usuario_id <> seguido_id)
);
CREATE INDEX IF NOT EXISTS seguidores_destino_idx ON seguidores (seguido_id);
CREATE TABLE IF NOT EXISTS amizades (
  menor_id bigint NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  maior_id bigint NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  solicitante_id bigint NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  aceita boolean NOT NULL DEFAULT false,
  PRIMARY KEY (menor_id, maior_id), CHECK (menor_id < maior_id),
  CHECK (solicitante_id IN (menor_id, maior_id))
);
CREATE INDEX IF NOT EXISTS amizades_maior_idx ON amizades (maior_id);
CREATE TABLE IF NOT EXISTS grupos (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  criador_id bigint NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  nome varchar(80) NOT NULL CHECK (length(nome) BETWEEN 3 AND 80),
  descricao varchar(500) NOT NULL DEFAULT '',
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS grupo_membros (
  grupo_id bigint NOT NULL REFERENCES grupos(id) ON DELETE CASCADE,
  usuario_id bigint NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  PRIMARY KEY (grupo_id, usuario_id)
);
CREATE INDEX IF NOT EXISTS grupo_membros_usuario_idx ON grupo_membros (usuario_id);
ALTER TABLE publicacoes ADD COLUMN IF NOT EXISTS grupo_id bigint REFERENCES grupos(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS publicacoes_grupo_idx ON publicacoes (grupo_id, id DESC);
DO $$ DECLARE tabela text; papel text; BEGIN
  FOREACH tabela IN ARRAY ARRAY['seguidores','amizades','grupos','grupo_membros'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tabela);
    FOREACH papel IN ARRAY ARRAY['anon','authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = papel) THEN
        EXECUTE format('REVOKE ALL ON public.%I FROM %I', tabela, papel);
      END IF;
    END LOOP;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ecobadge_api') THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO ecobadge_api', tabela);
      EXECUTE format('DROP POLICY IF EXISTS ecobadge_servidor ON public.%I', tabela);
      EXECUTE format('CREATE POLICY ecobadge_servidor ON public.%I TO ecobadge_api USING (true) WITH CHECK (true)', tabela);
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ecobadge_api') THEN
    GRANT USAGE ON SEQUENCE grupos_id_seq TO ecobadge_api;
  END IF;
END $$;
COMMIT;
