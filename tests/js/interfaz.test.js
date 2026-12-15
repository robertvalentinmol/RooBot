// Comprobaciones de la interfaz sin navegador: que index.html esté bien cerrado, que los ids y las rutas
// que usa el JS existan, y que los archivos de web/js no se pisen entre sí (se cargan como scripts normales).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const R = path.resolve(__dirname, '..', '..');
const WEB = path.join(R, 'web');
const html = fs.readFileSync(path.join(WEB, 'index.html'), 'utf8');
const scripts = [...html.matchAll(/<script src="\/([^"]+)"><\/script>/g)].map(m => m[1]);
const js = Object.fromEntries(scripts.map(s => [s, fs.readFileSync(path.join(WEB, s), 'utf8')]));
const allJs = Object.values(js).join('\n');
const py = fs.readFileSync(path.join(R, 'vgclab', 'app.py'), 'utf8');

test('index.html: cada etiqueta se cierra donde toca', () => {
	const VOID = new Set(['img', 'input', 'br', 'meta', 'link', 'source', 'hr', 'col', 'wbr', 'area', 'base', 'embed', 'track']);
	const sinScripts = html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<!--[\s\S]*?-->/g, '');
	const pila = [];
	for (const m of sinScripts.matchAll(/<(\/?)([a-zA-Z][\w-]*)([^>]*)>/g)) {
		const [, cierre, tag0, resto] = m, tag = tag0.toLowerCase();
		if (VOID.has(tag) || resto.trim().endsWith('/') || tag === '!doctype') continue;
		if (!cierre) { pila.push(tag); continue; }
		assert.strictEqual(pila.pop(), tag, `</${tag}> cierra otra etiqueta (cerca de: ${sinScripts.slice(Math.max(0, m.index - 80), m.index).replace(/\s+/g, ' ')})`);
	}
	assert.deepStrictEqual(pila, [], 'etiquetas sin cerrar');
});

test('los scripts de index.html existen', () => {
	assert.ok(scripts.length >= 2);
	for (const s of scripts) assert.ok(fs.existsSync(path.join(WEB, s)), s);
});

test('los archivos de web/js no declaran dos veces lo mismo', () => {
	const visto = new Map();
	for (const [f, src] of Object.entries(js)) {
		for (const m of src.matchAll(/^(?:async\s+)?(?:function\s+([\w$]+)|(?:const|let|var)\s+([\w$]+))/gm)) {
			const n = m[1] || m[2];
			assert.ok(!visto.has(n) || visto.get(n) === f, `«${n}» está en ${visto.get(n)} y en ${f}`);
			visto.set(n, f);
		}
	}
});

test('los ids que busca el JS existen (en index.html o creados por el propio JS)', () => {
	const ids = new Set([...html.matchAll(/\bid="([\w-]+)"/g)].map(m => m[1]));
	for (const m of allJs.matchAll(/\bid="([\w-]+)"/g)) ids.add(m[1]);
	for (const m of allJs.matchAll(/\.id\s*=\s*'([\w-]+)'/g)) ids.add(m[1]);
	const pedidos = new Set([...allJs.matchAll(/\$\('#([\w-]+)'\)/g), ...allJs.matchAll(/getElementById\('([\w-]+)'\)/g)].map(m => m[1]));
	const faltan = [...pedidos].filter(i => !ids.has(i));
	assert.deepStrictEqual(faltan, [], 'ids que no existen');
});

test('las rutas /api que llama el JS existen en el servidor', () => {
	const rutas = new Set([...allJs.matchAll(/api\(['`]\/api\/([\w/]+)/g)].map(m => '/api/' + m[1]));
	const faltan = [...rutas].filter(r => !py.includes(`"${r}"`));
	assert.deepStrictEqual(faltan, [], 'rutas que el servidor no conoce');
});

test('v74: ajustar SP — el panel está cargado y los porqués se leen bien', () => {
	assert.ok(scripts.includes('js/13-sp.js'), 'falta <script src="/js/13-sp.js">');
	const vm = require('vm');
	const ctx = {};
	vm.createContext(ctx);
	vm.runInContext(js['js/13-sp.js'] + '\n;this.abrirSP = abrirSP; this.textoRazon = textoRazon; this.cabeceraSP = cabeceraSP;', ctx);
	assert.equal(ctx.cabeceraSP(30), 'Contra los 30 Pokémon que salen en al menos el 5 % de los equipos');
	assert.equal(ctx.cabeceraSP(0), 'No hay equipos de la regulación descargados: no hay contra qué ajustar (Ajustes → Mantenimiento → 2)');
	assert.equal(typeof ctx.abrirSP, 'function');
	assert.equal(ctx.textoRazon({ tipo: 'vel', foe: 'Garchomp', pct: 31, gana: true }), 'Más rápido que Garchomp (31 % de los equipos)');
	assert.equal(ctx.textoRazon({ tipo: 'vel', foe: 'Garchomp (Choice Scarf)', pct: 18.2, gana: true }), 'Más rápido que Garchomp (Choice Scarf) (18 % de los equipos)');
	assert.equal(ctx.textoRazon({ tipo: 'vel', foe: 'Garchomp', pct: 31, gana: false }), 'Ya no es más rápido que Garchomp (31 % de los equipos)');
	assert.equal(ctx.textoRazon({ tipo: 'aguanta', foe: 'Charizard-Y', move: 'Draco Meteor', despues: 15, antes: 9, gana: true }),
		'Aguanta Draco Meteor de Charizard-Y 15 de 16 veces (antes 9)');
	assert.equal(ctx.textoRazon({ tipo: 'ko2', foe: 'Primarina', despues: 16, antes: 9, gana: true }), 'KO en 2 golpes a Primarina siempre (antes 9 de 16)');
	assert.equal(ctx.textoRazon({ tipo: 'ko1', foe: 'Heatran', despues: 4, antes: 8, gana: false }), 'KO de un golpe a Heatran 4 de 16 veces (antes 8)');
	assert.ok(py.includes('"/api/sp/proponer"') && py.includes('"/api/sp/aplicar"'));
});

test('v75: «Cuidado con» dice con qué set y el detalle usa ese set', () => {
	const f = js['js/09-ficha.js'];
	assert.match(f, /a\.variante/);
	assert.match(f, /item: [^,}]*variante/);
});
