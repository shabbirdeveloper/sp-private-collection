-- =====================================================================
-- Seed: Davos, 16–22 January 2027 (23 properties; position 04 is not in
-- the source list). Run AFTER private_collection.sql. Safe to re-run:
-- existing codes are updated, nothing is deleted.
-- Prices are CHF for the whole stay, excl. VAT.
-- =====================================================================

insert into public.pc_properties
  (code, pos, address, place, walk_min, by_public_transport, car_min, bedrooms, bathrooms,
   status, price_chf, price_low_chf, price_high_chf, brochure_pages)
values
  ('DQ189DP', 1, 'Untere Albertistrasse 4', 'Davos Platz', 27, false, 5, 0, '1', 'Available', 17500, 17500, 17900, 4),
  ('CA113DP', 2, 'Talstrasse 24', 'Davos Platz', 11, false, 2, 1, '1', 'Prov. reserved', 26400, 26400, 26870, 7),
  ('WL111DP', 3, 'Wildenerstrasse 4b', 'Davos Platz', 30, false, 5, 0, '1', 'Available', 17000, 17000, 17430, 10),
  ('FN115DD', 5, 'Horlaubenstrasse 2B', 'Davos Dorf', 12, false, 4, 2, '1', 'Available', 29400, 29400, 29880, 8),
  ('FM116DP', 6, 'Bobbahnstrasse 8', 'Davos Platz', 11, false, 5, 1, '1', 'Prov. reserved', 26400, 26400, 26810, 10),
  ('VF117DP', 7, 'Edenstrasse 13', 'Davos Platz', 25, false, 5, 0, '1', 'Available', 18000, 18000, 18460, 6),
  ('JK117DD', 8, 'Museumstrasse 18C', 'Davos Dorf', 25, false, 7, 1, '1', 'Available', 24700, 24700, 25140, 7),
  ('XV117DD', 9, 'Promenade 145', 'Davos Dorf', 16, false, 4, 1, '1', 'Available', 24700, 24700, 25120, 12),
  ('CW118DP', 10, 'Dammstrasse 2', 'Davos Platz', 16, false, 3, 1, '1', 'Available', 24700, 24700, 25170, 10),
  ('XL120DW', 11, 'Prättigauerstrasse 48', 'Davos Wolfgang', 29, true, 11, 2, '1', 'Available', 28800, 28800, 29250, 10),
  ('KC122DD', 12, 'Talstrasse 59', 'Davos Dorf', 10, false, 5, 2, '1', 'Prov. reserved', 30800, 30800, 31210, 9),
  ('JW122DD', 13, 'Dischmastrasse 24', 'Davos Dorf', 16, false, 5, 2, '1', 'Available', 28800, 28800, 29280, 5),
  ('JP125DD', 14, 'Bündastrasse 1', 'Davos Dorf', 15, false, 4, 2, '1', 'Available', 28800, 28800, 29230, 12),
  ('SH118DPC', 15, 'Clavadelerstrasse 1', 'Davos Platz', 38, false, 8, 2, '2', 'Offered', 36000, 36000, 36460, 10),
  ('FZ125DP', 16, 'Brämabüelstrasse 5a', 'Davos Platz', 21, false, 5, 2, '2', 'Available', 36000, 36000, 36420, 6),
  ('LM138DP', 17, 'Promenade 95', 'Davos Platz', 2, false, 2, 3, '1+WC', 'Prov. reserved', 45700, 45700, 46150, 8),
  ('HN125DD', 18, 'Börtjistrasse 1', 'Davos Dorf', 15, false, 3, 3, '2', 'Offered', 39100, 39100, 39570, 9),
  ('QN125DD', 19, 'Dischmastrasse 57', 'Davos Dorf', 19, false, 6, 3, '2', 'Available', 39100, 39100, 39510, 11),
  ('FQ127DD', 20, 'Flüelastrasse 3', 'Davos Dorf', 26, false, 6, 3, '2', 'Offered', 39100, 39100, 39540, 7),
  ('MZ135DD', 21, 'Börtjistrasse 28', 'Davos Dorf', 24, false, 7, 3, '2', 'Offered', 39100, 39100, 39580, 8),
  ('LV135DD', 22, 'Mühlestrasse 5C', 'Davos Dorf', 21, false, 4, 3, '2', 'Available', 39100, 39100, 39520, 6),
  ('DG135DD', 23, 'Museumstrasse 22A', 'Davos Dorf', 26, false, 7, 3, '2', 'Available', 39100, 39100, 39560, 8),
  ('BL138DD', 24, 'Hertistrasse 19B', 'Davos Dorf', 6, false, 6, 3, '2', 'Prov. reserved', 45000, 45000, 45430, 11)
on conflict (code) do update set
  pos = excluded.pos, address = excluded.address, place = excluded.place,
  walk_min = excluded.walk_min, by_public_transport = excluded.by_public_transport,
  car_min = excluded.car_min, bedrooms = excluded.bedrooms, bathrooms = excluded.bathrooms,
  status = excluded.status, price_chf = excluded.price_chf, price_low_chf = excluded.price_low_chf,
  price_high_chf = excluded.price_high_chf, brochure_pages = excluded.brochure_pages;

-- One collection with all 23 properties, every tab on.
insert into public.pc_collections
  (slug, name, intro, stay_label, check_in, check_out, notes, price_notes, range_notes)
values ('davos-jan-2027', 'Davos · Private Collection',
        'Hand-picked private apartments for the World Economic Forum week.',
        '6 nights, 16–22 January 2027 · CHF excl. VAT', '2027-01-16', '2027-01-22',
        E'Walking and driving times are to the Congress Centre.\nDistance, walking time and street number may differ slightly.\nAll beds are made up with white hotel-style linen.',
        E'Prices are for the whole stay, in CHF, excluding VAT.\nAdded on the invoice: VAT 3.8%, cleaning CHF 250 per property, guest tax CHF 5.90 per person per night, and a 10% refundable security deposit.',
        E'Lower price: daily housekeeping, basic toiletries once at check-in.\nHigher price: daily housekeeping and a daily change of bed linen.')
on conflict (slug) do nothing;

insert into public.pc_collection_properties (collection_id, property_id, sort_order)
select c.id, p.id, p.pos
from public.pc_collections c cross join public.pc_properties p
where c.slug = 'davos-jan-2027'
on conflict (collection_id, property_id) do nothing;
