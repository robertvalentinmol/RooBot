'use strict';
// v58: la calculadora de la consulta. Con SP desconocidos el rango contiene al cálculo con SP concretos. Necesita Showdown.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');

const R = path.join(__dirname, '..', '..');
let M = null;
try { M = { sim: require(path.join(R, 'engine', 'sim')), damage: require(path.join(R, 'engine', 'damage')), quiz: require(path.join(R, 'engine', 'quiz')) }; }
catch (e) { M = null; }

const equipo = f => M.sim.importTeam(fs.readFileSync(path.join(R, 'tests', 'equipos', f), 'utf8'), M.sim.dexFor());

test('calc_rango: el rango con SP desconocidos contiene el del set exacto', { skip: !M && 'sin Showdown' }, () => {
	const a = equipo('rain_offense.txt')[0], d = equipo('trick_room.txt')[0];
	const fijo = M.damage.calcRango({ attacker: a, defender: d, atkVar: false, defVar: false });
	const rango = M.damage.calcRango({ attacker: a, defender: d, atkVar: false, defVar: true });
	const ataques = fijo.moves.filter(m => m.category !== 'Status' && !m.immune);
	assert.ok(ataques.length > 0);
	for (const m of ataques) {
		const r = rango.moves.find(x => x.id === m.id);
		assert.ok(r.min <= m.min + 0.05 && r.max >= m.max - 0.05, `${m.name}: ${r.min}-${r.max} no contiene ${m.min}-${m.max}`);
		assert.ok(['seguro', 'posible', 'no'].includes(r.ko1));
	}
	assert.equal(rango.defVar, true);
	assert.ok(rango.attacker.species && rango.defender.types.length);
});

test('speedTiers: cada fila dice de qué set sale', { skip: !M && 'sin Showdown' }, () => {
	const t = equipo('rain_offense.txt');
	const r = M.quiz.speedTiers({ ours: t.slice(0, 2), theirs: equipo('trick_room.txt').slice(0, 3) });
	assert.ok(r.rows.every(x => Number.isInteger(x.idx)));
	assert.ok(r.rows.filter(x => x.side === 'theirs').every(x => x.idx < 3 && x.min <= x.max));
});

test('speedTiers: filas con condición (Liviano, Nado Rápido…) multiplican y no usan la Mega', { skip: !M && 'sin Showdown' }, () => {
	const set = { species: 'Sneasler', ability: 'Unburden', item: 'White Herb', nature: 'Jolly', moves: ['closecombat'], evs: { spe: 32 } };
	const r = M.quiz.speedTiers({ ours: [], theirs: [set, set], theirsCond: [null, { label: 'Liviano activado', mult: 2 }] });
	const base = r.rows.find(x => !x.cond), lib = r.rows.find(x => x.cond);
	assert.equal(lib.cond, 'Liviano activado');
	assert.ok(lib.min === base.min * 2 && lib.max === base.max * 2);
	assert.equal(r.rows.length, 2);
});
