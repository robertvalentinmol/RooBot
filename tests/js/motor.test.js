'use strict';
// El motor da lo mismo se reparta como se reparta el trabajo y calcule lo que calcule antes el proceso.
// Así, lo que la app prepara mientras piensas y lo que calcularía al confirmar es idéntico. Necesita Showdown.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');

const R = path.join(__dirname, '..', '..');
let M = null;
try {
	M = { sim: require(path.join(R, 'engine', 'sim')), search: require(path.join(R, 'engine', 'search')),
		positions: require(path.join(R, 'engine', 'positions')) };
} catch (e) { M = null; }

function estado(a, b) {
	const { PS, dexFor, importTeam, DEFAULT_FORMAT } = M.sim;
	const dex = dexFor();
	const t = f => importTeam(fs.readFileSync(path.join(R, 'tests', 'equipos', f), 'utf8'), dex);
	const battle = new PS.Battle({ formatid: DEFAULT_FORMAT, seed: [1, 2, 3, 4] });
	battle.setPlayer('p1', { name: 'p1', team: PS.Teams.pack(t(a)) });
	battle.setPlayer('p2', { name: 'p2', team: PS.Teams.pack(t(b)) });
	battle.choose('p1', 'team 1234'); battle.choose('p2', 'team 1234');
	return M.positions.stateFromBattle(battle);
}
const suma = (req, n) => {
	const parts = Array.from({ length: n }, (_, shard) => M.search.search(Object.assign({}, req, { partial: true, shard, nShards: n })));
	return parts[0].sum.map((row, i) => row.map((_, j) => parts.reduce((a, p) => a + p.sum[i][j], 0)));
};

test('las celdas no dependen del reparto entre procesos', { skip: !M && 'sin Showdown' }, () => {
	const req = { worlds: [estado('rain_offense.txt', 'trick_room.txt')], K: 4, Kopp: 4, seeds: 3, megaPolicy: 'free' };
	const uno = suma(req, 1), tres = suma(req, 3);
	uno.forEach((row, i) => row.forEach((v, j) => assert.ok(Math.abs(v - tres[i][j]) < 1e-9, `celda ${i},${j}`)));
});

test('el valor de una posición no depende de lo calculado antes', { skip: !M && 'sin Showdown' }, () => {
	const req = { worlds: [estado('floette_balance.txt', 'koh_mc_inspired.txt')], K: 4, Kopp: 4, seeds: 2, megaPolicy: 'free' };
	const antes = M.search.search(req).matrix;
	M.search.search({ worlds: [estado('trick_room.txt', 'rain_offense.txt')], K: 6, Kopp: 6, seeds: 2, megaPolicy: 'free' });
	M.search.search({ worlds: [estado('koh_mc_inspired.txt', 'floette_balance.txt')], K: 6, Kopp: 6, seeds: 2, megaPolicy: 'free' });
	assert.deepStrictEqual(M.search.search(req).matrix, antes);
});

test('el daño guardado distingue sets de la misma especie, objeto y habilidad', { skip: !M && 'sin Showdown' }, () => {
	const { PS, dexFor, importTeam, DEFAULT_FORMAT } = M.sim;
	const dex = dexFor();
	const rival = `Incineroar @ Sitrus Berry\nAbility: Intimidate\nLevel: 50\nEVs: 32 HP / 2 Def / 32 SpD\nCareful Nature\n- Fake Out\n- Flare Blitz\n- Parting Shot\n- Protect`;
	const chomp = moves => `Garchomp @ Life Orb\nAbility: Rough Skin\nLevel: 50\nEVs: 32 Atk / 2 HP / 32 Spe\nJolly Nature\n${moves.map(m => '- ' + m).join('\n')}`;
	const primero = moves => {
		const b = new PS.Battle({ formatid: DEFAULT_FORMAT, seed: [1, 2, 3, 4] });
		b.setPlayer('p1', { name: 'p1', team: PS.Teams.pack(importTeam(chomp(moves) + '\n\n' + rival, dex)) });
		b.setPlayer('p2', { name: 'p2', team: PS.Teams.pack(importTeam(rival + '\n\n' + chomp(['Protect']), dex)) });
		b.choose('p1', 'team 12'); b.choose('p2', 'team 12');
		return M.search.bestDamage(b, b.sides[0].active[0], b.sides[1].active[0]);
	};
	const fuerte = primero(['Earthquake', 'Dragon Claw', 'Rock Slide', 'Protect']);
	const flojo = primero(['Protect', 'Swords Dance', 'Sand Tomb', 'Substitute']);
	assert.ok(flojo < fuerte, `con sólo Sand Tomb el daño debe ser menor (${flojo} frente a ${fuerte})`);
});
