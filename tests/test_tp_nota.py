"""Pesos de las partidas simuladas del team preview (v66). Desde la v68 no entran en la nota: sólo ordenan la
información de las partidas y el afinado en segundo plano. Las franjas de la nota están en test_tp_riesgo."""
import vgclab.app as A


def test_turno1_solo_desempata():
    wl, wg, wc = A.App.SEL_W
    assert (wl, wg, wc) == (0.05, 1.0, 0.0)
    mismo4_lead_bueno = wl * 0.4 + wg * 0.2
    mismo4_lead_malo = wl * 0.1 + wg * 0.2
    assert mismo4_lead_bueno > mismo4_lead_malo
    otro4 = wl * (0.4 - 0.5) + wg * (0.2 + 0.1)          # 0,5 peor en el turno 1, 0,1 mejor en partidas
    assert otro4 > mismo4_lead_bueno
