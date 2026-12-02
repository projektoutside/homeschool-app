-- Run after schema.sql when provisioning Car King's shared wallet.
create table if not exists public.car_king_garages (
  user_id uuid primary key references auth.users(id) on delete cascade,
  state jsonb not null default '{"owned":[],"builds":{},"records":{},"selected":"","race":null,"last":null,"day":"","daily":0}'::jsonb
);
alter table public.car_king_garages enable row level security;
revoke all on public.car_king_garages from public, anon, authenticated;

-- Mirrors garage/catalog.json. A parity test guards the server-owned shop.
create or replace function public.car_king_catalog() returns jsonb
language sql immutable set search_path='' as $$ select $catalog${"cars":[{"id":"prius","year":2023,"name":"Toyota Prius","trim":"LE","engine":"Hybrid","hp":194,"torque":139,"weight":3097,"drive":"FWD","sixty":7.2,"et":15.6,"price":120,"class":"Everyday","rarity":"Common"},{"id":"corolla","since":2,"year":2022,"name":"Toyota Corolla","trim":"LE","engine":"Petrol","hp":139,"torque":126,"weight":2955,"drive":"FWD","sixty":9.7,"et":17.3,"price":130,"class":"Everyday","rarity":"Common"},{"id":"cube","year":2010,"name":"Nissan Cube","trim":"1.8 S","engine":"Petrol","hp":122,"torque":127,"weight":2816,"drive":"FWD","sixty":9.7,"et":17.2,"price":155,"class":"Everyday","rarity":"Common"},{"id":"fiat","year":2013,"name":"Fiat 500","trim":"Pop","engine":"Petrol","hp":101,"torque":98,"weight":2363,"drive":"FWD","sixty":9.8,"et":17.3,"price":180,"class":"Everyday","rarity":"Common"},{"id":"escape","since":2,"year":2022,"name":"Ford Escape","trim":"SE · 1.5L","engine":"Turbo petrol","hp":181,"torque":190,"weight":3474,"drive":"AWD","sixty":8.4,"et":16.4,"price":185,"class":"Everyday","rarity":"Common"},{"id":"equinox","since":2,"year":2022,"name":"Chevrolet Equinox","trim":"LT","engine":"Turbo petrol","hp":170,"torque":203,"weight":3325,"drive":"FWD","sixty":8.8,"et":16.7,"price":195,"class":"Everyday","rarity":"Common"},{"id":"rav4","since":2,"year":2021,"name":"Toyota RAV4","trim":"XLE","engine":"Petrol","hp":203,"torque":184,"weight":3490,"drive":"AWD","sixty":8.1,"et":16.2,"price":215,"class":"Everyday","rarity":"Common"},{"id":"crv","since":2,"year":2021,"name":"Honda CR-V","trim":"EX","engine":"Turbo petrol","hp":190,"torque":179,"weight":3455,"drive":"AWD","sixty":7.8,"et":16.1,"price":220,"class":"Everyday","rarity":"Common"},{"id":"tucson","since":2,"year":2022,"name":"Hyundai Tucson","trim":"SEL","engine":"Petrol","hp":187,"torque":178,"weight":3550,"drive":"AWD","sixty":8.8,"et":16.7,"price":235,"class":"Everyday","rarity":"Common"},{"id":"civic","year":2020,"name":"Honda Civic","trim":"Sport Hatchback · 6MT","engine":"Turbo petrol","hp":180,"torque":177,"weight":2881,"drive":"FWD","sixty":7.0,"et":15.3,"price":240,"class":"Everyday","rarity":"Common"},{"id":"rogue","since":2,"year":2022,"name":"Nissan Rogue","trim":"SV","engine":"Turbo petrol","hp":201,"torque":225,"weight":3577,"drive":"AWD","sixty":7.8,"et":16.1,"price":245,"class":"Everyday","rarity":"Common"},{"id":"accord","since":2,"year":2022,"name":"Honda Accord","trim":"Sport 1.5T","engine":"Turbo petrol","hp":192,"torque":192,"weight":3223,"drive":"FWD","sixty":7.2,"et":15.6,"price":265,"class":"Everyday","rarity":"Common"},{"id":"outback","since":2,"year":2022,"name":"Subaru Outback","trim":"Premium","engine":"Petrol","hp":182,"torque":176,"weight":3650,"drive":"AWD","sixty":8.7,"et":16.6,"price":295,"class":"Everyday","rarity":"Common"},{"id":"sienna","since":2,"year":2022,"name":"Toyota Sienna","trim":"LE","engine":"Hybrid","hp":245,"torque":176,"weight":4610,"drive":"FWD","sixty":7.7,"et":16,"price":305,"class":"Everyday","rarity":"Common"},{"id":"cx5","year":2017,"name":"Mazda CX-5","trim":"Touring AWD","engine":"Petrol","hp":187,"torque":185,"weight":3655,"drive":"AWD","sixty":8,"et":16,"price":385,"class":"Everyday","rarity":"Uncommon"},{"id":"highlander","since":2,"year":2022,"name":"Toyota Highlander","trim":"XLE","engine":"Petrol","hp":295,"torque":263,"weight":4370,"drive":"AWD","sixty":7,"et":15.4,"price":385,"class":"Everyday","rarity":"Common"},{"id":"fourrunner","since":2,"year":2022,"name":"Toyota 4Runner","trim":"SR5","engine":"Petrol","hp":270,"torque":278,"weight":4675,"drive":"4WD","sixty":7.7,"et":16.1,"price":425,"class":"Everyday","rarity":"Common"},{"id":"flex","year":2014,"name":"Ford Flex","trim":"SEL AWD","engine":"Petrol","hp":287,"torque":254,"weight":4640,"drive":"AWD","sixty":7.3,"et":15.8,"price":450,"class":"Everyday","rarity":"Uncommon"},{"id":"tahoe","since":2,"year":2022,"name":"Chevrolet Tahoe","trim":"LT · 5.3L","engine":"Petrol","hp":355,"torque":383,"weight":5661,"drive":"4WD","sixty":7.5,"et":15.8,"price":470,"class":"Everyday","rarity":"Common"},{"id":"silverado","since":2,"year":2021,"name":"Chevrolet Silverado 1500","trim":"LT Crew Cab · 5.3L","engine":"Petrol","hp":355,"torque":383,"weight":4990,"drive":"4WD","sixty":6.6,"et":15,"price":485,"class":"Everyday","rarity":"Common"},{"id":"odyssey","year":2021,"name":"Honda Odyssey","trim":"EX-L","engine":"Petrol","hp":280,"torque":262,"weight":4526,"drive":"FWD","sixty":6.7,"et":15.2,"price":520,"class":"Everyday","rarity":"Uncommon"},{"id":"wrangler","year":2020,"name":"Jeep Wrangler","trim":"Rubicon · 2-door","engine":"Petrol","hp":285,"torque":260,"weight":4200,"drive":"4WD","sixty":7.5,"et":15.9,"price":560,"class":"Everyday","rarity":"Uncommon"},{"id":"xc40","year":2019,"name":"Volvo XC40","trim":"T5 AWD","engine":"Turbo","hp":248,"torque":258,"weight":3729,"drive":"AWD","sixty":6.2,"et":14.7,"price":650,"class":"Everyday","rarity":"Uncommon"},{"id":"miata","year":2019,"name":"Mazda MX-5 Miata","trim":"Club · soft top","engine":"Petrol","hp":181,"torque":151,"weight":2341,"drive":"RWD","sixty":5.7,"et":14.5,"price":730,"class":"Sport","rarity":"Uncommon"},{"id":"wrx","year":2020,"name":"Subaru WRX","trim":"Premium · 6MT","engine":"Turbo petrol","hp":268,"torque":258,"weight":3300,"drive":"AWD","sixty":5.4,"et":14.0,"price":910,"class":"Sport","rarity":"Uncommon"},{"id":"mustang","since":2,"year":2022,"name":"Ford Mustang","trim":"GT Fastback · 6MT","engine":"Petrol","hp":450,"torque":410,"weight":3730,"drive":"RWD","sixty":4.6,"et":12.9,"price":1040,"class":"Sport","rarity":"Rare"},{"id":"370z","year":2020,"name":"Nissan 370Z","trim":"Sport · 6MT","engine":"Petrol","hp":332,"torque":270,"weight":3350,"drive":"RWD","sixty":5.0,"et":13.5,"price":1120,"class":"Sport","rarity":"Rare"},{"id":"supra","year":2020,"name":"Toyota GR Supra","trim":"3.0","engine":"Turbo petrol","hp":335,"torque":365,"weight":3397,"drive":"RWD","sixty":4.1,"et":12.4,"price":1390,"class":"Sport","rarity":"Rare"},{"id":"nsx","year":2017,"name":"Acura NSX","trim":"NC1","engine":"Turbo hybrid","hp":573,"torque":476,"weight":3803,"drive":"AWD","sixty":3,"et":11.2,"price":1650,"class":"Supercar","rarity":"Rare"},{"id":"lfa","year":2012,"name":"Lexus LFA","trim":"V10","engine":"Petrol","hp":552,"torque":354,"weight":3483,"drive":"RWD","sixty":3.6,"et":11.7,"price":2100,"class":"Supercar","rarity":"Rare"},{"id":"gtr","year":2020,"name":"Nissan GT-R","trim":"Premium","engine":"Twin Turbo petrol","hp":565,"torque":467,"weight":3933,"drive":"AWD","sixty":2.9,"et":11.1,"price":2490,"class":"Supercar","rarity":"Epic"},{"id":"r8","year":2020,"name":"Audi R8","trim":"V10 quattro","engine":"Petrol","hp":562,"torque":406,"weight":3649,"drive":"AWD","sixty":3.4,"et":11.3,"price":3080,"class":"Supercar","rarity":"Epic"},{"id":"gt","year":2018,"name":"Ford GT","trim":"EcoBoost","engine":"Turbo","hp":647,"torque":550,"weight":3354,"drive":"RWD","sixty":3,"et":10.8,"price":3600,"class":"Supercar","rarity":"Rare"},{"id":"p1","year":2015,"name":"McLaren P1","trim":"Hybrid V8","engine":"Turbo hybrid","hp":903,"torque":664,"weight":3411,"drive":"RWD","sixty":2.6,"et":9.8,"price":4650,"class":"Supercar","rarity":"Legendary"}],"parts":[{"id":"lagoon","name":"Lagoon","slot":"paint","price":70},{"id":"ivory","name":"Ivory","slot":"paint","price":70},{"id":"graphite","name":"Graphite","slot":"paint","price":70},{"id":"satin","name":"Satin finish","slot":"finish","price":55},{"id":"bronze","name":"Forged bronze","slot":"rims","price":180},{"id":"alloy","name":"Graphite alloy","slot":"rims","price":140,"art":"graphite"},{"id":"rim-rally-six","name":"Rally Six","slot":"rims","price":65},{"id":"rim-street-star","name":"Street Star","slot":"rims","price":80},{"id":"rim-split-y","name":"Split Y","slot":"rims","price":100},{"id":"rim-turbo-fan","name":"Turbo Fan","slot":"rims","price":120},{"id":"rim-drag-slot","name":"Drag Slot","slot":"rims","price":135},{"id":"rim-apex-twin","name":"Apex Twin","slot":"rims","price":155},{"id":"rim-rally-disc","name":"Rally Disc","slot":"rims","price":175},{"id":"rim-gold-mesh","name":"Gold Basketweave","slot":"rims","price":200},{"id":"rim-tri-blade","name":"Tri-Blade","slot":"rims","price":210},{"id":"rim-track-web","name":"Track Web","slot":"rims","price":225},{"id":"rim-monoblock","name":"Monoblock Ten","slot":"rims","price":245},{"id":"rim-mag-center","name":"Magnesium Centerlock","slot":"rims","price":275},{"id":"rim-black-rally-cross","name":"Black Rally Cross","slot":"rims","price":60},{"id":"rim-black-street-five","name":"Black Street Five","slot":"rims","price":80},{"id":"rim-black-dial","name":"Black Phone Dial","slot":"rims","price":100},{"id":"rim-black-switchback","name":"Black Switchback","slot":"rims","price":120},{"id":"rim-black-fork","name":"Black Tuning Fork","slot":"rims","price":145},{"id":"rim-black-beadlock","name":"Black Beadlock","slot":"rims","price":165},{"id":"rim-black-vortex","name":"Black Vortex","slot":"rims","price":185},{"id":"rim-black-diamond","name":"Black Diamond Mesh","slot":"rims","price":205},{"id":"rim-black-aero","name":"Black Aero Disc","slot":"rims","price":230},{"id":"rim-black-spider","name":"Black Spider","slot":"rims","price":260},{"id":"sport","name":"Track compound","slot":"tires","price":80},{"id":"wing","name":"Rear spoiler","slot":"wing","price":90},{"id":"splitter","name":"Front splitter","slot":"bumper","price":65},{"id":"skirt","name":"Side skirts","slot":"skirts","price":65},{"id":"low","name":"Sport springs","slot":"stance","price":110},{"id":"power","name":"Power calibration","slot":"engine","price":320},{"id":"shift","name":"Shift calibration","slot":"gearbox","price":240},{"id":"boost","name":"Boost control","slot":"turbo","price":420},{"id":"competition","name":"Competition calibration","slot":"engine","price":640},{"id":"slick","name":"Drag compound","slot":"tires","price":210},{"id":"tangerine","name":"Tangerine","slot":"paint","price":30},{"id":"orchid","name":"Wild orchid","slot":"paint","price":45},{"id":"lime","name":"Lime punch","slot":"paint","price":55},{"id":"pearl","name":"Pearl clearcoat","slot":"finish","price":95},{"id":"lightweight","name":"Lightweight panels","slot":"weight","price":100},{"id":"raceweight","name":"Competition panels","slot":"weight","price":355},{"id":"closeratio","name":"Close-ratio gears","slot":"gearbox","price":460},{"id":"intercooler","name":"Charge cooling kit","slot":"turbo","price":720}],"cups":[{"id":"home","name":"Hometown Cup","venue":"Sunset Raceway","art":"track","class":"Everyday","targets":[103,100,98],"prizes":[0,40,80,140]},{"id":"harbor","name":"Harbor Invitational","venue":"Port Azure","art":"harbor","class":"Sport","targets":[101,99,97],"prizes":[0,80,160,280]},{"id":"alpine","name":"Alpine Crown","venue":"Summit Airfield","art":"alpine","class":"Supercar","targets":[100,98,96],"prizes":[0,150,300,500]}],"licenses":[{"name":"Rookie","rep":0,"prize":0},{"name":"Club","rep":8,"prize":100},{"name":"Regional","rep":24,"prize":240},{"name":"Pro","rep":56,"prize":600}],"drivers":[{"id":"vee","name":"Vee Park","style":"Quick at the tree","rtMs":-50,"etMs":25,"launchFactor":0.96,"paint":"lagoon"},{"id":"kit","name":"Kit Vega","style":"Late charge","rtMs":35,"etMs":-65,"launchFactor":1.07,"paint":"graphite"},{"id":"jo","name":"Jo Ellis","style":"Smooth launch","rtMs":-18,"etMs":-12,"launchFactor":0.93,"paint":"ivory"},{"id":"sol","name":"Sol Reyes","style":"Top-end specialist","rtMs":28,"etMs":-48,"launchFactor":1.055,"paint":"lagoon"},{"id":"ren","name":"Ren Cole","style":"Sharp reaction","rtMs":-62,"etMs":38,"launchFactor":0.98,"paint":"graphite"},{"id":"nia","name":"Nia Bell","style":"Clean shifts","rtMs":5,"etMs":-40,"launchFactor":1.015,"paint":"ivory"}],"retiredCars":[{"id":"cactus","year":2015,"name":"Citroën C4 Cactus","trim":"PureTech 110","engine":"Turbo","hp":108,"torque":151,"weight":2255,"drive":"FWD","sixty":9.4,"et":16.8,"price":220,"class":"Everyday","rarity":"Common"},{"id":"zoe","year":2020,"name":"Renault Zoe","trim":"R135","engine":"Electric","hp":134,"torque":181,"weight":3315,"drive":"FWD","sixty":9.4,"et":16.9,"price":270,"class":"Everyday","rarity":"Uncommon"},{"id":"e208","year":2020,"name":"Peugeot e-208","trim":"GT Line","engine":"Electric","hp":134,"torque":192,"weight":3208,"drive":"FWD","sixty":8.1,"et":16.5,"price":320,"class":"Everyday","rarity":"Uncommon"},{"id":"huayra","year":2014,"name":"Pagani Huayra","trim":"C9","engine":"Turbo","hp":720,"torque":738,"weight":3200,"drive":"RWD","sixty":3,"et":10.5,"price":3960,"class":"Supercar","rarity":"Legendary"},{"id":"lykan","year":2015,"name":"W Motors Lykan HyperSport","trim":"Flat-six","engine":"Turbo","hp":780,"torque":708,"weight":3042,"drive":"RWD","sixty":2.8,"et":10.3,"price":4220,"class":"Supercar","rarity":"Legendary"},{"id":"zenvo","year":2019,"name":"Zenvo TSR-S","trim":"Twin-supercharged V8","engine":"Supercharged","hp":1177,"torque":811,"weight":3296,"drive":"RWD","sixty":2.8,"et":9.9,"price":4900,"class":"Supercar","rarity":"Legendary"},{"id":"regera","year":2020,"name":"Koenigsegg Regera","trim":"Direct Drive","engine":"Turbo hybrid","hp":1500,"torque":1475,"weight":3505,"drive":"RWD","sixty":2.7,"et":9.5,"price":5600,"class":"Supercar","rarity":"Legendary"},{"id":"battista","year":2022,"name":"Pininfarina Battista","trim":"Quad motor","engine":"Electric","hp":1874,"torque":1696,"weight":4550,"drive":"AWD","sixty":1.9,"et":8.8,"price":6200,"class":"Supercar","rarity":"Legendary"},{"id":"nevera","year":2022,"name":"Rimac Nevera","trim":"Quad motor","engine":"Electric","hp":1914,"torque":1741,"weight":4740,"drive":"AWD","sixty":1.8,"et":8.6,"price":6600,"class":"Supercar","rarity":"Legendary"}]}$catalog$::jsonb $$;
revoke all on function public.car_king_catalog() from public,anon,authenticated;

create or replace function public.car_king_lane(c jsonb, b jsonb) returns jsonb
language plpgsql volatile set search_path='' as $$
declare
  hp numeric := round((c->>'hp')::numeric * case when b->>'engine'='competition' then 1.105 when b?'engine' then 1.045 else 1 end * case when b->>'turbo'='intercooler' then 1.09 when b?'turbo' then 1.055 else 1 end);
  mass numeric := round((c->>'weight')::numeric * case b->>'weight' when 'raceweight' then .953 when 'lightweight' then .982 else 1 end) + (b?'wing')::int*6 + (b?'bumper')::int*3 + (b?'skirts')::int*4;
  added numeric := case when b->>'tires'='slick' then .14 when b?'tires' then .085 else 0 end + (b?'stance')::int*.024;
  grip numeric := added + case c->>'drive' when 'AWD' then 1.09 when '4WD' then 1.09 when 'FWD' then .98 else 1.02 end;
  torque numeric := round((c->>'torque')::numeric * hp / (c->>'hp')::numeric);
  elapsed double precision := (c->>'et')::numeric * cbrt((mass/hp)/((c->>'weight')::numeric/(c->>'hp')::numeric)) - added*1.7 - case when b->>'gearbox'='closeratio' then .19 when b?'gearbox' then .1 else 0 end;
begin
  elapsed := elapsed + (random()-.45)*.24*least(1.65,greatest(.72,8*torque/mass))/grip + (random()-.5)*case when c->>'engine'='Electric' or c->>'id'='regera' then .018 else .095 end;
  return jsonb_build_object('car',c->>'id','build',b,'et',round(elapsed*1000),'rt',145+round(random()*165),
    'trap',round((2280*cbrt(hp/mass)*(1+(random()-.5)*.022))::numeric)/10);
end $$;
revoke all on function public.car_king_lane(jsonb,jsonb) from public,anon,authenticated;

create or replace function public.car_king_garage(p_command jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  uid uuid:=auth.uid(); cmd text:=p_command->>'action'; cid text:=p_command->>'carId'; pid text:=nullif(p_command->>'partId','');
  client_revision integer:=case when p_command->>'catalogRevision'='2' then 2 else 1 end;
  slot_name text:=p_command->>'slot'; token text:=p_command->>'id'; item text;
  s jsonb; cat jsonb:=public.car_king_catalog(); c jsonb; p jsonb; b jsonb; rival jsonb; run jsonb; near_lane jsonb; far_lane jsonb;
  wallet bigint; delta integer:=0; now_ms bigint:=floor(extract(epoch from clock_timestamp())*1000);
  date_key text:=to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD'); won boolean; prev integer; daily integer;
  rep integer; gain integer; prize integer; recent jsonb; driver jsonb; rival_build jsonb; target_et numeric;
  cup_id text; cup jsonb; progress jsonb; heats jsonb; heat_index int; target_ms int;
  stars int; total_stars int; medal int; old_best int; new_best int; cup_prize int;
begin
  if uid is null or cmd is null or cmd not in ('state','buy','select','equip','race','finish','goal') then raise exception 'Invalid garage request'; end if;
  if cmd<>'state' and (token is null or token !~ '^[a-zA-Z0-9_-]{8,80}$') then raise exception 'Invalid request ID'; end if;
  insert into public.car_king_garages(user_id) values(uid) on conflict do nothing;
  select state into s from public.car_king_garages where user_id=uid for update;
  insert into public.user_points_totals(user_id,total_points) values(uid,0) on conflict do nothing;
  select total_points into wallet from public.user_points_totals where user_id=uid for update;
  rep:=coalesce((s#>>'{career,rep}')::int,0);
  recent:=coalesce(s#>'{career,recent}','[]'::jsonb);
  -- An older installed client cannot draw a build that uses a newer car.
  if client_revision=1 and exists (
    select from jsonb_array_elements(cat->'cars') v where v->>'since'='2'
      and v->>'id' in (s->>'selected',s#>>'{race,player,car}',s#>>'{race,rival,car}',s#>>'{last,player,car}',s#>>'{last,rival,car}')
  ) then raise exception 'Reopen the updated Homeschool Hub to load this garage.'; end if;
  if cmd='state' then return jsonb_build_object('state',s,'balance',wallet,'now',now_ms); end if;
  if cmd='goal' then
    if nullif(cid,'') is null then s:=s-'goal';
    elsif s->'owned' ? cid or not exists(select from jsonb_array_elements(cat->'cars') where value->>'id'=cid) then
      raise exception 'Choose an unowned car';
    else s:=s||jsonb_build_object('goal',cid); end if;
  elsif cmd='finish' then
    if s->'last'->>'id'=token then return jsonb_build_object('state',s,'balance',wallet,'now',now_ms); end if;
    run:=s->'race'; near_lane:=run->'player';far_lane:=run->'rival';
    if run->>'id' is distinct from token or now_ms < (run->>'start')::bigint+greatest((near_lane->>'rt')::int+(near_lane->>'et')::int,(far_lane->>'rt')::int+(far_lane->>'et')::int) then raise exception 'Race still pending'; end if;
    cid:=near_lane->>'car'; won:=(near_lane->>'rt')::int+(near_lane->>'et')::int < (far_lane->>'rt')::int+(far_lane->>'et')::int;
    daily:=case when s->>'day'=date_key then (s->>'daily')::int else 0 end;
    delta:=least(60-daily,case when won then 12 else 4 end);
    prev:=coalesce((s->'records'->>cid)::int,0);
    gain:=case when won then 3 else 1 end;
    select coalesce(sum((l->>'prize')::int),0) into prize from jsonb_array_elements(cat->'licenses') l
      where (l->>'rep')::int > rep and (l->>'rep')::int <= rep+gain;
    recent:=jsonb_build_array(jsonb_build_object('driver',coalesce(run->>'driver',''),'car',far_lane->>'car'))
      || case when jsonb_array_length(recent)>0 then jsonb_build_array(recent->0) else '[]'::jsonb end;
    s:=s||jsonb_build_object('career',jsonb_build_object('rep',rep+gain,
      'wins',coalesce((s#>>'{career,wins}')::int,0)+won::int,
      'starts',coalesce((s#>>'{career,starts}')::int,0)+1,'recent',recent));
    s:=jsonb_set(s,array['records',cid],to_jsonb(case when prev=0 then (near_lane->>'et')::int else least(prev,(near_lane->>'et')::int) end))
      || jsonb_build_object('race',null,'day',date_key,'daily',daily+delta,'last',run||jsonb_build_object('won',won,'reward',delta+prize,
        'repGain',gain,'prize',prize,'previous',prev,'pb',prev=0 or (near_lane->>'et')::int<prev));
    if s->'ghosts'->cid is null or (near_lane->>'et')::int < (s->'ghosts'->cid->>'et')::int then
      s:=s||jsonb_build_object('ghosts',coalesce(s->'ghosts','{}'::jsonb)||jsonb_build_object(cid,near_lane));
    end if;
    delta:=delta+prize;
    cup_id:=run->>'cupId';
    if cup_id is not null then
      select value into strict cup from jsonb_array_elements(cat->'cups') where value->>'id'=cup_id;
      progress:=s->'cups'->cup_id;
      old_best:=coalesce((progress->>'best')::int,0);
      stars:=won::int+((near_lane->>'et')::int <= (run->>'target')::int)::int;
      heats:=case when (run->>'heat')::int=1 then '[]'::jsonb else progress->'heats' end
        || jsonb_build_array(jsonb_build_object('car',cid,'rival',far_lane->>'car','driver',run->>'driver',
          'et',near_lane->'et','target',run->'target','won',won,'stars',stars));
      select sum((h->>'stars')::int) into total_stars from jsonb_array_elements(heats) h;
      medal:=case when jsonb_array_length(heats)<jsonb_array_length(cup->'targets') then 0
        when total_stars>=5 then 3 when total_stars>=3 then 2 else 1 end;
      new_best:=greatest(old_best,medal);
      cup_prize:=(cup->'prizes'->>new_best)::int-(cup->'prizes'->>old_best)::int;
      delta:=delta+cup_prize;
      s:=s||jsonb_build_object('cups',coalesce(s->'cups','{}'::jsonb)||jsonb_build_object(cup_id,
        jsonb_build_object('heats',heats,'best',new_best)),'last',s->'last'||jsonb_build_object(
          'stars',stars,'medal',medal,'cupPrize',cup_prize,'reward',delta));
    end if;
  else
    select value into c from jsonb_array_elements(cat->'cars') where value->>'id'=cid;
    if c is null and s->'owned' ? cid then
      select value into c from jsonb_array_elements(cat->'retiredCars') where value->>'id'=cid;
    end if;
    if c is null then raise exception 'Unknown car'; end if;
    if not (s->'owned' ? cid) and (cmd<>'buy' or pid is not null) then raise exception 'Buy this car first'; end if;
    if pid is not null then
      select value into p from jsonb_array_elements(cat->'parts') where value->>'id'=pid;
      if p is null or (p->>'slot'='turbo' and c->>'engine' not like '%Turbo%')
        or (p->>'slot'='gearbox' and (c->>'engine'='Electric' or cid in ('prius','regera','sienna'))) then raise exception 'Part does not fit'; end if;
    end if;
    b:=coalesce(s->'builds'->cid,'{}'::jsonb);item:=case when pid is null then cid else cid||'.'||pid end;
    if cmd='buy' then
      if not (s->'owned' ? item) then
        delta:=-coalesce((p->>'price')::int,(c->>'price')::int);
        if wallet+delta<0 then raise exception 'Insufficient points'; end if;
        s:=jsonb_set(s,'{owned}',(s->'owned')||to_jsonb(item));
      end if;
      if pid is not null then b:=b||jsonb_build_object(p->>'slot',pid);
      elsif s->>'goal'=cid then s:=s-'goal'; end if;
      s:=s||jsonb_build_object('selected',cid);
    elsif cmd='equip' then
      if not exists(select from jsonb_array_elements(cat->'parts') where value->>'slot'=slot_name)
        or (pid is not null and (p->>'slot' is distinct from slot_name or not (s->'owned' ? item))) then raise exception 'Part unavailable'; end if;
      b:=case when pid is null then b-slot_name else b||jsonb_build_object(slot_name,pid) end;
    elsif cmd='select' then s:=s||jsonb_build_object('selected',cid);
    elsif cmd='race' and s->'race'='null'::jsonb and s->'last'->>'id' is distinct from token then
      cup_id:=nullif(p_command->>'cupId','');
      if cup_id is not null then
        select value into cup from jsonb_array_elements(cat->'cups') where value->>'id'=cup_id;
        if cup is null or c->>'class'<>cup->>'class' then raise exception 'Car is ineligible for this cup'; end if;
        heat_index:=coalesce(jsonb_array_length(s->'cups'->cup_id->'heats'),0) % jsonb_array_length(cup->'targets');
        target_ms:=round((c->>'et')::numeric*10*(cup->'targets'->>heat_index)::int);
      end if;
      near_lane:=public.car_king_lane(c,b);
      target_et:=(c->>'et')::numeric*.7+(near_lane->>'et')::numeric/1000*.3+case when rep<8 then .5 else 0 end;
      select d into driver from jsonb_array_elements(cat->'drivers') d
        where not exists(select from jsonb_array_elements(recent) h where h->>'driver'=d->>'id') order by random() limit 1;
      select q.value into rival from (select value from jsonb_array_elements(cat->'cars') cars
        where value->>'id'<>cid and coalesce((value->>'since')::int,1)<=client_revision and (value->>'class'=c->>'class' or abs((value->>'et')::numeric-target_et)<=.75)
          and not exists(select from jsonb_array_elements(recent) h where h->>'car'=cars.value->>'id')
        order by abs((value->>'et')::numeric-target_et), value->>'id' limit 4) q order by random() limit 1;
      rival_build:=jsonb_build_object('paint',driver->>'paint');
      if rep>=8 then rival_build:=rival_build||jsonb_build_object('tires',case when rep>=56 then 'slick' else 'sport' end); end if;
      if rep>=24 then rival_build:=rival_build||'{"engine":"power"}'::jsonb; end if;
      far_lane:=public.car_king_lane(rival,rival_build);
      far_lane:=far_lane||jsonb_build_object('rt',(far_lane->>'rt')::int+(driver->>'rtMs')::int,
        'et',(far_lane->>'et')::int+(driver->>'etMs')::int,'launchFactor',driver->'launchFactor');
      run:=jsonb_build_object('id',token,'start',now_ms+2500,'player',near_lane,'rival',far_lane,'driver',driver->>'id');
      if cup_id is not null then run:=run||jsonb_build_object('cupId',cup_id,'heat',heat_index+1,'target',target_ms); end if;
      s:=s||jsonb_build_object('race',run);
    end if;
    s:=jsonb_set(s,array['builds',cid],b);
  end if;
  if delta<>0 then
    insert into public.user_points_events(user_id,game_id,session_id,event_id,points,label)
      values(uid,'math-car-king','garage-v1',case when cmd='buy' then 'buy-'||item else 'race-'||token end,delta,'My Garage');
    wallet:=wallet+delta;
    update public.user_points_totals set total_points=wallet,updated_at=now() where user_id=uid;
  end if;
  update public.car_king_garages set state=s where user_id=uid;
  return jsonb_build_object('state',s,'balance',wallet,'now',now_ms);
end $$;
revoke all on function public.car_king_garage(jsonb) from public,anon;
grant execute on function public.car_king_garage(jsonb) to authenticated;
