"""v66: la nota del team preview sale de las partidas simuladas, en victorias reales estimadas."""
import vgclab.app as A

L = lambda real: real * 7 / 50          # pérdida en la escala de la nota para N puntos reales de cada 100


def test_franjas_tp():
    v, tono, pts, real = A.App._franja_tp(0.0)
    assert tono == "good" and pts == 100 and real == 0
    assert A.App._franja_tp(L(1.9))[1] == "good" and A.App._franja_tp(L(1.9))[2] >= 90
    assert A.App._franja_tp(L(2.5))[1] == "ok"
    v, tono, pts, real = A.App._franja_tp(L(4.2))
    assert tono == "bad" and abs(real - 4.2) < 1e-9 and pts == 58
    assert A.App._franja_tp(L(15))[2] == 0


def test_turno1_solo_desempata():
    wl, wg, wc = A.App.SEL_W
    assert (wl, wg, wc) == (0.05, 1.0, 0.0)
    mismo4_lead_bueno = wl * 0.4 + wg * 0.2
    mismo4_lead_malo = wl * 0.1 + wg * 0.2
    assert mismo4_lead_bueno > mismo4_lead_malo
    otro4 = wl * (0.4 - 0.5) + wg * (0.2 + 0.1)          # 0,5 peor en el turno 1, 0,1 mejor en partidas
    assert otro4 > mismo4_lead_bueno
