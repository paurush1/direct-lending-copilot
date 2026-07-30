update lineage.field_lineage
set transformation_rule = coalesce(transformation_rule, transformation_note, 'Source field mapped to canonical field.')
where transformation_rule is null;

alter table lineage.field_lineage
  alter column transformation_rule set default 'Source field mapped to canonical field.';
