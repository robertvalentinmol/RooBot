'use strict';
// v74: «Ajustar SP al meta». El optimizador de SP del motor. Necesita Showdown.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');

const R = path.join(__dirname, '..', '..');
let M = null;
try { M = { sim: require(path.join(R, 'engine', 'sim')), damage: require(path.join(R, 'engine', 'damage')) }; }
catch (e) { M = null; }
const SKIP = !M && 'sin Showdown';
// engine/sp.js se carga aparte: si falta, las pruebas fallan (no se saltan)
if (M) Object.defineProperty(M, 'sp', { get: () => require(path.join(R, 'engine', 'sp')) });

const equipo = f => M.sim.importTeam(fs.readFileSync(path.join(R, 'tests', 'equipos', f), 'utf8'), M.sim.dexFor());
const meta = f => equipo(f).map(set => ({ set, pct: 20 }));
const suma = e => ['hp', 'atk', 'def', 'spa', 'spd', 'spe'].reduce((a, k) => a + (e[k] || 0), 0);

test('respeta 66 en total y 32 por stat', { skip: SKIP }, () => {
	const r = M.sp.optimizar({ team: equipo('rain_offense.txt'), objetivos: meta('trick_room.txt') });
	assert.equal(r.mons.length, 6);
	for (const m of r.mons) {
		assert.ok(suma(m.propuesto.evs) <= 66, `${m.species}: ${suma(m.propuesto.evs)}`);
		for (const v of Object.values(m.propuesto.evs)) assert.ok(v >= 0 && v <= 32);
	}
});

test('velocidad justa: los SP mínimos para ser más rápido', { skip: SKIP }, () => {
	const base = { species: 'Garchomp', item: 'Life Orb', ability: 'Rough Skin', nature: 'Jolly', level: 50, moves: ['protect'],
		evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 } };
	const rival = Object.assign({}, base, { evs: Object.assign({}, base.evs, { spe: 10 }) });
	const vel = s => M.damage.stats({ set: s }).stats.spe;
	let k = 0;
	while (vel(Object.assign({}, base, { evs: Object.assign({}, base.evs, { spe: k }) })) <= vel(rival)) k++;
	const r = M.sp.optimizar({ team: [base], objetivos: [{ set: rival, pct: 25 }] });
	assert.equal(r.mons[0].propuesto.evs.spe, k);
	assert.ok(r.mons[0].razones.some(x => x.tipo === 'vel' && x.gana && x.foe === 'Garchomp'));
});

test('espacio raro: el Pokémon lento no gasta en Velocidad', { skip: SKIP }, () => {
	const r = M.sp.optimizar({ team: equipo('trick_room.txt'), objetivos: meta('rain_offense.txt') });
	const hat = r.mons.find(m => m.species === 'Hatterene');
	assert.ok(!hat.razones.some(x => x.tipo === 'vel'));
	assert.ok(hat.propuesto.evs.spe <= hat.actual.evs.spe);
});

test('sin ataques: sólo velocidad y aguante, sin errores', { skip: SKIP }, () => {
	const apoyo = { species: 'Whimsicott', item: 'Focus Sash', ability: 'Prankster', nature: 'Timid', level: 50,
		moves: ['protect', 'tailwind', 'encore', 'helpinghand'], evs: { hp: 32, atk: 0, def: 2, spa: 0, spd: 0, spe: 32 } };
	const r = M.sp.optimizar({ team: [apoyo], objetivos: meta('trick_room.txt') });
	assert.ok(!r.mons[0].razones.some(x => x.tipo === 'ko1' || x.tipo === 'ko2'));
	assert.ok(suma(r.mons[0].propuesto.evs) <= 66);
});

test('ya óptimo: una segunda pasada dice «ya está bien así»', { skip: SKIP }, () => {
	const team = equipo('rain_offense.txt'), objetivos = meta('trick_room.txt');
	const r1 = M.sp.optimizar({ team, objetivos });
	const team2 = team.map((s, i) => Object.assign({}, s, { evs: r1.mons[i].propuesto.evs, nature: r1.mons[i].propuesto.nature }));
	const r2 = M.sp.optimizar({ team: team2, objetivos });
	for (const m of r2.mons) assert.equal(m.igual, true, m.species);
});

test('aplicar: cambia SP de un Pokémon y deja el resto igual', { skip: SKIP }, () => {
	const text = fs.readFileSync(path.join(R, 'tests', 'equipos', 'rain_offense.txt'), 'utf8');
	const r = M.sp.aplicar({ text, cambios: [{ i: 0, evs: { hp: 32, atk: 2, def: 0, spa: 0, spd: 0, spe: 32 } }] });
	const bloques = r.text.trim().split(/\n\s*\n/);
	assert.match(bloques[0], /EVs: 32 HP \/ 2 Atk \/ 32 Spe/);
	const antes = M.sim.importTeam(text, M.sim.dexFor()), despues = M.sim.importTeam(r.text, M.sim.dexFor());
	assert.deepEqual(despues[0].moves, antes[0].moves);
	assert.equal(despues[0].item, antes[0].item);
	assert.deepEqual(despues[1].evs, antes[1].evs);
});

test('muchas tiradas en un duelo no llenan el registro de la batalla (Rillaboom contra Heatran con Baya Shuca)', { skip: SKIP }, () => {
	const rilla = { species: 'Rillaboom', item: 'Assault Vest', ability: 'Grassy Surge', nature: 'Adamant', level: 50,
		moves: ['fakeout', 'grassyglide', 'woodhammer', 'highhorsepower'], evs: { hp: 22, atk: 15, def: 0, spa: 0, spd: 21, spe: 8 } };
	const heatran = { species: 'Heatran', item: 'Shuca Berry', ability: 'Flash Fire', nature: 'Modest', level: 50,
		moves: ['protect', 'heatwave', 'flashcannon', 'earthpower'], evs: { hp: 32, atk: 0, def: 14, spa: 20, spd: 0, spe: 0 } };
	const r = M.sp.optimizar({ team: [rilla], objetivos: [{ set: heatran, pct: 12 }] });
	assert.equal(r.mons.length, 1);
});

test('razones: también salen las pérdidas, aunque pesen menos que las ganancias', { skip: SKIP }, () => {
	const g = (n, peso) => ({ tipo: 'aguanta', foe: 'G' + n, gana: true, peso });
	const p = (n, peso) => ({ tipo: 'ko1', foe: 'P' + n, gana: false, peso });
	const r = M.sp.elegirRazones([g(1, 50), g(2, 40), g(3, 30), g(4, 20), g(5, 10), p(1, 5), p(2, 4), p(3, 3)]);
	assert.equal(r.length, 4);
	assert.deepEqual(r.map(x => x.foe), ['G1', 'G2', 'P1', 'P2']);
	assert.ok(r.every(x => x.peso === undefined));
	assert.deepEqual(M.sp.elegirRazones([g(1, 5), g(2, 4)]).map(x => x.foe), ['G1', 'G2']);
});

// ---- revisión final (v74) ----
const HEATRAN_SPECS = { species: 'Heatran', item: 'Choice Specs', ability: 'Flash Fire', nature: 'Modest', level: 50,
	moves: ['heatwave', 'earthpower', 'flashcannon', 'protect'], evs: { hp: 32, atk: 0, def: 0, spa: 32, spd: 2, spe: 0 } };
const FROSLASS_META = { species: 'Froslass', item: 'Froslassite', ability: 'Cursed Body', nature: 'Timid', level: 50,
	moves: ['blizzard', 'raindance', 'auroraveil', 'protect'], evs: { hp: 32, atk: 0, def: 1, spa: 9, spd: 0, spe: 24 } };

test('naturaleza: nunca propone un cambio sin decir por qué (todas se miden con los mismos objetivos)', { skip: SKIP }, () => {
	const r = M.sp.optimizar({ team: [HEATRAN_SPECS], objetivos: [{ set: FROSLASS_META, pct: 22 }], naturaleza: true });
	const m = r.mons[0];
	assert.ok(m.igual || m.razones.length > 0, `propone ${m.propuesto.nature} ${JSON.stringify(m.propuesto.evs)} sin razones`);
});

test('Banda Focus: no hay KO de un golpe a un Pokémon con Banda Focus a vida entera', { skip: SKIP }, () => {
	const inci = equipo('trick_room.txt').find(s => s.species === 'Incineroar');
	const eleki = { species: 'Regieleki', item: 'Focus Sash', ability: 'Transistor', nature: 'Modest', level: 50,
		moves: ['thunderbolt', 'electroweb', 'voltswitch', 'protect'], evs: { hp: 2, atk: 0, def: 0, spa: 32, spd: 0, spe: 32 } };
	const r = M.sp.optimizar({ team: [inci], objetivos: [{ set: eleki, pct: 19 }] });
	assert.ok(!r.mons[0].razones.some(x => x.tipo === 'ko1' && x.despues > 0), JSON.stringify(r.mons[0].razones));
});

test('Banda Focus propia: los golpes sueltos siempre se aguantan (no gasta en aguante para ellos)', { skip: SKIP }, () => {
	const whimsi = { species: 'Whimsicott', item: 'Focus Sash', ability: 'Prankster', nature: 'Timid', level: 50,
		moves: ['moonblast', 'tailwind', 'encore', 'protect'], evs: { hp: 32, atk: 0, def: 2, spa: 0, spd: 0, spe: 32 } };
	const r = M.sp.optimizar({ team: [whimsi], objetivos: meta('trick_room.txt') });
	assert.ok(!r.mons[0].razones.some(x => x.tipo === 'aguanta'), JSON.stringify(r.mons[0].razones));
});

test('Psicocarga golpea la Defensa: el aguante se mide con la Defensa', { skip: SKIP }, () => {
	const toge = { species: 'Togekiss', item: 'Sitrus Berry', ability: 'Serene Grace', nature: 'Bold', level: 50,
		moves: ['dazzlinggleam', 'followme', 'tailwind', 'protect'], evs: { hp: 32, atk: 0, def: 32, spa: 0, spd: 2, spe: 0 } };
	const zam = { species: 'Alakazam', item: 'Choice Specs', ability: 'Magic Guard', nature: 'Timid', level: 50,
		moves: ['psyshock'], evs: { hp: 2, atk: 0, def: 0, spa: 32, spd: 0, spe: 32 } };
	const objs = M.sp.objetivosDe(toge, [{ set: zam, pct: 10 }], { dex: M.sim.dexFor() });
	const ag = objs.find(o => o.tipo === 'aguanta');
	assert.equal(ag.st, 'def');
});

test('solo: calcula sólo los Pokémon pedidos, pero mira el equipo entero (Espacio Raro)', { skip: SKIP }, () => {
	const team = equipo('trick_room.txt');
	const i = team.findIndex(s => s.species === 'Hatterene');
	const k = team.findIndex(s => s.species === 'Torkoal');
	const solo = k === i ? 0 : k;   // un Pokémon lento que no es el que lleva Espacio Raro
	const r = M.sp.optimizar({ team, objetivos: meta('rain_offense.txt'), solo: [solo] });
	assert.equal(r.mons.length, 1);
	assert.equal(r.mons[0].species, team[solo].species);
	assert.ok(!r.mons[0].razones.some(x => x.tipo === 'vel'));
});

test('Toxiesfera: Zangoose con Ímpetu Tóxico pega con Imagen ya envenenado', { skip: SKIP }, () => {
	const zan = { species: 'Zangoose', item: 'Toxic Orb', ability: 'Toxic Boost', nature: 'Jolly', level: 50,
		moves: ['facade', 'closecombat', 'quickattack', 'protect'], evs: { hp: 0, atk: 32, def: 2, spa: 0, spd: 0, spe: 32 } };
	const sin = Object.assign({}, zan, { item: 'Life Orb', ability: 'Immunity' });
	const blanco = [{ set: equipo('trick_room.txt').find(s => s.species === 'Hatterene'), pct: 10 }];
	const dex = M.sim.dexFor();
	const ko2 = s => M.sp.objetivosDe(s, blanco, { dex }).find(o => o.tipo === 'ko').ko2[32];
	const con = M.sp.objetivosDe(zan, blanco, { dex }).find(o => o.tipo === 'ko');
	assert.equal(con.move, 'Facade');
	assert.ok(ko2(zan) > ko2(sin), `con Toxiesfera ${ko2(zan)} / sin ${ko2(sin)}`);
});

test('v75: dos variantes del mismo Pokémon son dos objetivos, cada uno con su nombre', { skip: SKIP }, () => {
	const g = (item, spe) => ({ species: 'Garchomp', item, ability: 'Rough Skin', nature: 'Jolly', level: 50,
		moves: ['earthquake', 'dragonclaw', 'rockslide', 'protect'], evs: { hp: 2, atk: 32, def: 0, spa: 0, spd: 0, spe } });
	const own = { species: 'Primarina', item: 'Throat Spray', ability: 'Liquid Voice', nature: 'Modest', level: 50,
		moves: ['hypervoice', 'moonblast', 'protect', 'calmmind'], evs: { hp: 32, atk: 0, def: 2, spa: 32, spd: 0, spe: 0 } };
	const objs = M.sp.objetivosDe(own, [{ set: g('Choice Scarf', 32), pct: 18, nombre: 'Garchomp (Choice Scarf)' },
		{ set: g('Life Orb', 32), pct: 12, nombre: 'Garchomp (Life Orb)' }], { dex: M.sim.dexFor() });
	const vel = objs.filter(o => o.tipo === 'vel');
	assert.deepEqual(vel.map(o => o.foe), ['Garchomp (Choice Scarf)', 'Garchomp (Life Orb)']);
	assert.ok(vel[0].suya > vel[1].suya);
	assert.deepEqual(objs.filter(o => o.tipo === 'aguanta').map(o => o.foe), ['Garchomp (Choice Scarf)', 'Garchomp (Life Orb)']);
});
