'use strict';
// Protect seguido: tras protegerse un turno, la vista lo marca (stall / stallPct) para avisar en el campo y en el botón.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');

const FMT = 'gen9championsvgc2026regmd';
let mods = null;
try {
	const sim = require(path.join(__dirname, '..', '..', 'engine', 'sim'));
	if (sim.PS.Dex.formats.get(FMT).exists) mods = { sim, positions: require(path.join(__dirname, '..', '..', 'engine', 'positions')) };
} catch (e) { mods = null; }

const SET = n => `${n} @ Leftovers\nAbility: Pressure\nLevel: 50\nEVs: 32 HP / 32 Def / 2 SpD\nBold Nature\n- Protect\n- Tackle\n- Detect\n- Rest\n`;
const TEAM = ['Snorlax', 'Blissey', 'Chansey', 'Lapras'].map(SET).join('\n');

test('tras usar Protect, la vista avisa de que repetir sólo sale el 33 %', { skip: !mods && 'Showdown sin Reg M-D' }, () => {
	const { PS, dexFor, importTeam } = mods.sim;
	const dex = dexFor(FMT);
	const b = new PS.Battle({ formatid: FMT, seed: [1, 2, 3, 4] });
	b.setPlayer('p1', { name: 'p1', team: PS.Teams.pack(importTeam(TEAM, dex)) });
	b.setPlayer('p2', { name: 'p2', team: PS.Teams.pack(importTeam(TEAM, dex)) });
	b.choose('p1', 'team 1234'); b.choose('p2', 'team 1234');
	b.choose('p1', 'move protect, move tackle 1'); b.choose('p2', 'move tackle 1, move tackle 2');
	const state = Object.assign(mods.positions.stateFromBattle(b), { format: FMT });
	const v = mods.positions.describe({ state });
	const [p0, p1] = v.sides[0].pokemon.filter(m => m.active).sort((a, b) => a.slot - b.slot);
	assert.strictEqual(p0.stall, 1);
	assert.strictEqual(p0.stallPct, 33);
	assert.ok(p0.moves.find(m => m.id === 'protect').stalling && p0.moves.find(m => m.id === 'detect').stalling);
	assert.ok(!p0.moves.find(m => m.id === 'tackle').stalling);
	assert.strictEqual(p1.stall, undefined, 'el que no se protegió no lleva aviso');
});
