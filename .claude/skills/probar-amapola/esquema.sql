-- Copia de la estructura de la base de Amapola en Supabase (leída el 25/12/2026). El repo no tiene migraciones:
-- si se cambia una tabla en producción, cambiarla también acá.
create table products (id text primary key, name text not null, category text not null, price integer not null check (price >= 0),
  colors text[] not null default '{}', sizes text[] not null default '{}', size_guides text[] not null default '{}', composition text,
  fiber text not null default 'Algodón', short_desc text not null default '', description text not null default '', badge text,
  visible boolean not null default true, position integer not null default 0, created_at timestamptz not null default now());
create table product_variants (id uuid primary key default gen_random_uuid(), product_id text not null references products(id) on delete cascade,
  color text not null, size text, pieces jsonb, price integer check (price >= 0),
  status text not null default 'disponible' check (status in ('disponible','vendida')), sold_at timestamptz, payment_ref text,
  created_at timestamptz not null default now(), check (size is not null or pieces is not null));
create index product_variants_product_idx on product_variants(product_id);
create table product_images (id uuid primary key default gen_random_uuid(), product_id text not null references products(id) on delete cascade,
  color text, path text not null, position integer not null default 0);
create index product_images_product_idx on product_images(product_id);
create table size_guides (id text primary key, title text not null, shape text not null check (shape in ('top','bottom')), rows jsonb not null default '[]');
alter table products enable row level security; alter table product_variants enable row level security;
alter table product_images enable row level security; alter table size_guides enable row level security;
create policy "lectura publica" on products for select to anon, authenticated using (visible);
create policy "lectura publica" on product_variants for select to anon, authenticated using (true);
create policy "lectura publica" on product_images for select to anon, authenticated using (true);
create policy "lectura publica" on size_guides for select to anon, authenticated using (true);
