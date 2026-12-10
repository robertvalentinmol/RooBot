"""Consejos cortos por tipo de decisión (los mismos que usa el informe de partidas).

El primero de cada lista es el «principal» (el del informe); la portada enseña uno distinto cada día."""
import time
from typing import Any, Dict, List, Optional

CONSEJOS: Dict[str, List[str]] = {
    "protect": [
        "Antes de Protect, pregúntate si te protege de algo que de verdad te iban a hacer; protegerse de más regala turnos.",
        "Si un rival te deja KO y no le ganas en velocidad, Protect con ese y pegar con el otro suele ser la jugada segura.",
        "Protect dos turnos seguidos sólo sale una de cada tres veces: no lo repitas por costumbre.",
    ],
    "fakeout": [
        "Fake Out sólo funciona el turno en que sale el Pokémon: úsalo cuando el turno que ganas cambia la partida.",
        "Fake Out no afecta a los de tipo Fantasma ni a los que tienen Inner Focus, y en Campo Psíquico no da a los que tocan el suelo.",
        "Usa Fake Out sobre el que más te molesta este turno (el que pone Viento Afín, Espacio Raro o el que más pega).",
    ],
    "target": [
        "Mira a quién conviene pegar: al que hace más daño, al que puedes dejar KO o al que no se puede proteger.",
        "Pegar los dos al mismo asegura el KO, pero si se protege pierdes el turno entero: reparte cuando el KO no es seguro.",
        "Los ataques que dan a los dos rivales hacen menos daño a cada uno (el 75 %): úsalos cuando pegar a ambos sirve.",
    ],
    "mega": [
        "Piensa en el momento de la Mega: velocidad, habilidad y tipo cambian al megaevolucionar.",
        "Sólo puedes megaevolucionar a uno por partida: guárdala para el Pokémon que más cambia con ella.",
    ],
    "switch": [
        "Cambia cuando el que entra aguanta bien lo que viene; si no, quedarse suele ser mejor.",
        "Cambiar a uno inmune al ataque que esperas (Tierra contra Eléctrico, Fantasma contra Lucha…) te gana el turno entero.",
        "Al volver a salir, Fake Out e Intimidación se pueden usar otra vez: a veces cambiar es para eso.",
    ],
    "speedctrl": [
        "Viento Afín y Espacio Raro valen lo que los turnos que vas a aprovechar: úsalos cuando haya tiempo para sacarles partido.",
        "Viento Afín dura 4 turnos contando en el que lo pones: aprovechas 3. Ponlo cuando esos 3 turnos cuenten.",
        "Si el rival pone Espacio Raro y no puedes pararlo, protegerte o cambiar para gastar sus turnos suele ser lo mejor.",
    ],
    "support": [
        "Los movimientos de apoyo valen si cambian lo que va a pasar este turno o el siguiente.",
        "Follow Me y Rage Powder no paran los ataques que dan a los dos, y Rage Powder no atrae a los de tipo Planta.",
    ],
    "priority": [
        "Antes de atacar, mira quién se mueve antes: si caes sin moverte o tu prioridad queda bloqueada, el turno se pierde.",
        "Prankster da prioridad a los movimientos de estado, pero no funciona contra los de tipo Siniestro.",
        "El Campo Psíquico y habilidades como Armor Tail o Dazzling bloquean la prioridad: compruébalo antes de contar con ella.",
    ],
    "attack": [
        "Elige el ataque que más daño hace o el que deja KO; los de estado, sólo cuando cambian el turno.",
        "Un ataque algo más flojo que no falla suele valer más que uno potente con un 80 % de precisión.",
        "Si el rival puede cambiar, elige el ataque que también pega bien al que entraría.",
    ],
}

GENERALES = [
    "Una sesión corta cada día rinde más que una larga de vez en cuando.",
    "Antes de elegir, piensa qué es lo peor que te puede hacer el rival este turno.",
    "Contar las velocidades antes de cada turno evita la mitad de los errores.",
    "En el team preview, piensa primero qué lead del rival te hace más daño y cómo lo paras.",
]


def principal(cat: str) -> str:
    return (CONSEJOS.get(cat) or [""])[0]


def del_dia(peor: Optional[Dict[str, Any]], hoy: Optional[int] = None) -> Dict[str, Any]:
    """Uno distinto cada día: de tu punto débil si lo hay; si no, uno general."""
    n = hoy if hoy is not None else int(time.strftime("%j"))
    if peor and peor.get("cat") in CONSEJOS:
        l = CONSEJOS[peor["cat"]]
        return {"cat": peor["cat"], "tema": peor.get("label"), "pct": peor.get("pct"), "texto": l[n % len(l)]}
    return {"cat": None, "tema": None, "pct": None, "texto": GENERALES[n % len(GENERALES)]}
