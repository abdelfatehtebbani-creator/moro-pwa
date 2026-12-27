/**
 * Vehicles.gs – the company's vehicles, chosen when a trip is prepared (the driver's last one first).
 */
var VEHICLES_SEED = [
  ['900101', 'HYUNDAI I-10'], ['900102', 'HYUNDAI I-10'], ['900103', 'HYUNDAI I-10'], ['900104', 'HYUNDAI I-10'], ['900105', 'NISSAN URVAN'],
  ['900106', 'HYUNDAI HD65'], ['900107', 'HYUNDAI HD65'], ['900108', 'HYUNDAI HD65'], ['900109', 'HYUNDAI HD65'], ['900110', 'HYUNDAI HD66'],
  ['900111', 'HYUNDAI COUNTY'], ['900112', 'NISSAN AORVAN'], ['900113', 'NISSAN URVAN'], ['900114', 'RENAULT DOKKER'], ['900115', 'CMC'],
  ['900116', 'TOYOTA COASTER'], ['900117', 'NISSAN SENTRA'], ['900118', 'NISSAN SUNNY'], ['900119', 'MITSUBISHI LANCER'], ['900120', 'SUZUKI GRAND VITAR'],
  ['900121', 'HYUNDAI COUNTY'], ['900122', 'CHEVROLET EXPRESS'], ['900123', 'CHEVROLET EXPRESS'], ['900124', 'MITSUBISHI 200L'], ['900125', 'MITSUBISHI 200L'],
  ['900126', 'SUZUKI GRAND VITAR'], ['900127', 'ANHUI HELI MACHINEY'], ['900128', 'PROBST'], ['900129', 'MITSUBISHI LANCER'], ['900130', ''],
  ['900131', 'NISSAN SUNNY']
];

var Vehicles = {
  /** The list given by the company, once (when the table is empty). */
  seed: function () {
    if (Repo.all('Vehicles').length) return;
    Repo.append('Vehicles', VEHICLES_SEED.map(function (v) { return { plate: v[0], model: v[1], active: true, created_at: Util.nowIso() }; }));
  },

  /** p: {plate, model, active, old_plate?}: added, or changed (its plate too, given the old one). Trips keep the plate they had. */
  save: function (session, p) {
    var plate = Util.clean(p.plate).toUpperCase();
    Util.require(plate, 'vehicle_required');
    return withLock(function () {
      var old = Util.clean(p.old_plate).toUpperCase();
      var cur = Repo.find('Vehicles', 'plate', old || plate);
      if (old && old !== plate) Util.require(!Repo.find('Vehicles', 'plate', plate), 'vehicle_exists', plate);
      var row = { model: Util.clean(p.model).toUpperCase(), active: p.active !== false };
      if (cur && old && old !== plate) row.plate = plate;
      if (cur) Repo.update('Vehicles', 'plate', old || plate, row);
      else Repo.append('Vehicles', [Object.assign({ plate: plate, created_at: Util.nowIso() }, row)]);
      Audit.log(session.user_id, 'vehicle_save', 'Vehicles', plate, cur ? { model: cur.model, active: cur.active } : null, row);
      return { plate: plate, version: Version.bump() };
    });
  }
};
