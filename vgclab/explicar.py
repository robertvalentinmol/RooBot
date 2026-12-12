"""Textos que explican una decisión de los ejercicios (por qué era buena o qué se perdía).

Todo sale de datos del simulador: la matriz de la búsqueda (cómo le va a cada jugada nuestra
contra cada respuesta del rival) y simulaciones del turno con tu jugada y con la mejor.
Las cadenas usan **negrita** al estilo Markdown; la interfaz la convierte en HTML.
"""
from __future__ import annotations

import math
import re
from typing import Any, Dict, List, Optional

PROTECT = {"Protect", "Detect", "Spiky Shield", "King's Shield", "Baneful Bunker", "Silk Trap",
           "Burning Bulwark", "Obstruct", "Max Guard"}
_SLOT_RE = re.compile(r"^(?P<mon>.*?): (?P<move>.*?)(?: → (?P<target>.*?))?(?P<mega> \(Mega\))?$")


def pct(x: float) -> str:
    return f"{round(100 * x)} %"


def parse_slot(label: str) -> Dict[str, Any]:
    label = label.strip()
    if label in ("pass", "—", "default", ""):
        return {"kind": "pass"}
    if " ⇄ " in label:
        a, b = label.split(" ⇄ ", 1)
        return {"kind": "switch", "mon": a, "to": b}
    m = _SLOT_RE.match(label)
    if not m:
        return {"kind": "other", "label": label}
    return {"kind": "move", "mon": m["mon"], "move": m["move"], "target": m["target"], "mega": bool(m["mega"])}


def split_joint(label: str) -> List[Dict[str, Any]]:
    parts = label.split(" | ")
    return [parse_slot(p) for p in parts] + [{"kind": "pass"}] * (2 - len(parts))


def _mon(out: Dict[str, Any], side: int, name: str) -> Optional[Dict[str, Any]]:
    for m in out["mons"][side]:
        if m and (m["name"] == name or m["name"].startswith(name) or name.startswith(m["name"].split("-")[0])):
            return m
    return None


def _slot_reason(a: Dict[str, Any], b: Dict[str, Any], om: Dict[str, Any], ob: Dict[str, Any]) -> Optional[str]:
    """Una frase sobre la diferencia en una ranura entre tu jugada (a) y la mejor (b)."""
    mon = a.get("mon") or b.get("mon") or "tu Pokémon"
    if a == b:
        return None
    if a["kind"] == "move" and b["kind"] == "move":
        if a["move"] == b["move"] and a["target"] == b["target"] and a["mega"] != b["mega"]:
            if b["mega"]:
                return (f"**{mon}** debía **megaevolucionar** ya: la Mega mejora sus estadísticas (y a menudo su habilidad) "
                        f"desde este mismo turno; guardarla es regalar un turno de ventaja.")
            return (f"Megaevolucionar a **{mon}** ahora no era lo mejor: sólo hay una Mega por combate y aquí "
                    f"compensa reservarla.")
        a_prot, b_prot = a["move"] in PROTECT, b["move"] in PROTECT
        if b_prot and not a_prot:
            m_a, m_b = _mon(om, 0, mon), _mon(ob, 0, mon)
            extra = ""
            if m_a and m_b and abs(m_a["ko"] - m_b["ko"]) >= 0.1:
                extra = f" Con tu jugada cae KO el **{pct(m_a['ko'])}** de las veces; protegiéndose, el {pct(m_b['ko'])}."
            elif m_a and m_b and m_b["end"] - m_a["end"] >= 0.1:
                extra = f" Con tu jugada acaba de media al **{pct(m_a['end'])}**; protegiéndose, al {pct(m_b['end'])}."
            return f"Lo mejor era **proteger a {mon}** ({b['move']}): el rival tiene motivos para ir a por él.{extra}"
        if a_prot and not b_prot:
            m_b = _mon(ob, 0, mon)
            extra = f" Sin protegerse sólo cae el {pct(m_b['ko'])} de las veces." if m_b else ""
            tgt = f" sobre {b['target']}" if b.get("target") else ""
            return (f"Proteger a **{mon}** no hacía falta: era mejor aprovechar el turno con **{b['move']}**{tgt}.{extra}")
        if a["move"] == b["move"] and a["target"] != b["target"]:
            ta, tb = _mon(om, 1, a["target"] or ""), _mon(ob, 1, b["target"] or "")
            extra = ""
            if ta and tb:
                extra = (f" Con tu jugada {a['target']} acaba de media al {pct(ta['end'])}; con la mejor, "
                         f"{b['target']} acaba al {pct(tb['end'])} (KO el {pct(tb['ko'])}).")
            return f"Con **{mon}**, mejor apuntar **{b['move']}** a **{b['target']}** que a {a['target']}.{extra}"
        tgt = f" → {b['target']}" if b.get("target") else ""
        mega = " (con Mega)" if b["mega"] and not a["mega"] else ""
        return f"Con **{mon}**, **{b['move']}{tgt}**{mega} rendía más que {a['move']}."
    if b["kind"] == "switch" and a["kind"] != "switch":
        m_a = _mon(om, 0, b["mon"])
        extra = f" Quedándose, cae KO el **{pct(m_a['ko'])}** de las veces." if m_a else ""
        return f"Lo mejor era **cambiar a {b['mon']} por {b['to']}**.{extra}"
    if a["kind"] == "switch" and b["kind"] != "switch":
        what = f"**{b['move']}**" if b.get("move") else "actuar"
        return f"Cambiar a **{a['mon']}** no compensaba: pierdes el turno; era mejor {what}."
    if a["kind"] == "switch" and b["kind"] == "switch":
        return f"Si cambias a {a['mon']}, mejor por **{b['to']}** que por {a['to']}."
    return None


def _outcome_diffs(om: Dict[str, Any], ob: Dict[str, Any]) -> List[str]:
    """Diferencias grandes de resultado (PS y KO) entre tu jugada y la mejor."""
    rows = []
    for side, who in ((0, "tu"), (1, "su")):
        for a, b in zip(om["mons"][side], ob["mons"][side]):
            if not a or not b or a["start"] <= 0:
                continue
            dko = b["ko"] - a["ko"]
            dend = b["end"] - a["end"]
            weight = abs(dko) * 1.5 + abs(dend)
            if abs(dko) >= 0.2:
                if side == 0:
                    txt = (f"{who.capitalize()} **{a['name']}** cae KO el **{pct(a['ko'])}** de las veces con tu jugada "
                           f"(con la mejor, el {pct(b['ko'])}).")
                else:
                    txt = (f"{who.capitalize()} **{a['name']}** cae KO el **{pct(a['ko'])}** de las veces con tu jugada "
                           f"(con la mejor, el {pct(b['ko'])}).")
            elif abs(dend) >= 0.15:
                txt = (f"{who.capitalize()} **{a['name']}** acaba de media al **{pct(a['end'])}** con tu jugada "
                       f"(con la mejor, al {pct(b['end'])}).")
            else:
                continue
            good_for_me = (dko < 0 or dend > 0) if side == 0 else (dko > 0 or dend < 0)
            rows.append((weight, good_for_me, txt))
    rows.sort(key=lambda r: -r[0])
    return [r[2] for r in rows[:3]]


def _wasted(om: Dict[str, Any], ob: Dict[str, Any]) -> List[str]:
    out = []
    for sid in ("p1a", "p1b"):
        a, b = om["slots"].get(sid), ob["slots"].get(sid)
        if not a:
            continue
        bb = b or {}
        name = a["name"]
        mv = max(a["moves"], key=a["moves"].get) if a["moves"] else "su ataque"
        checks = [
            ("blocked", f"El **{mv}** de {name} choca contra una **protección** del rival el {{p}} de las veces."),
            ("terrain", f"El **{mv}** de {name} lo bloquea el **Campo Psíquico** el {{p}} de las veces: los Pokémon en el suelo son inmunes a los movimientos con prioridad."),
            ("shield", f"El **{mv}** de {name} lo bloquea **{a.get('shieldName', 'una habilidad')}** el {{p}} de las veces (anula los movimientos con prioridad)."),
            ("immune", f"El **{mv}** de {name} **no afecta** al objetivo el {{p}} de las veces."),
            ("fail", f"El **{mv}** de {name} **falla o se queda sin objetivo** el {{p}} de las veces."),
            ("faintedBefore", f"**{name} cae antes de moverse** el {{p}} de las veces (el rival es más rápido o tiene prioridad)."),
            ("cant", f"**{name} no puede moverse** el {{p}} de las veces."),
        ]
        if mv in ("Fake Out", "First Impression", "Mat Block"):
            checks = [("fail", f"El **{mv}** de {name} falla el {{p}} de las veces: **sólo funciona el primer turno** tras entrar al campo.")] + \
                     [c for c in checks if c[0] != "fail"]
        for key, txt in checks:
            if a.get(key, 0) >= 0.25 and a.get(key, 0) - bb.get(key, 0) >= 0.15:
                out.append(txt.format(p=pct(a[key])))
    return out


def explain_position(res: Dict[str, Any], q: List[float], mine: int, best: int,
                     out_mine: Dict[str, Any], out_best: Optional[Dict[str, Any]]) -> List[str]:
    ours, theirs, M, row, col = res["ours"], res["theirs"], res["matrix"], res["row"], res["col"]
    loss = max(0.0, q[best] - q[mine])
    lines: List[str] = []
    mix = sorted((i for i in range(len(row)) if row[i] >= 0.12), key=lambda i: -row[i])
    if mine == best or loss < 0.03 or row[mine] >= 0.10:
        lines.append("Tu jugada está entre las mejores contra lo que es probable que haga el rival.")
        if len(mix) > 1:
            others = [f"«{ours[i]['label']}» ({pct(row[i])})" for i in mix if i != mine][:2]
            if others:
                lines.append("La estrategia óptima aquí **mezcla** jugadas para no ser predecible; también juega " +
                             " y ".join(others) + ".")
        # por qué funciona: lo más destacado del resultado de tu jugada
        hits = []
        for m in out_mine["mons"][1]:
            if m and m["start"] > 0 and (m["ko"] >= 0.3 or m["start"] - m["end"] >= 0.35):
                hits.append(f"{m['name']} (KO el {pct(m['ko'])})" if m["ko"] >= 0.3 else f"{m['name']} (le quitas ~{pct(m['start'] - m['end'])})")
        if hits:
            lines.append("Presionas a " + ", ".join(hits[:2]) + ".")
        safe = [m["name"] for m in out_mine["mons"][0] if m and m["active"] and m["ko"] < 0.15 and m["start"] > 0]
        if safe:
            lines.append(("Y mantienes" if hits else "Mantienes") + " a salvo a " + " y ".join(safe) + " casi siempre.")
        return lines
    a_slots, b_slots = split_joint(ours[mine]["label"]), split_joint(ours[best]["label"])
    ob = out_best or out_mine
    for a, b in zip(a_slots, b_slots):
        r = _slot_reason(a, b, out_mine, ob)
        if r:
            lines.append(r)
    if out_best:
        lines += _wasted(out_mine, out_best)
        lines += _outcome_diffs(out_mine, out_best)
    # la respuesta del rival que más castiga tu jugada
    cand = [j for j in range(len(col)) if col[j] >= 0.05]
    if cand:
        j = max(cand, key=lambda j: M[best][j] - M[mine][j])
        if M[best][j] - M[mine][j] >= 0.1:
            lines.append(f"Lo que más castiga tu jugada: que el rival haga «{jugada_corta(theirs[j]['label'])}» "
                         f"(lo hace el {pct(col[j])} de las veces).")
    return lines


def explain_endgame(ours, q, la, mine: int, best1: int, best: int, lines_: Dict[str, Any]) -> List[str]:
    """Final calculado hasta el último turno."""
    q2 = la["q2"]
    win = lambda i: max(0.0, min(1.0, (q2[i] + 1) / 2))
    lab = lambda i: ours[i]["label"]
    out: List[str] = []
    vals = [win(i) for i in q2]
    if min(vals) >= 0.95:
        out.append(f"**Final ganado**: calculado hasta el último turno, ganas con cualquiera de las jugadas razonables "
                   f"(tu jugada gana el {pct(win(mine))}). Aquí lo importante es no regalar nada.")
    elif max(vals) <= 0.05:
        out.append(f"**Final perdido** salvo error del rival: ninguna jugada razonable gana más del {pct(max(vals))}. "
                   "Busca la que le obligue a acertar más veces.")
    elif mine == best or win(best) - win(mine) < 0.04:
        out.append(f"Final calculado hasta el último turno: tu jugada es de las que más gana (**{pct(win(mine))}** de las veces).")
    else:
        out.append(f"Final calculado hasta el último turno: con tu jugada ganas el **{pct(win(mine))}** de las veces; "
                   f"con «{lab(best)}», el **{pct(win(best))}**.")
    if best != best1 and win(best) - win(best1) >= 0.05:
        out.append(f"Mirando un solo turno parecía mejor «{lab(best1)}», pero jugando hasta el final gana más «{lab(best)}».")

    def fmt(line):
        steps = []
        for t in line.get("turns", []):
            ko = ""
            if t.get("kos"):
                ko = " → KO a " + ", ".join(("tu " if k.startswith("p1") else "su ") + k.split(": ", 1)[-1] for k in t["kos"])
            steps.append(f"T{t['turn']}: {t['ours']} / él: {t['theirs']}{ko}")
        res = "ganas" if line.get("won") is True else ("pierdes" if line.get("won") is False else "sin terminar")
        return " · ".join(steps) + f" ⇒ **{res}**"
    if lines_.get("best"):
        out.append("Una partida de ejemplo con la mejor (si el rival responde lo más probable): " + fmt(lines_["best"]))
    if lines_.get("mine"):
        out.append("Una de ejemplo con la tuya (es sólo una de muchas): " + fmt(lines_["mine"]))
    return out


def explain_preview(setup: Dict[str, Any], vals: Dict[str, Dict[str, float]], scores: Dict[str, float],
                    mine: str, best: str, severe: Dict[str, float]) -> List[str]:
    O, Th = setup["ours"], setup["theirs"]
    T = setup["table"]
    R = setup["rivalLeads"]
    names = lambda key: " + ".join(O[int(i)]["name"] for i in key.split("-"))
    rnames = lambda pair: " + ".join(Th[i]["name"] for i in pair)
    mp = [int(i) for i in mine.split("-")]
    bp = [int(i) for i in best.split("-")]
    lines: List[str] = []
    if mine == best or scores[best] - scores[mine] < 0.03:
        lines.append(f"**{names(mine)}** es de los mejores leads contra lo que suele sacar este rival.")
    else:
        lines.append(f"El mejor lead era **{names(best)}** ({scores[best]:+.2f}); el tuyo, {names(mine)}, se queda en "
                     f"**{scores[mine]:+.2f}**.")
    # debilidades: golpes graves que recibes de sus leads probables
    lines.append(f"Golpes graves (≥ 50 % de PS de un solo ataque) que recibe tu lead de sus leads probables: "
                 f"**{severe[mine]:.1f}** de media" + ("" if mine == best else f"; con {names(best)}, {severe[best]:.1f}") + ".")
    threats = []
    for r in R:
        for f in r["pair"]:
            for m in mp:
                fr = T["thr"][m][f]
                if fr >= 0.5:
                    threats.append((r["p"] * fr, f"Su **{Th[f]['name']}** le quita ~{pct(min(fr, 1))} a tu {O[m]['name']}"
                                    + (f" con {T['tmoves'][m][f]}" if T.get("tmoves") and T["tmoves"][m][f] else "") + "."))
    seen = set()
    for _, t in sorted(threats, key=lambda x: -x[0]):
        if t not in seen:
            seen.add(t)
            lines.append(t)
        if len(seen) >= 3:
            break
    # Fake Out / prioridad que no funcionarán contra sus leads probables
    fo_users = [O[m]["name"] for m in mp if O[m].get("fakeout")]
    if fo_users:
        for r in R:
            blockers = [Th[f] for f in r["pair"] if Th[f].get("blocksPriority")]
            if blockers and r["p"] >= 0.1:
                bl = blockers[0]
                lines.append(f"Ojo: contra **{rnames(r['pair'])}** ({pct(r['p'])}), el Fake Out de {' y '.join(fo_users)} "
                             f"no funciona contra sus Pokémon en el suelo por **{bl['blocksPriority']}** de {bl['name']}.")
                break
    # huecos ofensivos
    blind = []
    for r in R:
        for f in r["pair"]:
            best_hit = max(T["off"][m][f] for m in mp)
            if best_hit < 0.4 and Th[f]["name"] not in blind:
                blind.append(Th[f]["name"])
    if blind:
        lines.append("A tu lead le cuesta dañar a " + ", ".join(f"**{n}**" for n in blind[:3]) +
                     " (ningún ataque de tus leads le quita más del 40 %).")
    # velocidad contra el lead más probable
    top = R[0]
    slow = [O[m]["name"] for m in mp if all(T["spd"][m][f] < 0 for f in top["pair"])]
    if slow:
        lines.append(f"Contra {rnames(top['pair'])} (su lead más probable), " + " y ".join(slow) +
                     (" es más lento que ambos." if len(slow) == 1 else " son más lentos que ambos.") +
                     ("" if any(t for t in top["tags"] if "Viento" in t or "Espacio" in t) else ""))
    # dónde se pierde más
    if mine != best:
        worst = max(R, key=lambda r: vals[best][_k(r['pair'])] - vals[mine][_k(r['pair'])])
        d = vals[best][_k(worst["pair"])] - vals[mine][_k(worst["pair"])]
        if d > 0.05:
            lines.append(f"Donde más pierdes es contra **{rnames(worst['pair'])}** ({pct(worst['p'])} de las veces): "
                         f"tu lead queda en {vals[mine][_k(worst['pair'])]:+.2f} y el mejor en {vals[best][_k(worst['pair'])]:+.2f}.")
    tags_m = next((p["tags"] for p in setup["myPairs"] if _k(p["pair"]) == mine), [])
    tags_b = next((p["tags"] for p in setup["myPairs"] if _k(p["pair"]) == best), [])
    if tags_m:
        lines.append("Sinergia de tu lead: " + "; ".join(tags_m[:2]) + ".")
    elif mine != best:
        lines.append("Tu lead no tiene una sinergia clara (Fake Out, control de velocidad, clima…)." +
                     (f" El mejor sí: {'; '.join(tags_b[:2])}." if tags_b else ""))
    order = next((p["order"] for p in setup["myPairs"] if _k(p["pair"]) == mine), None)
    if order:
        lines.append("Con ese lead, lo lógico atrás es " + " y ".join(O[i]["name"] for i in order[2:]) + ".")
    return lines


def _k(pair) -> str:
    return "-".join(str(i) for i in sorted(pair))


def _turn_summary(det: Dict[str, Any], O, Th, mine_pair, foe_pair) -> str:
    """'su A acaba al 25 % (KO 60 %), su B al 70 %; tus X y Y al 90 % y 100 %'"""
    if not det or not det.get("ok"):
        return ""
    mons = det["out"]["mons"]
    parts_foe, parts_me = [], []
    for m in mons[1]:
        if m and m["active"]:
            parts_foe.append(f"su {m['name']} " + (f"cae KO el **{pct(m['ko'])}**" if m["ko"] >= 0.2 else f"acaba al {pct(m['end'])}"))
    for m in mons[0]:
        if m and m["active"]:
            parts_me.append(f"tu {m['name']} " + (f"cae KO el **{pct(m['ko'])}**" if m["ko"] >= 0.2 else f"acaba al {pct(m['end'])}"))
    return "; ".join(parts_foe + parts_me)


def explain_best(setup: Dict[str, Any], scores: Dict[str, float], severe: Dict[str, float],
                 mine: str, best: str, det_best: Optional[Dict[str, Any]], det_mine: Optional[Dict[str, Any]]) -> List[str]:
    """Por qué el mejor lead es el mejor (comparado con el tuyo)."""
    O, Th, T, R = setup["ours"], setup["theirs"], setup["table"], setup["rivalLeads"]
    bp = [int(i) for i in best.split("-")]
    mp = [int(i) for i in mine.split("-")]
    names = lambda pair: " + ".join(O[i]["name"] for i in pair)
    rnames = lambda pair: " + ".join(Th[i]["name"] for i in pair)
    top = R[0]
    lines: List[str] = []
    factors: List[str] = []
    turn: List[str] = []

    def offense(pair):
        return sum(r["p"] * sum(1 for f in r["pair"] for m in pair if T["off"][m][f] >= 0.5) for r in R)

    def fast(pair, foes):
        return sum(1 for m in pair for f in foes if T["spd"][m][f] > 0)

    same = mine == best
    if same:
        lines.append(f"Tu lead **{names(bp)}** es el mejor del ranking ({scores[best]:+.2f}). Esto es lo que lo hace bueno:")
    else:
        lines.append(f"**{names(bp)}** saca **{scores[best]:+.2f}** de media frente al {scores[mine]:+.2f} de tu lead. Así se nota en el primer turno:")
    # presión ofensiva
    ob, om = offense(bp), offense(mp)
    hits = []
    for r in R:
        for f in r["pair"]:
            m = max(bp, key=lambda i: T["off"][i][f])
            fr = T["off"][m][f]
            if fr >= 0.5:
                hits.append((r["p"] * fr, f"tu {O[m]['name']} le quita ~{pct(min(fr, 1))} a su {Th[f]['name']}"
                             + (f" con {T['moves'][m][f]}" if T.get("moves") and T["moves"][m][f] else "")))
    uniq = []
    for _, t in sorted(hits, key=lambda x: -x[0]):
        if t not in uniq:
            uniq.append(t)
    ejemplos = (" Por ejemplo, " + "; ".join(uniq[:2]) + ".") if uniq else ""
    if same:
        if uniq:
            factors.append(f"**Presión**: hace {ob:.1f} golpes graves de media a sus leads probables.{ejemplos}")
    elif ob > om + 0.05:
        factors.append(f"**Presiona más**: hace {ob:.1f} golpes graves de media a sus leads probables (tu lead: {om:.1f}).{ejemplos}")
    elif ob < om - 0.05:
        factors.append(f"Hace menos golpes graves que tu lead ({ob:.1f} frente a {om:.1f}): su ventaja no está en pegar más fuerte, sino en lo demás.{ejemplos}")
    elif uniq:
        factors.append(f"Presión parecida a la de tu lead ({ob:.1f} golpes graves).{ejemplos}")
    # aguante
    if not same:
        if severe[best] < severe[mine] - 0.05:
            factors.append(f"**Recibe menos golpes graves**: {severe[best]:.1f} de media frente a {severe[mine]:.1f} de tu lead.")
        elif severe[best] > severe[mine] + 0.05:
            factors.append(f"Recibe algo más de daño ({severe[best]:.1f} golpes graves frente a {severe[mine]:.1f}); aun así compensa por lo demás.")
        # amenazas suyas que tu lead sufre y el mejor no
        seen = set()
        for r in R:
            for f in r["pair"]:
                hm = max(T["thr"][m][f] for m in mp)
                hb = max(T["thr"][m][f] for m in bp)
                if hm >= 0.5 and hb < 0.45 and f not in seen:
                    seen.add(f)
                    factors.append(f"**Aguanta a su {Th[f]['name']}**: lo más fuerte que le hace a {names(bp)} es ~{pct(hb)}; a tu lead, ~{pct(min(hm, 1))}.")
                if len(seen) >= 2:
                    break
    # velocidad contra su lead más probable
    fb, fm = fast(bp, top["pair"]), fast(mp, top["pair"])
    if same or fb != fm:
        factors.append(f"**Velocidad** contra {rnames(top['pair'])} (su lead más probable): se mueve antes en {fb} de 4 cruces"
                     + ("" if same else f" (tu lead, en {fm})") + ".")
    # sinergia
    tags_b = next((p["tags"] for p in setup["myPairs"] if "-".join(map(str, sorted(p["pair"]))) == best), [])
    if tags_b:
        factors.append("**Sinergia**: " + "; ".join(tags_b[:2]) + ".")
    # plan del turno 1 y resultado típico
    if det_best and det_best.get("ok"):
        mix = ""
        if det_best["mix"]:
            mix = " (a veces también " + " / ".join(f"«{m['label']}» {pct(m['p'])}" for m in det_best["mix"][:1]) + ")"
        turn.append(f"**Plan del turno 1** contra {rnames(top['pair'])}: «{det_best['plan']}»{mix}.")
        if det_best["replies"]:
            rep = det_best["replies"][0]
            turn.append(f"Contra su mejor respuesta («{rep['label']}»), el turno suele acabar así: "
                         + _turn_summary(det_best, O, Th, bp, top["pair"]) + ".")
    if not same and det_mine and det_mine.get("ok"):
        turn.append(f"**Con tu lead**, el mejor plan sería «{det_mine['plan']}», y el turno suele acabar así: "
                     + _turn_summary(det_mine, O, Th, mp, top["pair"]) + ".")
    lines += turn + factors
    order = next((p["order"] for p in setup["myPairs"] if "-".join(map(str, sorted(p["pair"]))) == best), None)
    if order and not same:
        lines.append(f"Atrás llevaría a {' y '.join(O[i]['name'] for i in order[2:])}.")
    return lines


# ---------------------------------------------------------------- categorías de decisiones
CATEGORIAS = {
    "protect": "Cuándo proteger",
    "fakeout": "Fake Out",
    "target": "Elegir objetivo (foco)",
    "mega": "Momento de la Mega",
    "switch": "Cambiar o quedarse",
    "speedctrl": "Control de velocidad",
    "support": "Movimientos de apoyo",
    "priority": "Velocidad y prioridad",
    "attack": "Elegir ataque",
}
FAKE = {"Fake Out", "First Impression"}
SPEEDCTRL = {"Tailwind", "Trick Room", "Icy Wind", "Electroweb", "Thunder Wave", "Scary Face", "Bulldoze", "Rock Tomb", "Glare"}
SUPPORT = {"Follow Me", "Rage Powder", "Helping Hand", "Spore", "Sleep Powder", "Will-O-Wisp", "Parting Shot", "Taunt",
           "Encore", "Life Dew", "Pollen Puff", "Wide Guard", "Quick Guard", "Coaching", "Snarl", "Yawn", "Haze", "Clear Smog"}


def _kind(slot: Dict[str, Any]) -> str:
    if slot["kind"] == "switch":
        return "switch"
    if slot["kind"] != "move":
        return "pass"
    mv = slot["move"]
    if mv in PROTECT:
        return "protect"
    if mv in FAKE:
        return "fakeout"
    if mv in SPEEDCTRL:
        return "speedctrl"
    if mv in SUPPORT:
        return "support"
    return "attack"


def classify(mine_label: str, best_label: str, good: bool, out_mine: Optional[Dict[str, Any]] = None,
             out_best: Optional[Dict[str, Any]] = None) -> List[Dict[str, Any]]:
    """Categorías que intervienen en una decisión y si en cada una acertaste.

    Una categoría «interviene» si tu jugada o la mejor la usan; si tu jugada no era buena, se marca
    como fallo la categoría en la que tu jugada y la mejor se separan."""
    a_slots, b_slots = split_joint(mine_label), split_joint(best_label)
    seen: Dict[str, bool] = {}

    def touch(cat: str, ok: bool):
        seen[cat] = seen.get(cat, True) and ok

    for a, b in zip(a_slots, b_slots):
        ka, kb = _kind(a), _kind(b)
        if "pass" in (ka, kb) and ka == kb:
            continue
        for k in {ka, kb} - {"pass"}:
            if k in ("protect", "fakeout", "speedctrl", "support", "switch"):
                touch(k, good or ka == kb)
        if a.get("mega") or b.get("mega"):
            touch("mega", good or bool(a.get("mega")) == bool(b.get("mega")))
        if ka == kb == "switch" and a.get("to") != b.get("to"):
            touch("switch", good)
        if a["kind"] == b["kind"] == "move" and a["move"] == b["move"] and (a.get("target") or b.get("target")):
            touch("target", good or a.get("target") == b.get("target"))
        if ka == kb == "attack":
            touch("attack", good or a["move"] == b["move"])
    # velocidad y prioridad: tu Pokémon cae antes de moverse o su prioridad queda bloqueada
    if out_mine:
        wasted = max([max(r.get("faintedBefore", 0), r.get("terrain", 0), r.get("shield", 0))
                      for k, r in out_mine.get("slots", {}).items() if k.startswith("p1")] or [0])
        best_w = 0.0
        if out_best:
            best_w = max([max(r.get("faintedBefore", 0), r.get("terrain", 0), r.get("shield", 0))
                          for k, r in out_best.get("slots", {}).items() if k.startswith("p1")] or [0])
        if wasted >= 0.25 or best_w >= 0.25:
            touch("priority", good or wasted <= best_w + 0.1)
    if not good and all(seen.values()):
        touch("attack", False)            # fallo que no encaja en otra categoría
    return [{"cat": c, "label": CATEGORIAS[c], "ok": ok} for c, ok in seen.items()]


# ---------------------------------------------------------------- selección de 4 (team preview completo)
def _hits(frac: float) -> int:
    """Golpes que hacen falta para el KO con el mejor ataque (daño medio, sin críticos)."""
    if frac <= 0.02:
        return 99
    return max(1, math.ceil(1.0 / min(frac, 1.0) - 1e-9))


def duel_matrix(T: Dict[str, Any]) -> List[List[Dict[str, Any]]]:
    """«Quién gana a quién» 1 contra 1: golpes para el KO de cada lado y, si empatan, la velocidad.
    v = +1 gana con claridad, +0.5 gana por ser más rápido, 0 empate, -0.5 / -1 pierde."""
    out = []
    for i in range(len(T["off"])):
        row = []
        for j in range(len(T["off"][i])):
            hu, ht, sp = _hits(T["off"][i][j]), _hits(T["thr"][i][j]), T["spd"][i][j]
            if hu < ht:
                v = 1.0
            elif hu > ht:
                v = -1.0
            else:
                v = 0.5 * sp if hu < 99 else 0.0
            row.append({"v": v, "hu": hu, "ht": ht, "spd": sp, "off": round(min(T["off"][i][j], 1.2), 3),
                        "thr": round(min(T["thr"][i][j], 1.2), 3)})
        out.append(row)
    return out


def agujeros(tb: Dict[str, Any], S: List[int], presence: List[float], min_p: float = 0.2) -> Dict[str, Any]:
    """v66, sólo informativo: los agujeros de tus 4 frente a los rivales que suelen venir (presencia ≥ min_p).
    sin: rivales a los que ninguno de tus 4 gana 1 contra 1; puede: rivales que ganan a 3 o más de tus 4;
    rapidos: rivales más rápidos que 3 o más de tus 4; peso: suma de presencias de sin y puede.
    Con dos piedras Mega sólo megaevoluciona una: se usa la que menos agujeros deja (empate: la primera)."""
    D = duel_matrix(tb)
    holders = tb.get("holders") or []
    Db = duel_matrix({**tb, **tb["base"]}) if tb.get("base") and any(holders) else None
    opciones = [i for i in S if Db and i < len(holders) and holders[i]] or [-1]
    mejor = None
    for m in opciones:
        tab = lambda i: Db if (Db and i < len(holders) and holders[i] and i != m) else D
        sin, puede, rapidos, peso = [], [], [], 0.0
        for j, p in enumerate(presence):
            if p < min_p:
                continue
            if max(tab(i)[i][j]["v"] for i in S) <= 0:
                sin.append(j); peso += p
            beats = [i for i in S if tab(i)[i][j]["v"] < 0]
            if len(beats) >= 3:
                puede.append({"j": j, "beats": beats}); peso += p
            lentos = [i for i in S if tab(i)[i][j]["spd"] < 0]
            if len(lentos) >= 3:
                rapidos.append({"j": j, "lentos": lentos})
        a = {"sin": sin, "puede": puede, "rapidos": rapidos, "peso": peso, "mega": m}
        if mejor is None or (a["peso"], len(a["rapidos"])) < (mejor["peso"], len(mejor["rapidos"])):
            mejor = a
    return mejor


RIESGO_VEL = 0.5          # v68: un rival más rápido que 3 de tus 4 (o que tus dos de lead) cuenta la mitad


def _tablas_mega(tb: Dict[str, Any], S: List[int]):
    """Con dos piedras Mega sólo megaevoluciona una: una tabla por cada opción (la Mega elegida, -1 si no hay)."""
    D = duel_matrix(tb)
    holders = tb.get("holders") or []
    Db = duel_matrix({**tb, **tb["base"]}) if tb.get("base") and any(holders) else None
    opciones = [i for i in S if Db and i < len(holders) and holders[i]] or [-1]
    for m in opciones:
        yield m, (lambda i, m=m: Db if (Db and i < len(holders) and holders[i] and i != m) else D)


def riesgo(tb: Dict[str, Any], S: List[int], L: List[int], presence: List[float],
           leads: List[Dict[str, Any]]) -> Dict[str, Any]:
    """v68: el riesgo de tu selección, en «Pokémon rivales contra los que tienes un agujero».

    Contra sus 4 (cada rival pesa lo que suele traerlo, presence):
      sin respuesta = ninguno de tus 4 le gana 1 contra 1; debilidad compartida = gana a 3 o más de tus 4;
      velocidad = más rápido que 3 o más de tus 4 (cuenta RIESGO_VEL).
    Contra sus leads probables (cada lead pesa su p): lo mismo, pero tu lead contra su lead (ninguno de tus dos le
      gana, gana a los dos, más rápido que los dos). El lead pesa en total lo mismo que los 4 juntos.
    Con dos Mega se usa la que deja menos riesgo. Devuelve total, las dos partes y el detalle por rival."""
    masa4 = sum(presence) or 1.0
    masaL = sum(r["p"] * len(r["pair"]) for r in leads) or 1.0
    w_lead = masa4 / masaL
    mejor = None
    for m, tab in _tablas_mega(tb, S):
        c4 = {"sin": [], "puede": [], "rapidos": []}
        for j, p in enumerate(presence):
            if p <= 0:
                continue
            if max(tab(i)[i][j]["v"] for i in S) <= 0:
                c4["sin"].append({"j": j, "p": p})
            beats = [i for i in S if tab(i)[i][j]["v"] < 0]
            if len(beats) >= 3:
                c4["puede"].append({"j": j, "p": p, "beats": beats})
            lentos = [i for i in S if tab(i)[i][j]["spd"] < 0]
            if len(lentos) >= 3:
                c4["rapidos"].append({"j": j, "p": p, "lentos": lentos})
        cl: Dict[str, Dict[int, float]] = {"sin": {}, "puede": {}, "rapidos": {}}
        for r in leads:
            for f in r["pair"]:
                if max(tab(i)[i][f]["v"] for i in L) <= 0:
                    cl["sin"][f] = cl["sin"].get(f, 0.0) + r["p"]
                if all(tab(i)[i][f]["v"] < 0 for i in L):
                    cl["puede"][f] = cl["puede"].get(f, 0.0) + r["p"]
                if all(tab(i)[i][f]["spd"] < 0 for i in L):
                    cl["rapidos"][f] = cl["rapidos"].get(f, 0.0) + r["p"]
        suma = lambda d: sum(x["p"] for x in d["sin"]) + sum(x["p"] for x in d["puede"]) + RIESGO_VEL * sum(x["p"] for x in d["rapidos"])
        lead = {k: [{"j": j, "p": p} for j, p in sorted(v.items(), key=lambda t: -t[1])] for k, v in cl.items()}
        r4, rl = suma(c4), w_lead * suma(lead)
        a = {"total": r4 + rl, "cuatro": dict(c4, suma=r4), "lead": dict(lead, suma=rl), "mega": m, "w_lead": w_lead}
        if mejor is None or a["total"] < mejor["total"] - 1e-9:
            mejor = a
    return mejor


def _num(x: float) -> str:
    return f"{x:.1f}".replace(".", ",")


def _huecos(rr: Dict[str, Any]) -> Dict[tuple, Dict[str, Any]]:
    """Los agujeros de un riesgo agrupados por (parte, rival): peso en la nota, presencia y qué falla."""
    out: Dict[tuple, Dict[str, Any]] = {}
    for parte, w in (("cuatro", 1.0), ("lead", rr.get("w_lead", 1.0))):
        for tipo, f in (("sin", 1.0), ("puede", 1.0), ("rapidos", RIESGO_VEL)):
            for x in rr[parte][tipo]:
                h = out.setdefault((parte, x["j"]), {"parte": parte, "j": x["j"], "p": x["p"], "peso": 0.0, "tipos": {}})
                h["peso"] += w * f * x["p"]
                h["p"] = max(h["p"], x["p"])
                h["tipos"][tipo] = len(x.get("beats") or x.get("lentos") or [])
    return out


def frase_hueco(h: Dict[str, Any], Th) -> str:
    """Una línea por agujero: «Su X (lo trae el 75 %): nadie de tus 4 le gana 1 contra 1 y puede con 3 de tus 4.»"""
    pc = round(100 * h["p"])
    t = h["tipos"]
    if h["parte"] == "cuatro":
        cuando = "lo trae siempre" if pc >= 95 else f"lo trae el {pc} %"
        de = lambda n: "tus 4" if n >= 4 else f"{n} de tus 4"
        bits = (["nadie de tus 4 le gana 1 contra 1"] if "sin" in t else []) + \
               ([f"puede con {de(t['puede'])}"] if "puede" in t else []) + \
               ([f"es más rápido que {de(t['rapidos'])}"] if "rapidos" in t else [])
        sujeto = f"Su **{Th[h['j']]['name']}** ({cuando})"
    else:
        cuando = "sale siempre de lead" if pc >= 95 else f"de lead el {pc} % de las veces"
        bits = (["tu lead no le gana"] if "sin" in t else []) + (["puede con tus dos"] if "puede" in t else []) + \
               (["es más rápido que tus dos"] if "rapidos" in t else [])
        sujeto = f"Su **{Th[h['j']]['name']}** ({cuando})"
    y = bits[0] if len(bits) == 1 else ", ".join(bits[:-1]) + " y " + bits[-1]
    return f"{sujeto}: {y}."


def lineas_riesgo(rr: Dict[str, Any], Th) -> Dict[str, Any]:
    """v68, para el recuadro «Riesgo»: el total, las dos partes y una línea corta por agujero (de más a menos peso)."""
    out = []
    for h in sorted(_huecos(rr).values(), key=lambda h: -h["peso"]):
        t = h["tipos"]
        if h["parte"] == "cuatro":
            de = lambda n: "tus 4" if n >= 4 else f"{n} de 4"
            bits = (["sin respuesta"] if "sin" in t else []) + ([f"puede con {de(t['puede'])}"] if "puede" in t else []) + \
                   ([f"más rápido que {de(t['rapidos'])}"] if "rapidos" in t else [])
            txt = f"**{Th[h['j']]['name']}**: " + ", ".join(bits)
        else:
            bits = (["tu lead no le gana"] if "sin" in t else []) + (["puede con tus dos"] if "puede" in t else []) + \
                   (["más rápido que tus dos"] if "rapidos" in t else [])
            txt = f"**{Th[h['j']]['name']}** de lead: " + ", ".join(bits)
        out.append({"t": txt, "peso": round(h["peso"], 2), "parte": h["parte"]})
    return {"total": round(rr["total"], 2), "cuatro": round(rr["cuatro"]["suma"], 2), "lead": round(rr["lead"]["suma"], 2),
            "mega": rr.get("mega", -1), "lineas": out}


def explicar_riesgo(mine: Dict[str, Any], best: Dict[str, Any], O, Th, tone: str) -> List[str]:
    """v68, para el «Por qué» corto: como mucho 2 líneas con lo que más riesgo te añade frente a la recomendada."""
    hm, hb = _huecos(mine), _huecos(best)
    if tone == "good":
        out = ["**Buena selección**: " + ("la de menos riesgo contra este rival." if mine["total"] <= best["total"] + 1e-9
                                         else "casi tan segura como la de menos riesgo.")]
        graves = sorted((h for h in hm.values() if h["parte"] == "cuatro" and "sin" in h["tipos"] and h["p"] >= 0.2),
                        key=lambda h: -h["peso"])
        if graves:
            out.append(f"Ojo: nadie de tus 4 gana 1 contra 1 a su **{Th[graves[0]['j']]['name']}**; ahí cuenta jugarlo "
                       "en pareja (foco, control de velocidad, Protect).")
        return out
    dif = sorted(((h["peso"] - hb.get(k, {}).get("peso", 0.0), h) for k, h in hm.items()), key=lambda t: -t[0])
    out = [frase_hueco(h, Th) for d, h in dif if d > 0.05][:2]
    return out or ["Tienes más agujeros pequeños repartidos que con la recomendada."]


def explicar_riesgo_detalle(mine: Dict[str, Any], best: Dict[str, Any], O, Th, misma: bool, rec_label: str) -> List[str]:
    """v68, para «Ver detalle → Tu selección»: el riesgo por partes y todos los agujeros."""
    parte = lambda rr: f"**{_num(rr['total'])}** (sus 4: {_num(rr['cuatro']['suma'])} · su lead: {_num(rr['lead']['suma'])})"
    lines = [f"Riesgo de la tuya: {parte(mine)}." + ("" if misma else f" La recomendada, **{rec_label}**: {parte(best)}.")]
    hm, hb = _huecos(mine), _huecos(best)
    for h in sorted(hm.values(), key=lambda h: -h["peso"])[:6]:
        lines.append(frase_hueco(h, Th) + f" Suma {_num(h['peso'])}.")
    if not hm:
        lines.append("Sin agujeros: todo lo que suele traer el rival tiene respuesta y nadie es más rápido que 3 de tus 4.")
    if not misma:
        evita = [Th[j]["name"] for (p, j), h in hm.items() if (p, j) not in hb]
        tiene = sorted({Th[j]["name"] for (p, j) in hb})
        if evita:
            lines.append("La recomendada no tiene agujero contra " + ", ".join(dict.fromkeys(evita)) + ".")
        if tiene:
            lines.append("La recomendada también tiene alguno: " + ", ".join(tiene) + ".")
    lines.append("Cómo se cuenta: cada rival pesa lo a menudo que lo trae (o sale de lead); sin respuesta y "
                 "debilidad compartida cuentan 1, la velocidad 0,5, y el lead pesa en total lo mismo que los 4.")
    return lines


def selection_weaknesses(D, S: List[int], presence: List[float], min_p: float = 0.2) -> List[Dict[str, Any]]:
    """Rivales que suelen venir y a los que ninguno de tus 4 gana 1 contra 1 (ordenados por gravedad)."""
    out = []
    for j, p in enumerate(presence):
        if p < min_p:
            continue
        best = max(D[i][j]["v"] for i in S)
        if best > 0:
            continue
        beats = [i for i in S if D[i][j]["v"] < 0]
        out.append({"j": j, "p": p, "best": best, "beats": beats, "sev": p * (0.25 + len(beats) / 4)})
    return sorted(out, key=lambda w: -w["sev"])


def explain_selection(setup, D, presence, mine_S, mine_L, best_S, best_L, leadv, winp, cover, totals) -> List[str]:
    O, Th = setup["ours"], setup["theirs"]
    nm = lambda idx: ", ".join(O[i]["name"] for i in idx)
    lab = lambda S, L: f"{' + '.join(O[i]['name'] for i in L)} de lead, atrás {nm([i for i in S if i not in L])}"
    sk, bk = _k(mine_S), _k(best_S)
    lk, blk = _k(mine_L), _k(best_L)
    tot = lambda S_k, L_k: totals[S_k + "|" + L_k]
    lines: List[str] = []
    if sk == bk and lk == blk:
        lines.append(f"**{lab(mine_S, mine_L)}** es la mejor selección contra lo que suele traer este rival.")
    else:
        lines.append(f"La mejor selección era **{lab(best_S, best_L)}** ({tot(bk, blk):+.2f}); la tuya se queda en "
                     f"**{tot(sk, lk):+.2f}**.")
        parts = []
        if lk != blk:
            parts.append(f"turno 1 **{leadv[lk]:+.2f}** frente a {leadv[blk]:+.2f}")
        if sk != bk:
            parts.append(f"partidas simuladas con esos 4: ganas el **{pct(winp[sk])}** frente al {pct(winp[bk])}")
            parts.append(f"cobertura 1 contra 1 **{cover[sk]:+.2f}** frente a {cover[bk]:+.2f}")
        lines.append("Dónde se pierde: " + "; ".join(parts) + ".")
    # qué cambia en los 4
    out_ = [i for i in mine_S if i not in best_S]
    in_ = [i for i in best_S if i not in mine_S]
    common = [j for j, p in enumerate(presence) if p >= 0.2]
    for a, b in zip(out_, in_):
        gains = [j for j in common if D[b][j]["v"] > 0 and D[a][j]["v"] <= 0]
        holds = [j for j in common if D[a][j]["v"] < 0 and D[b][j]["v"] >= 0 and j not in gains]
        loses = [j for j in common if D[a][j]["v"] > 0 and D[b][j]["v"] <= 0]
        txt = f"Cambia **{O[a]['name']}** por **{O[b]['name']}**"
        bits = []
        if gains:
            bits.append(f"{O[b]['name']} gana 1 contra 1 a {', '.join(Th[j]['name'] for j in gains)} (y {O[a]['name']} no)")
        if holds:
            bits.append(f"aguanta mejor a {', '.join(Th[j]['name'] for j in holds)}, que sí le ganan a {O[a]['name']}")
        if loses:
            bits.append(f"a cambio pierdes la respuesta de {O[a]['name']} a {', '.join(Th[j]['name'] for j in loses)}")
        if not gains and not holds:
            bits.append("en los 1 contra 1 no mejora, pero el conjunto juega mejor las partidas simuladas "
                        "(apoyo, velocidad o daño en área que el 1 contra 1 no ve)")
        lines.append(txt + ": " + "; ".join(bits) + ".")
    # debilidades sin cubrir
    wm = selection_weaknesses(D, mine_S, presence)
    wb = selection_weaknesses(D, best_S, presence)
    for w in wm[:3]:
        j = w["j"]
        if w["beats"]:
            txt = (f"Sin respuesta en tu selección: su **{Th[j]['name']}** (lo trae el {pct(w['p'])}) gana 1 contra 1 a "
                   f"{', '.join(O[i]['name'] for i in w['beats'])}, y ninguno de tus 4 le gana.")
        else:
            txt = f"Su **{Th[j]['name']}** (lo trae el {pct(w['p'])}) no pierde 1 contra 1 con ninguno de tus 4: como mucho empata."
        cover_by = [i for i in best_S if D[i][j]["v"] > 0]
        if cover_by and sk != bk:
            txt += f" En la mejor selección lo cubre {', '.join(O[i]['name'] for i in cover_by)}."
        lines.append(txt)
    if not wm:
        lines.append("Todo lo que suele traer el rival tiene al menos una respuesta 1 contra 1 en tus 4.")
    elif sk != bk and len(wb) < len(wm):
        lines.append(f"Debilidades sin cubrir: **{len(wm)}** con tu selección y {len(wb)} con la mejor.")
    if wb and sk != bk:
        names = ", ".join(Th[w["j"]]["name"] for w in wb[:2])
        lines.append(f"Ojo: la mejor selección tampoco gana 1 contra 1 a {names}; ahí cuenta jugarlo en pareja "
                     "(foco, control de velocidad, Protect).")
    if sk == bk and lk != blk:
        lines.append(f"Los 4 son los mejores, pero el lead no: con ellos conviene abrir con **{' + '.join(O[i]['name'] for i in best_L)}** "
                     f"({leadv[blk]:+.2f} en el turno 1 frente a {leadv[lk]:+.2f}).")
    return lines


# ---------------------------------------------------------------- resumen corto (v46): 3 líneas como mucho
def jugada_corta(label: str) -> str:
    """«Rillaboom: Wood Hammer → Rillaboom | Zangoose: Close Combat → Rillaboom» → «Wood Hammer + Close Combat a Rillaboom»."""
    slots = [s for s in split_joint(label) if s["kind"] != "pass"]
    if len(slots) == 2 and all(s["kind"] == "move" for s in slots) and slots[0]["target"] \
            and slots[0]["target"] == slots[1]["target"] and not any(s["mega"] for s in slots):
        return f"{slots[0]['move']} + {slots[1]['move']} a {slots[0]['target']}"
    parts = []
    for s in slots:
        if s["kind"] == "move":
            parts.append(f"{s['mon']}: {s['move']}" + (f" a {s['target']}" if s["target"] else "") + (" (Mega)" if s["mega"] else ""))
        elif s["kind"] == "switch":
            parts.append(f"cambiar {s['mon']} por {s['to']}")
        elif s.get("label"):
            parts.append(s["label"])
    return " · ".join(parts) or label


def _claves(om: Dict[str, Any], ob: Dict[str, Any], n: int = 2) -> List[str]:
    """Lo que cambia de verdad entre tu jugada (om) y la mejor (ob): quién cae y quién aguanta."""
    facts = []
    for side in (0, 1):
        for a, b in zip(om["mons"][side], ob["mons"][side]):
            if not a or not b or a["start"] <= 0:
                continue
            dko = b["ko"] - a["ko"]
            if side == 1 and dko >= 0.3:
                facts.append((dko, f"cae su **{a['name']}** ({pct(b['ko'])} frente a {pct(a['ko'])})"))
            elif side == 0 and -dko >= 0.3:
                facts.append((-dko, f"tu **{a['name']}** aguanta (cae el {pct(b['ko'])} frente al {pct(a['ko'])})"))
    if not facts:
        for side in (0, 1):
            for a, b in zip(om["mons"][side], ob["mons"][side]):
                if not a or not b or a["start"] <= 0:
                    continue
                d = (a["end"] - b["end"]) if side == 1 else (b["end"] - a["end"])
                if d >= 0.15:
                    txt = (f"su **{a['name']}** acaba al {pct(b['end'])} (con la tuya, al {pct(a['end'])})" if side == 1
                           else f"tu **{a['name']}** acaba al {pct(b['end'])} (con la tuya, al {pct(a['end'])})")
                    facts.append((d / 2, txt))
    facts.sort(key=lambda f: -f[0])
    return [t for _, t in facts[:n]]


def _logros(om: Dict[str, Any]) -> Optional[str]:
    """Lo mejor que consigue una jugada buena."""
    kos = sorted((m for m in om["mons"][1] if m and m["start"] > 0 and m["ko"] >= 0.3), key=lambda m: -m["ko"])
    if kos:
        return "Dejas KO a " + " y a ".join(f"su **{m['name']}** el {pct(m['ko'])}" for m in kos[:2]) + " de las veces."
    vivos = [m for m in om["mons"][0] if m and m["active"] and m["start"] > 0]
    if vivos and all(m["ko"] < 0.15 for m in vivos):
        return "Tus Pokémon aguantan el turno casi siempre."
    return None


def _ganar(q: float) -> int:
    return round(50 * (q + 1))          # valor −1…+1 = 2·P(ganar) − 1


def resumen_posicion(ours: List[Dict[str, Any]], q: Dict[int, float], mine: int, best: int, tone: str,
                     om: Dict[str, Any], ob: Optional[Dict[str, Any]], la: Optional[Dict[str, Any]] = None,
                     prudente: bool = False, dudosa: bool = False) -> List[str]:
    """Como mucho 3 líneas: qué era lo mejor, por qué (quién cae o aguanta) y cuánto se gana con cada una."""
    lab = lambda i: jugada_corta(ours[i]["label"])
    if la:
        w = lambda i: round(100 * max(0.0, min(1.0, (la["q2"][i] + 1) / 2)))
        if max(w(i) for i in la["q2"]) <= 5:
            cifras = "**Final perdido** salvo error del rival: busca la jugada que le obligue a acertar."
        elif min(w(i) for i in la["q2"]) >= 95:
            cifras = f"**Final ganado**: ganas el {w(mine)} % de las veces; no regales nada."
        else:
            cifras = (f"Ganas el **{w(best)} %** (con la tuya, el {w(mine)} %)." if best != mine and w(best) != w(mine)
                      else f"Ganas el **{w(mine)} %** de las veces, calculado hasta el final.")
    else:
        pb, pm = _ganar(q[best]), _ganar(q[mine])
        cifras = (f"Opciones de ganar: ≈**{pb} %** con la mejor; ≈{pm} % con la tuya." if best != mine and pb != pm
                  else f"Opciones de ganar tras el turno: ≈{pm} %.")
    if dudosa:
        return [f"Puede que **{lab(best)}** fuera mejor, pero no está claro.",
                "Mirando dos turnos la diferencia se reduce o desaparece: no cuenta como fallo."]
    if prudente:
        return [f"Lo mejor según el cálculo: **{lab(best)}**.",
                "Tu jugada prepara el turno siguiente y el cálculo, que mira un solo turno, puede quedarse corto: no cuenta como fallo."]
    if tone == "good" or best == mine:
        out = ["**Buena jugada**, de las mejores aquí."]
        lg = _logros(om)
        if lg:
            out.append(lg)
        out.append(cifras)
        return out
    out = [f"{'Algo mejor' if tone == 'ok' else 'Mejor'}: **{lab(best)}**."]
    claves = _claves(om, ob) if ob else []
    if claves:
        out.append("Así " + " y ".join(claves) + ".")
    elif ob:
        w = _wasted(om, ob)
        if w:
            out.append(w[0])
    out.append(cifras)
    return out[:3]
