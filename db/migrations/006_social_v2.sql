-- Reorganização social: apresentação do perfil, papéis e temas de grupos, bloqueios,
-- denúncias e notificações internas. Reaplicável. Execute ANTES de publicar o backend
-- e o frontend desta versão (que devem ser publicados juntos), depois das migrações 001 a 005.
BEGIN;

-- Perfil: apresentação curta e pública (não é obrigatória).
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS bio varchar(160) NOT NULL DEFAULT '';

-- Amizades: data do pedido e recusa silenciosa (a pessoa que pediu não é avisada da recusa;
-- novos pedidos ficam bloqueados por um período para evitar insistência).
ALTER TABLE amizades ADD COLUMN IF NOT EXISTS criado_em timestamptz NOT NULL DEFAULT now();
ALTER TABLE amizades ADD COLUMN IF NOT EXISTS recusada_em timestamptz;

-- Grupos: tema, imagem opcional (link HTTPS) e papéis de quem participa.
ALTER TABLE grupos ADD COLUMN IF NOT EXISTS tema varchar(24) NOT NULL DEFAULT 'outros';
ALTER TABLE grupos ADD COLUMN IF NOT EXISTS imagem_url varchar(2048);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'grupos_tema_ck') THEN
    ALTER TABLE grupos ADD CONSTRAINT grupos_tema_ck CHECK (tema IN
      ('reciclagem', 'compostagem', 'hortas', 'consumo-consciente', 'preservacao', 'outros'));
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS grupos_tema_idx ON grupos (tema, id DESC);

ALTER TABLE grupo_membros ADD COLUMN IF NOT EXISTS papel varchar(10) NOT NULL DEFAULT 'membro';
ALTER TABLE grupo_membros ADD COLUMN IF NOT EXISTS entrou_em timestamptz NOT NULL DEFAULT now();
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'grupo_membros_papel_ck') THEN
    ALTER TABLE grupo_membros ADD CONSTRAINT grupo_membros_papel_ck CHECK (papel IN ('criador', 'admin', 'membro'));
  END IF;
END $$;
UPDATE grupo_membros m SET papel = 'criador'
  FROM grupos g WHERE g.id = m.grupo_id AND g.criador_id = m.usuario_id AND m.papel <> 'criador';

-- Bloqueios: quem bloqueia deixa de ver e de ser visto pela outra pessoa.
CREATE TABLE IF NOT EXISTS bloqueios (
  usuario_id   bigint      NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  bloqueado_id bigint      NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  criado_em    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (usuario_id, bloqueado_id), CHECK (usuario_id <> bloqueado_id)
);
CREATE INDEX IF NOT EXISTS bloqueios_destino_idx ON bloqueios (bloqueado_id);

-- Denúncias: o alvo é polimórfico, por isso não há chave estrangeira em alvo_id.
CREATE TABLE IF NOT EXISTS denuncias (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  denunciante_id bigint      NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  tipo          varchar(12)  NOT NULL CHECK (tipo IN ('publicacao', 'comentario', 'pessoa', 'grupo')),
  alvo_id       bigint       NOT NULL,
  motivo        varchar(20)  NOT NULL CHECK (motivo IN ('spam', 'assedio', 'odio', 'falso', 'improprio', 'outro')),
  detalhes      varchar(300) NOT NULL DEFAULT '',
  status        varchar(10)  NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta', 'analisada')),
  criado_em     timestamptz  NOT NULL DEFAULT now(),
  UNIQUE (denunciante_id, tipo, alvo_id)
);
CREATE INDEX IF NOT EXISTS denuncias_alvo_idx ON denuncias (tipo, alvo_id);
CREATE INDEX IF NOT EXISTS denuncias_status_idx ON denuncias (status, id DESC);

-- Notificações internas (dentro do site, sem e-mail).
CREATE TABLE IF NOT EXISTS notificacoes (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  usuario_id    bigint      NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  ator_id       bigint      REFERENCES usuarios(id) ON DELETE CASCADE,
  tipo          varchar(20) NOT NULL CHECK (tipo IN ('amizade_pedido', 'amizade_aceita', 'comentario',
                  'grupo_entrada', 'grupo_papel', 'grupo_removido', 'conteudo_removido')),
  grupo_id      bigint      REFERENCES grupos(id) ON DELETE CASCADE,
  publicacao_id bigint      REFERENCES publicacoes(id) ON DELETE CASCADE,
  detalhe       varchar(40) NOT NULL DEFAULT '',
  lida_em       timestamptz,
  criado_em     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notificacoes_usuario_idx ON notificacoes (usuario_id, id DESC);
CREATE INDEX IF NOT EXISTS notificacoes_nao_lidas_idx ON notificacoes (usuario_id) WHERE lida_em IS NULL;

-- RLS sem acesso para anon/authenticated; a API usa a role restrita.
DO $$ DECLARE tabela text; papel text; BEGIN
  FOREACH tabela IN ARRAY ARRAY['bloqueios', 'denuncias', 'notificacoes'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tabela);
    FOREACH papel IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = papel) THEN
        EXECUTE format('REVOKE ALL ON public.%I FROM %I', tabela, papel);
      END IF;
    END LOOP;
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ecobadge_api') THEN
    GRANT UPDATE (bio) ON public.usuarios TO ecobadge_api;
    GRANT DELETE ON public.comentarios TO ecobadge_api;
    GRANT SELECT, INSERT, DELETE ON public.bloqueios TO ecobadge_api;
    GRANT SELECT, INSERT ON public.denuncias TO ecobadge_api;
    GRANT SELECT, INSERT, DELETE ON public.notificacoes TO ecobadge_api;
    GRANT UPDATE (lida_em) ON public.notificacoes TO ecobadge_api;
    GRANT USAGE ON SEQUENCE public.denuncias_id_seq, public.notificacoes_id_seq TO ecobadge_api;
    FOREACH tabela IN ARRAY ARRAY['bloqueios', 'denuncias', 'notificacoes'] LOOP
      EXECUTE format('DROP POLICY IF EXISTS ecobadge_servidor ON public.%I', tabela);
      EXECUTE format('CREATE POLICY ecobadge_servidor ON public.%I TO ecobadge_api USING (true) WITH CHECK (true)', tabela);
    END LOOP;
  END IF;
END $$;
COMMIT;
