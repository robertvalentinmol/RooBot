'use strict';
/**
 * v74 · Ajustar SP al meta.
 *
 * Para cada Pokémon del equipo busca el reparto de SP (66 en total, 32 por stat) que cumple más objetivos frente a los
 * sets más usados de la regulación, cada uno pesado por su % de uso:
 *   - vel: ser más rápido que él (sólo si se alcanza con 32 SP o menos; nada en Pokémon lentos de equipos con Espacio Raro);
 *   - aguanta: cuántas de las 16 tiradas de su mejor ataque aguanta;
 *   - ko1 / ko2: con cuántas de las 16 tiradas de su mejor ataque le hace KO de un golpe o de dos.
 * Cada duelo se monta una vez y se prueban los repartos cambiando sus stats (las tiradas de daño dependen de la defensa
 * o del ataque; la vida sólo decide si se aguanta), así que un equipo tarda pocos segundos.
 */
const { dexFor, normSet, toID, PS } = require('./sim');
const { makeDuel, rollsFor, moveInfo } = require('./damage');

const STATS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
const IVS = { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 };
const TOTAL = 66, MAX = 32;
const K = [...Array(MAX + 1).keys()];
const DUMMY = { species: 'Audino', ability: 'Klutz', moves: ['splash'] };

const ceros = () => ({ hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 });
const evsDe = s => Object.assign(ceros(), s.sp || s.evs || {});

/** stats de un set (forma Mega si lleva su piedra) para cada SP de 0 a 32, con una naturaleza */
function tablaStats(b, species, nature) {
	const t = {};
	for (const st of STATS) t[st] = [];
	for (const k of K) {
		const v = b.spreadModify(species.baseStats, { evs: { hp: k, atk: k, def: k, spa: k, spd: k, spe: k }, ivs: IVS, nature, level: 50 });
		for (const st of STATS) t[st].push(v[st]);
	}
	return t;
}

/** cuántos golpes se cuentan: los fijos, o la media redondeada si varía (2–5 → 4, como en la calculadora) */
function golpes(b, att, def, move) {
	const info = moveInfo(b, att, def, move);
	return info.hits[0] === info.hits[1] ? info.hits[1] : Math.round((info.hits[0] + info.hits[1]) / 2);
}

/** las 16 tiradas sumando golpes */
function tiradas(b, att, def, move, spread) {
	const hits = golpes(b, att, def, move);
	let tot = null;
	// las bayas que reducen daño apuntan líneas en el registro en cada tirada: Showdown corta a las 1000 sin enviar
	b.log.length = Math.min(b.log.length, 50);
	b.sentLogPos = b.log.length;
	for (let h = 1; h <= hits; h++) {
		const r = rollsFor(b, att, def, move, { spread, hit: h });
		if (!r) return null;
		tot = tot ? tot.map((x, i) => x + r[i]) : r;
	}
	return tot;
}

const media = r => r ? r.reduce((a, b) => a + b, 0) / r.length : -1;

/** el ataque que más daño hace (de media) con stats fijas de referencia, o el indicado (id) */
function mejorAtaque(b, att, def, moves, id) {
	let best = null;
	for (const m of id ? [id] : moves) {
		const mv = b.dex.moves.get(m);
		if (!mv.exists || mv.category === 'Status') continue;
		const info = moveInfo(b, att, def, mv.id);
		const r = tiradas(b, att, def, mv.id, info.spreadByDefault);
		if (r && (!best || media(r) > best.media)) best = { id: mv.id, name: mv.name, category: mv.category, spread: info.spreadByDefault, media: media(r),
			defStat: mv.overrideDefensiveStat || (mv.category === 'Physical' ? 'def' : 'spd'),
			atkStat: mv.overrideOffensiveStat || (mv.category === 'Physical' ? 'atk' : 'spa'),
			delRival: mv.overrideOffensivePokemon === 'target' };
	}
	return best;
}

function velocidadDe(set, dex, format) {
	const { b, att } = makeDuel(set, DUMMY, { format, atkMega: true, weather: 'none', terrain: 'none' });
	const v = b.spreadModify(att.species.baseStats, { evs: evsDe(normSet(set, dex)), ivs: IVS, nature: normSet(set, dex).nature, level: 50 }).spe;
	return toID(set.item) === 'choicescarf' ? Math.floor(v * 1.5) : v;
}

/** cuánto multiplica una naturaleza una estadística (para reutilizar tablas entre naturalezas que no la cambian) */
function multNat(dex, nature, st) {
	const n = dex.natures.get(nature);
	return n.plus === st ? 1.1 : n.minus === st ? 0.9 : 1;
}

/** los Pokémon con Toxiesfera o Llamasfera pelean ya con su estado (Imagen, Ímpetu Tóxico, Agallas…) */
function estadoDe(set) {
	const it = toID(set.item);
	return it === 'toxicorb' ? 'tox' : it === 'flameorb' ? 'brn' : undefined;
}

/** con la vida entera, Banda Focus y Robustez aguantan un golpe suelto (Rompemoldes se salta Robustez) */
function aguantaSiempre(p, otro, hits) {
	if (hits !== 1) return false;
	if (toID(p.item) === 'focussash') return true;
	return toID(p.ability) === 'sturdy' && !['moldbreaker', 'teravolt', 'turboblaze'].includes(toID(otro.ability));
}

/**
 * Los objetivos de un Pokémon frente al meta, con tablas por SP (índice = SP de 0 a 32).
 * opts.memo (opcional) guarda entre naturalezas los ataques elegidos y las tablas que no dependen de la naturaleza,
 * para que todas se midan con los mismos objetivos (y más rápido).
 */
function objetivosDe(set, objetivos, opts) {
	const { dex, format, sinVel } = opts;
	const memo = opts.memo || new Map();
	const own = normSet(set, dex);
	const scarf = toID(own.item) === 'choicescarf';
	const out = [];
	for (const o of objetivos) {
		if (!o || !o.set) continue;
		let foe;
		try { foe = normSet(o.set, dex); } catch (e) { continue; }
		const peso = +o.pct || 0;
		if (peso <= 0) continue;
		const nombre = o.nombre || foe.species;     // v75: con varias variantes, «Garchomp (Choice Scarf)»
		// velocidad: se guarda la del rival; el umbral depende de la tabla propia (naturaleza)
		if (!sinVel) {
			const kv = `vel|${nombre}`;
			if (!memo.has(kv)) memo.set(kv, velocidadDe(foe, dex, format));
			out.push({ tipo: 'vel', foe: nombre, pct: peso, suya: memo.get(kv), scarf });
		}
		// aguantar: su mejor ataque contra este Pokémon (elegido una vez, sin SP en PS ni defensas)
		{
			const ref = Object.assign({}, own, { evs: Object.assign(evsDe(own), { hp: 0, def: 0, spd: 0 }) });
			const ke = `agMove|${nombre}`;
			const { b, att, def } = makeDuel(foe, ref, { format, atkMega: true, defMega: true, weather: 'auto', terrain: 'auto', atkStatus: estadoDe(foe) });
			const mv = mejorAtaque(b, att, def, foe.moves, memo.get(ke));
			if (mv) {
				memo.set(ke, mv.id);
				const st = mv.defStat;
				const kt = `ag|${nombre}|${st}|${multNat(dex, own.nature, st)}`;
				if (!memo.has(kt)) {
					const siempre = aguantaSiempre(def, att, golpes(b, att, def, mv.id));
					const porDef = [];
					const save = def.storedStats[st];
					for (const k of K) {
						if (siempre) { porDef.push(null); continue; }
						def.storedStats[st] = b.spreadModify(def.species.baseStats, { evs: { [st]: k }, ivs: IVS, nature: own.nature, level: 50 })[st];
						def.hp = def.maxhp;
						porDef.push(tiradas(b, att, def, mv.id, mv.spread));
					}
					def.storedStats[st] = save;
					memo.set(kt, { porDef, siempre });
				}
				const t = memo.get(kt);
				out.push({ tipo: 'aguanta', foe: nombre, pct: peso, move: mv.name, st, porDef: t.porDef, siempre: t.siempre });
			}
		}
		// pegar: el mejor ataque propio contra él (con sus SP reales). Se queda aunque no cambie con los SP:
		// así todas las naturalezas se comparan con la misma lista de objetivos.
		{
			const ref = Object.assign({}, own, { evs: Object.assign(evsDe(own), { atk: MAX, spa: MAX }) });
			const ke = `koMove|${nombre}`;
			const { b, att, def } = makeDuel(ref, foe, { format, atkMega: true, defMega: true, weather: 'auto', terrain: 'auto', atkStatus: estadoDe(own) });
			const mv = mejorAtaque(b, att, def, own.moves, memo.get(ke));
			if (mv) {
				memo.set(ke, mv.id);
				const st = mv.atkStat;
				const kt = `ko|${nombre}|${st}|${mv.delRival ? 'rival' : multNat(dex, own.nature, st)}`;
				if (!memo.has(kt)) {
					const sinKO1 = aguantaSiempre(def, att, golpes(b, att, def, mv.id));
					const save = att.storedStats[st];
					const ko1 = [], ko2 = [];
					let fijo = null;
					for (const k of K) {
						if (!fijo || !mv.delRival) {
							if (!mv.delRival) att.storedStats[st] = b.spreadModify(att.species.baseStats, { evs: { [st]: k }, ivs: IVS, nature: own.nature, level: 50 })[st];
							def.hp = def.maxhp;
							const r = tiradas(b, att, def, mv.id, mv.spread) || [];
							fijo = [sinKO1 ? 0 : r.filter(x => x >= def.maxhp).length, r.filter(x => 2 * x >= def.maxhp).length];
						}
						ko1.push(fijo[0]); ko2.push(fijo[1]);
					}
					att.storedStats[st] = save;
					memo.set(kt, { ko1, ko2 });
				}
				const t = memo.get(kt);
				out.push({ tipo: 'ko', foe: nombre, pct: peso, move: mv.name, st, ko1: t.ko1, ko2: t.ko2 });
			}
		}
	}
	return out;
}

/** Cuánto cumple un reparto: {score, por objetivo} con la tabla de stats de una naturaleza. */
function evaluar(evs, objs, tabla) {
	let score = 0;
	const res = [];
	for (const o of objs) {
		if (o.tipo === 'vel') {
			let v = tabla.spe[evs.spe];
			if (o.scarf) v = Math.floor(v * 1.5);
			const ok = v > o.suya;
			score += ok ? o.pct : 0;
			res.push(ok);
		} else if (o.tipo === 'aguanta') {
			const r = o.porDef[evs[o.st]];
			const hp = tabla.hp[evs.hp];
			const n = o.siempre || !r ? 16 : r.filter(x => x < hp).length;
			score += o.pct * n / 16;
			res.push(n);
		} else {
			const k = evs[o.st];
			score += o.pct * (o.ko1[k] / 16 + 0.5 * o.ko2[k] / 16);
			res.push([o.ko1[k], o.ko2[k]]);
		}
	}
	return { score, res };
}

const distancia = (a, b) => STATS.reduce((s, k) => s + Math.abs((a[k] || 0) - (b[k] || 0)), 0);

/** Busca el mejor reparto para un Pokémon con una naturaleza. */
function buscar(own, objs, tabla, actual, usa) {
	const relevantes = (st, extra) => {
		const c = new Set([0, MAX, Math.min(MAX, actual[st] || 0)].concat(extra));
		return [...c].filter(x => x >= 0 && x <= MAX).sort((a, b) => a - b);
	};
	const velK = [];
	for (const o of objs) if (o.tipo === 'vel') {
		const k = K.find(k => (o.scarf ? Math.floor(tabla.spe[k] * 1.5) : tabla.spe[k]) > o.suya);
		if (k !== undefined) velK.push(k);
	}
	const hayVel = objs.some(o => o.tipo === 'vel');
	const speC = hayVel ? relevantes('spe', velK) : [0];
	const umbrales = st => {
		const u = [];
		for (const o of objs) if (o.tipo === 'ko' && o.st === st) for (let k = 1; k <= MAX; k++) if (o.ko1[k] !== o.ko1[k - 1] || o.ko2[k] !== o.ko2[k - 1]) u.push(k);
		return u;
	};
	const atkC = usa.atk ? relevantes('atk', umbrales('atk')) : [0];
	const spaC = usa.spa ? relevantes('spa', umbrales('spa')) : [0];
	let best = null;
	for (const spe of speC) for (const atk of atkC) for (const spa of spaC) {
		const R = TOTAL - spe - atk - spa;
		if (R < 0) continue;
		for (let hp = 0; hp <= Math.min(MAX, R); hp++) for (let def = 0; def <= Math.min(MAX, R - hp); def++) {
			const spd = Math.min(MAX, R - hp - def);
			const evs = { hp, atk, def, spa, spd, spe };
			const { score } = evaluar(evs, objs, tabla);
			const d = distancia(evs, actual);
			if (!best || score > best.score + 1e-9 || (Math.abs(score - best.score) <= 1e-9 && (d < best.d || (d === best.d && hp > best.evs.hp)))) best = { evs, score, d };
		}
	}
	return best;
}

const NAT_FIS = ['Adamant', 'Jolly'], NAT_ESP = ['Modest', 'Timid'], NAT_TR = { atk: 'Brave', spa: 'Quiet' };

function optimizar(req) {
	const format = req.format;
	const dex = dexFor(format);
	const team = (req.team || []).map(s => normSet(s, dex));
	const conTR = team.some(s => s.moves.includes('trickroom'));
	const out = [];
	const solo = Array.isArray(req.solo) ? new Set(req.solo) : null;    // v74: varios procesos, unos Pokémon cada uno
	for (const [idx, set] of team.entries()) {
		if (solo && !solo.has(idx)) continue;
		const memo = new Map();
		const { b, att } = makeDuel(set, DUMMY, { format, atkMega: true, weather: 'none', terrain: 'none' });
		const species = att.species;
		const lento = conTR && dex.species.get(set.species).baseStats.spe <= 60;
		const usa = { atk: false, spa: false };
		for (const m of set.moves) { const mv = dex.moves.get(m); if (mv.category === 'Physical') usa.atk = true; if (mv.category === 'Special') usa.spa = true; }
		const actual = evsDe(set);
		// naturalezas a probar
		const nats = [set.nature];
		if (req.naturaleza) {
			if (lento) { if (usa.atk) nats.push(NAT_TR.atk); if (usa.spa) nats.push(NAT_TR.spa); }
			else { if (usa.atk && !usa.spa) nats.push(...NAT_FIS); if (usa.spa && !usa.atk) nats.push(...NAT_ESP); }
		}
		let elegido = null, objsElegidos = null, tablaElegida = null;
		let objsActual = null, tablaActual = null;
		for (const nature of [...new Set(nats)]) {
			const s2 = Object.assign({}, set, { nature });
			const objs = objetivosDe(s2, req.objetivos || [], { dex, format, sinVel: lento, memo });
			const tabla = tablaStats(b, species, nature);
			if (nature === set.nature) { objsActual = objs; tablaActual = tabla; }
			const r = buscar(s2, objs, tabla, actual, usa);
			if (r && (!elegido || r.score > elegido.score + 1e-9)) { elegido = Object.assign(r, { nature }); objsElegidos = objs; tablaElegida = tabla; }
		}
		const ev0 = evaluar(actual, objsActual, tablaActual);
		const pesos = objsActual.reduce((a, o) => a + o.pct, 0);
		const igual = !elegido || elegido.score <= ev0.score + 0.005 * pesos;
		const propuesto = igual ? { evs: actual, nature: set.nature } : { evs: elegido.evs, nature: elegido.nature };
		// razones: objetivos que cambian (comparados con los objetivos de la naturaleza propuesta)
		const objsP = igual ? objsActual : objsElegidos, tablaP = igual ? tablaActual : tablaElegida;
		// lo de ahora se mide con los objetivos de su propia naturaleza (los dos listados se emparejan por tipo y rival)
		const evP = evaluar(propuesto.evs, objsP, tablaP);
		const clave = o => `${o.tipo}:${o.foe}`;
		const resA = new Map(objsActual.map((o, i) => [clave(o), ev0.res[i]]));
		const razones = [];
		objsP.forEach((o, i) => {
			if (!resA.has(clave(o))) return;
			const a = resA.get(clave(o)), p = evP.res[i];
			if (o.tipo === 'vel' && a !== p) razones.push({ tipo: 'vel', foe: o.foe, pct: o.pct, antes: a, despues: p, gana: p, peso: o.pct });
			else if (o.tipo === 'aguanta' && a !== p) razones.push({ tipo: 'aguanta', foe: o.foe, pct: o.pct, move: o.move, antes: a, despues: p, gana: p > a, peso: o.pct * Math.abs(p - a) / 16 });
			else if (o.tipo === 'ko') {
				const [a1, a2] = a, [p1, p2] = p;
				if (a1 !== p1) razones.push({ tipo: 'ko1', foe: o.foe, pct: o.pct, move: o.move, antes: a1, despues: p1, gana: p1 > a1, peso: o.pct * Math.abs(p1 - a1) / 16 });
				else if (a2 !== p2) razones.push({ tipo: 'ko2', foe: o.foe, pct: o.pct, move: o.move, antes: a2, despues: p2, gana: p2 > a2, peso: 0.5 * o.pct * Math.abs(p2 - a2) / 16 });
			}
		});
		out.push({
			i: idx, species: set.species,
			actual: { evs: actual, nature: set.nature },
			propuesto, igual,
			puntos: { actual: Math.round(ev0.score * 10) / 10, propuesto: Math.round((igual ? ev0.score : elegido.score) * 10) / 10 },
			razones: elegirRazones(razones),
		});
	}
	return { mons: out };
}

/** Hasta 4 porqués: lo que más pierde (hasta 2) y lo que más gana, para que las pérdidas no queden escondidas. */
function elegirRazones(lista) {
	const orden = (x, y) => y.peso - x.peso;
	const pierde = lista.filter(r => !r.gana).sort(orden).slice(0, 2);
	const gana = lista.filter(r => r.gana).sort(orden).slice(0, 4 - pierde.length);
	return gana.concat(pierde).map(({ peso, ...r }) => r);  // eslint-disable-line no-unused-vars
}

/** Cambia SP (y naturaleza) de los Pokémon indicados y devuelve el texto de Showdown. */
function aplicar(req) {
	const sets = PS.Teams.import(req.text) || [];
	for (const c of req.cambios || []) {
		const s = sets[c.i];
		if (!s) continue;
		s.evs = Object.assign(ceros(), c.evs || {});
		if (c.nature) s.nature = c.nature;
	}
	return { text: PS.Teams.export(sets) };
}

module.exports = { optimizar, aplicar, elegirRazones, objetivosDe };
