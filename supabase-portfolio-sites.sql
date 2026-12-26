-- Portfólio: sites feitos pela VisualDesign (subdomínios e domínios), geridos no painel.
-- Correr uma vez no Supabase (SQL Editor). Só o servidor (chave de serviço) lê e escreve; o público vê só os visíveis, pela API.

CREATE TABLE IF NOT EXISTS portfolio_sites (
  dominio text PRIMARY KEY,
  nome text NOT NULL,
  categoria text NOT NULL DEFAULT '',
  descricao text NOT NULL DEFAULT '',
  url text NOT NULL DEFAULT '',
  mostrar boolean NOT NULL DEFAULT true,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE portfolio_sites ENABLE ROW LEVEL SECURITY;

INSERT INTO portfolio_sites (dominio, nome, url) VALUES
  ('ammoplay.visualdesignmoz.com', 'Ammoplay', 'https://ammoplay.visualdesignmoz.com'),
  ('esj.visualdesignmoz.com', 'ESJ', 'https://esj.visualdesignmoz.com'),
  ('gabinfo.visualdesignmoz.com', 'Gabinfo', 'https://gabinfo.visualdesignmoz.com'),
  ('revistaterra.visualdesignmoz.com', 'Revista Terra', 'https://revistaterra.visualdesignmoz.com')
ON CONFLICT (dominio) DO NOTHING;
