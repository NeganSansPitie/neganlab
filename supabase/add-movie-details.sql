-- À exécuter une seule fois après le schéma initial.
-- Ajoute les champs d'informations des films sans supprimer sondages ni votes existants.
alter table public.poll_options add column if not exists release_year integer;
alter table public.poll_options add column if not exists genre text not null default '';
alter table public.poll_options add column if not exists synopsis text not null default '';
alter table public.poll_options add column if not exists ambiance text not null default '';
