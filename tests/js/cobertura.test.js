'use strict';
// v69: entre las respuestas del rival siempre hay un Protect y un cambio por Pokémon (si los tiene).
// Sólo prueba coverJoints (no necesita Showdown); si el motor no carga, se salta.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');

let S = null;
try { S = require(path.join(__dirname, '..', '..', 'engine', 'search')); } catch (e) { S = null; }

const mv = (move) => ({ kind: 'move', move, choice: `move ${move}` });
const sw = (to) => ({ kind: 'switch', switchTo: to, choice: `switch ${to}` });
const J = (a, b, prior) => ({ choice: `${a.choice}, ${b.choice}`, slots: [a, b], prior });

test('mete Protect y cambio de cada ranura aunque no estén entre las mejores', { skip: !S }, () => {
	const all = [
		J(mv('a'), mv('b'), 9), J(mv('a'), mv('c'), 8), J(mv('d'), mv('b'), 7), J(mv('d'), mv('c'), 6),
		J(mv('e'), mv('b'), 5), J(mv('e'), mv('c'), 4), J(mv('f'), mv('b'), 3), J(mv('f'), mv('c'), 2),
		J(mv('protect'), mv('b'), 1), J(sw('X'), mv('b'), 0.5), J(mv('a'), mv('protect'), 0.4), J(mv('a'), sw('Y'), 0.3),
	];
	const top = all.slice(0, 8);
	const out = S.coverJoints(top, all, 8);
	assert.strictEqual(out.length, 8);
	for (const slot of [0, 1]) {
		assert.ok(out.some(j => j.slots[slot].move === 'protect'), `Protect en la ranura ${slot}`);
		assert.ok(out.some(j => j.slots[slot].kind === 'switch'), `cambio en la ranura ${slot}`);
	}
	assert.strictEqual(out[4], all[0], 'después de las obligatorias, las mejores en su orden');
});

test('sin Protect ni banquillo, se queda con las de siempre', { skip: !S }, () => {
	const all = [J(mv('a'), mv('b'), 3), J(mv('a'), mv('c'), 2), J(mv('d'), mv('b'), 1)];
	assert.deepStrictEqual(S.coverJoints(all.slice(0, 2), all, 2), all.slice(0, 2));
});
