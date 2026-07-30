alter table lineage.source_record_links
  add column if not exists link_confidence numeric(4, 3),
  add column if not exists link_reason text;

alter table lineage.field_lineage
  add column if not exists source_field_path text,
  add column if not exists transformation_note text;
