'use strict';
// Commander (Reg M-D): al reconstruir una posición con Tatsugiri dentro de Dondozo, Dondozo no debe ganar otro +2
// y Tatsugiri no debe elegir jugada. Necesita el Showdown instalado con Reg M-D; si no lo tiene, se salta.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');

const FMT = 'gen9championsvgc2026regmd';
let mods = null;
try {
	const sim = require(path.join(__dirname, '..', '..', 'engine', 'sim'));
	if (sim.PS.Dex.formats.get(FMT).exists) {
		mods = { sim, inject: require(path.join(__dirname, '..', '..', 'engine', 'inject')),
			search: require(path.join(__dirname, '..', '..', 'engine', 'search')),
			positions: require(path.join(__dirname, '..', '..', 'engine', 'positions')) };
	}
} catch (e) { mods = null; }

const SETS = {
	ours: `Dondozo @ Leftovers\nAbility: Unaware\nLevel: 50\nEVs: 32 HP / 2 Atk / 32 Def\nImpish Nature\n- Order Up\n- Wave Crash\n- Earthquake\n- Protect\n\n` +
		`Tatsugiri-Droopy @ Tatsugirinite\nAbility: Commander\nLevel: 50\nEVs: 32 HP / 32 SpA / 2 Spe\nModest Nature\n- Draco Meteor\n- Muddy Water\n- Icy Wind\n- Protect\n\n` +
		`Heatran @ Choice Specs\nAbility: Flash Fire\nLevel: 50\nEVs: 2 HP / 32 SpA / 32 Spe\nModest Nature\n- Heat Wave\n- Earth Power\n- Flash Cannon\n- Overheat\n\n` +
		`Regidrago @ Dragon Fang\nAbility: Dragon's Maw\nLevel: 50\nEVs: 32 HP / 32 SpA / 2 Spe\nModest Nature\n- Dragon Energy\n- Draco Meteor\n- Earth Power\n- Protect`,
	theirs: `Latios @ Assault Vest\nAbility: Levitate\nLevel: 50\nEVs: 2 HP / 32 SpA / 32 Spe\nTimid Nature\n- Draco Meteor\n- Psyshock\n- Luster Purge\n- Protect\n\n` +
		`Zangoose @ Toxic Orb\nAbility: Toxic Boost\nLevel: 50\nEVs: 2 HP / 32 Atk / 32 Spe\nJolly Nature\n- Facade\n- Close Combat\n- Quick Attack\n- Protect\n\n` +
		`Heatran @ Leftovers\nAbility: Flash Fire\nLevel: 50\nEVs: 32 HP / 32 SpA / 2 Spe\nModest Nature\n- Heat Wave\n- Earth Power\n- Flash Cannon\n- Protect\n\n` +
		`Regidrago @ Dragon Fang\nAbility: Dragon's Maw\nLevel: 50\nEVs: 32 HP / 32 SpA / 2 Spe\nModest Nature\n- Dragon Energy\n- Draco Meteor\n- Earth Power\n- Protect`,
};

test('Commander: la posición reconstruida no repite el +2 y Tatsugiri pasa', { skip: !mods && 'Showdown sin Reg M-D' }, () => {
	const { PS, dexFor, importTeam } = mods.sim;
	const dex = dexFor(FMT);
	const b = new PS.Battle({ formatid: FMT, seed: [1, 2, 3, 4] });
	b.setPlayer('p1', { name: 'p1', team: PS.Teams.pack(importTeam(SETS.ours, dex)) });
	b.setPlayer('p2', { name: 'p2', team: PS.Teams.pack(importTeam(SETS.theirs, dex)) });
	b.choose('p1', 'team 1234'); b.choose('p2', 'team 1234');
	assert.strictEqual(b.sides[0].active[0].boosts.atk, 2);
	const state = Object.assign(mods.positions.stateFromBattle(b), { format: FMT });

	const { b: r } = mods.inject.buildBattle(JSON.parse(JSON.stringify(state)));
	const [dozo, tatsu] = r.sides[0].active;
	assert.ok(tatsu.volatiles['commanding'] && dozo.volatiles['commanded']);
	assert.ok(r.choose('p1', 'move wavecrash 1, pass'));
	assert.ok(r.choose('p2', 'move psyshock 1, move protect'));
	assert.strictEqual(r.sides[0].active[0].boosts.atk, 2, 'Dondozo no debe pasar a +4');

	const res = mods.search.search({ worlds: [state], K: 4, Kopp: 4, seeds: 1, format: FMT });
	assert.ok(res.ours.every(o => /\| Tatsugiri-Droopy: dentro de Dondozo$/.test(o.label)), 'Tatsugiri no elige jugada');
	assert.ok(res.theirs.every(o => !/→ Tatsugiri/.test(o.label)), 'no se apunta a Tatsugiri');
});
