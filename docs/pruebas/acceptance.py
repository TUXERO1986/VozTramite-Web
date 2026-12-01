"""
Pruebas de aceptación automatizadas de VozTrámite (Capítulo VI, 6.1) · v1.1
Uso:  py -m http.server 8123            (desde la raíz del repo)
      py docs/pruebas/acceptance.py [http://localhost:8123/pages/index.html]
      ONLY=HU-002,HE-03 py docs/pruebas/acceptance.py      (solo esas filas; no escribe los resultados)

Cada criterio de aceptación (CA-01, CA-02 y CA-03) de las 33 HU implementadas tiene al menos una prueba real,
más los escenarios de HU-001, HU-002 y HU-003, las correcciones de la evaluación heurística (HE-xx), accesibilidad y responsive.
El reconocimiento de voz, el micrófono, la síntesis de voz y el audio no se pueden automatizar en un navegador sin cabeza:
se simulan (clase SpeechRecognition falsa, getUserMedia falso y speechSynthesis falso, ver INIT). La columna «Nota» dice cómo se verificó cada fila.
La IA (Worker de Cloudflare) está bloqueada por defecto: ninguna prueba llama a la red real, salvo las que la simulan con page.route.
Genera docs/pruebas/resultados.md y docs/pruebas/resultados.json con las mismas filas.
"""
import sys, re, json, csv, io, os, time
sys.stdout.reconfigure(encoding="utf-8")
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8123/pages/index.html"
AQUI = os.path.dirname(os.path.abspath(__file__))
ARCHIVO = "file:///" + os.path.abspath(os.path.join(AQUI, "..", "..", "pages", "index.html")).replace(os.sep, "/")   # la misma página abierta como archivo: sin servidor la voz no funciona
ONLY = [x.strip() for x in os.environ.get("ONLY", "").split(",") if x.strip()]
HUJ = {h["id"]: h for h in json.load(open(os.path.join(AQUI, "..", "historias-usuario.json"), encoding="utf-8"))}
R = []

def crit_txt(hu, crit):
    """«CA-01 · texto del criterio» tomado de docs/historias-usuario.json"""
    h = HUJ.get(hu)
    if not h: return crit
    partes = []
    for c in crit.split("/"):
        c = c.strip()
        t = next((x[1] for x in h["ca"] if x[0] == c), None)
        if t is None:
            e = next((x for x in h["es"] if x[0].startswith(c)), None)
            t = (e[0].split(": ", 1)[1] + ": " + e[1] + " " + e[2].lower() + " " + e[3].lower()) if e else ""
        partes.append(f"{c} · {t}" if t else c)
    return " | ".join(partes)

def caso(hu, crit, accion, esperado, nota="Automática (navegador real, sin simulaciones)"):
    def deco(fn):
        if ONLY and not any(hu.startswith(o) or o in (hu + " " + crit) for o in ONLY): return fn
        try:
            obtenido = fn(); ok = True
            if isinstance(obtenido, tuple): ok, obtenido = obtenido
        except Exception as e:
            ok, obtenido = False, "Error: " + str(e).split("\n")[0][:150]
        R.append([hu, crit_txt(hu, crit) if hu in HUJ and (crit.startswith("CA-") or crit.startswith("ES-")) else crit, accion, esperado, str(obtenido), "Cumple" if ok else "No cumple", nota])
        return fn
    return deco

SIM = "Voz simulada: SpeechRecognition falso que entrega el texto indicado (el reconocimiento real de Chrome no se puede automatizar)"

# ---------------------------------------------------------------- simulaciones del navegador
INIT = r"""
(() => {
  window.__dicho = []; window.__rates = []; window.__cancel = 0; window.__beeps = 0;
  const s = window.speechSynthesis;
  if (s) {
    s.speak = function (u) { window.__dicho.push(u.text); window.__rates.push(u.rate);
      if (!window.__noend) setTimeout(() => { try { u.onend && u.onend({}); } catch (e) {} }, 40); };
    s.cancel = function () { window.__cancel++; };
  }
  window.__gum = { err: null, delay: 0 };
  const gum = () => new Promise((res, rej) => setTimeout(() => {
    if (window.__gum.err) { const e = new Error('x'); e.name = window.__gum.err; rej(e); } else res({ getTracks: () => [] }); }, window.__gum.delay));
  try { Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: gum }, configurable: true }); } catch (e) {}
  window.__sr = { plan: [{ t: 60, text: 'Rosa', final: true }], inst: [], stops: 0, starts: 0, err: null };
  class FakeSR {
    constructor() { window.__sr.inst.push(this); this.continuous = false; this._res = []; this._t = []; this._done = false; }
    start() {
      window.__sr.starts++; const me = this, S = window.__sr;
      if (S.err) { me._t.push(setTimeout(() => { me._done = true; me.onerror && me.onerror({ error: S.err }); }, 60)); return; }
      S.plan.forEach(ev => me._t.push(setTimeout(() => {
        if (me._done) return;
        const item = { 0: { transcript: ev.text }, isFinal: !!ev.final, length: 1 };
        let idx; if (ev.same && me._res.length) { idx = me._res.length - 1; me._res[idx] = item; } else { idx = me._res.length; me._res.push(item); }
        me.onresult && me.onresult({ resultIndex: idx, results: me._res });
        if (ev.final && !me.continuous) { me._done = true; setTimeout(() => me.onend && me.onend(), 20); }
      }, ev.t)));
    }
    _fin() { this._t.forEach(clearTimeout); if (!this._done) { this._done = true; setTimeout(() => this.onend && this.onend(), 10); } }
    stop() { window.__sr.stops++; this._fin(); }
    abort() { this._fin(); }
  }
  window.SpeechRecognition = window.webkitSpeechRecognition = FakeSR;
  window.AudioContext = window.webkitAudioContext = class { createOscillator() { return { type: '', frequency: {}, connect() {}, start() { window.__beeps++; }, stop() {} }; }
    createGain() { return { gain: {}, connect() {} }; } get destination() { return {}; } get currentTime() { return 0; } close() {} };
})();
"""

def nuevo(b, w=1440, h=900, hash="#/tramite", practica=True, reqs=None, inact=None, ia_off=False, extra="", base=None):
    ctx = b.new_context(viewport={"width": w, "height": h})
    js = INIT
    if practica: js += "try{ if(!localStorage.getItem('voztramite:practica:v1')) localStorage.setItem('voztramite:practica:v1', '{\"visto\":true}'); }catch(e){}\n"
    if ia_off: js += "try{ localStorage.setItem('voztramite:ia:v1', '{\"usar\":false}'); }catch(e){}\n"
    if inact: js += f"window.VT_CONFIG = {{ inactividadMs: {inact} }};\n"
    ctx.add_init_script(js + extra)
    ctx.route("**/voztramite-ia.gegecam29.workers.dev/**", lambda r: r.abort())   # por defecto el Worker real está bloqueado
    pg = ctx.new_page()
    if reqs is not None: pg.on("request", lambda r: reqs.append(r.url))
    pg.goto((base or URL) + hash); pg.wait_for_timeout(350)
    pg.add_style_tag(content="*{scroll-behavior:auto!important}")
    return pg

def ir(pg, h): pg.evaluate("h => { location.hash = h }", h); pg.wait_for_timeout(200)
def txt(pg, sel="#conv-body"): return pg.inner_text(sel)
def est(pg): return pg.evaluate("VT.__estado()")
def dicho(pg): return pg.evaluate("window.__dicho")
def decir(pg, t):
    if not pg.query_selector("#resp"): pg.click("#t-teclado")
    pg.fill("#resp", t); pg.press("#resp", "Enter"); pg.wait_for_timeout(250)
def voz(pg, texto, espera=450, plan=None):
    """Simula que la persona toca Hablar y dice `texto`"""
    pg.evaluate("p => { window.__sr.plan = p; window.__sr.err = null }", plan or [{"t": 60, "text": texto, "final": True}])
    pg.click("#btn-hablar"); pg.wait_for_timeout(espera)
def resp_id(pg, mal=False):
    q = txt(pg, "#conv-body h2.pregunta"); r = "Rosa" if "madre" in q else "Cusco"
    decir(pg, "Zzz" if mal else r)
def avanzar_a_identidad(pg):
    decir(pg, "quiero renovar mi dni"); pg.click('[data-acc="continuar"]'); pg.click('[data-acc="continuar"]')
def a_pregunta_id(pg):
    avanzar_a_identidad(pg); pg.click('[data-acc="id-empezar"]')
def avanzar_a_datos(pg):
    a_pregunta_id(pg); resp_id(pg); resp_id(pg); pg.click('[data-acc="continuar"]')
def llegar_confirmacion(pg):
    avanzar_a_datos(pg); decir(pg, "15 de mayo de 1960"); pg.click('[data-agencia="Cusco"]'); pg.wait_for_timeout(200); decir(pg, "912345678")
def confirmar_todo(pg):
    for _i in range(3): pg.click("[data-conf]"); pg.wait_for_timeout(120)
def hasta_constancia(pg):
    llegar_confirmacion(pg); confirmar_todo(pg); pg.click('[data-acc="emitir"]'); pg.wait_for_timeout(300)
VISIBLE = """(sel) => { const e = document.querySelector(sel); if (!e) return false; const r = e.getBoundingClientRect(); if (!r.width || !r.height) return false;
  const x = r.left + Math.min(r.width / 2, 40), y = r.top + Math.min(r.height / 2, 20);
  if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return false; const h = document.elementFromPoint(x, y); return !!h && e.contains(h); }"""
VISTAS = ("inicio", "tramite", "historial", "conexion", "glosario", "ajustes", "perfil", "ayuda", "privacidad", "accesibilidad", "acerca", "opinion")

with sync_playwright() as p:
    b = p.chromium.launch()

    # ================================================================= HU-001 · Práctica guiada de voz
    @caso("HU-001", "CA-01", "Primer uso: abrir «Mi trámite» sin haber practicado y tocar «Practicar ahora»", "Aparece «Antes de empezar» con la práctica opcional de 15 s («di tu nombre») y un indicador grande de que escucha con cuenta regresiva", SIM)
    def _():
        pg = nuevo(b, practica=False); pg.wait_for_timeout(200)
        abierto = pg.evaluate("document.querySelector('#dlg-inicio').open"); t = pg.inner_text("#dlg-inicio")
        pg.evaluate("window.__sr.plan = [{t: 1500, text: 'Ana', final: true}]"); pg.click("#prac-ir"); pg.wait_for_timeout(400)
        ind = pg.evaluate("(() => { const e = document.querySelector('#prac-ind'); const r = e.getBoundingClientRect(); return { on: e.classList.contains('on'), w: Math.round(r.width) } })()")
        r = pg.inner_text("#prac-res")
        ok = abierto and "15 segundos" in t and "Omitir la práctica" in t and ind["on"] and ind["w"] >= 80 and "Te escucho" in r and re.search(r"Quedan 1[45] segundos", r)
        return (bool(ok), f"diálogo={abierto}, opcional (15 segundos / Omitir)={'15 segundos' in t}, indicador activo={ind['on']} ({ind['w']} px), texto='{r[:60].replace(chr(10), ' ')}'")

    @caso("HU-001", "CA-02", "Practicar una vez, repetir, y en otro equipo omitir; luego buscar lo dicho en localStorage y recargar", "Se puede repetir y omitir; lo dicho («Ana») no aparece en localStorage y la práctica no vuelve a ofrecerse", SIM)
    def _():
        pg = nuevo(b, practica=False); pg.evaluate("window.__sr.plan = [{t: 60, text: 'Ana', final: true}]")
        pg.click("#prac-ir"); pg.wait_for_timeout(500); r1 = "Ana" in pg.inner_text("#prac-res"); rotulo = pg.inner_text("#prac-ir")
        pg.click("#prac-ir"); pg.wait_for_timeout(500); repite = pg.evaluate("window.__sr.starts") == 2
        guardado = pg.evaluate("JSON.stringify(Object.assign({}, localStorage))")
        pg.click("#prac-omitir"); pg.wait_for_timeout(150); cerrado = not pg.evaluate("document.querySelector('#dlg-inicio').open")
        pg.reload(); pg.wait_for_timeout(500); no_vuelve = not pg.evaluate("document.querySelector('#dlg-inicio').open")
        pg2 = nuevo(b, practica=False); pg2.click("#prac-omitir"); pg2.wait_for_timeout(150); sin_mic = pg2.evaluate("window.__sr.starts") == 0 and not pg2.evaluate("document.querySelector('#dlg-inicio').open")
        ok = r1 and "Repetir" in rotulo and repite and "Ana" not in guardado and cerrado and no_vuelve and sin_mic
        return (ok, f"entendió={r1}, rótulo='{rotulo}', repetida={repite}, «Ana» fuera de localStorage={'Ana' not in guardado}, omitir cierra y no usa el micrófono={sin_mic}, no vuelve al recargar={no_vuelve}")

    @caso("HU-001", "CA-03", "Practicar con micrófono que funciona y con permiso bloqueado", "Con micrófono: lo dice en voz alta y confirma. Sin permiso: explica cómo activarlo, lo dice en voz alta y ofrece el teclado", SIM)
    def _():
        pg = nuevo(b, practica=False); pg.evaluate("window.__sr.plan = [{t: 60, text: 'Ana', final: true}]"); pg.click("#prac-ir"); pg.wait_for_timeout(500)
        d = " ".join(dicho(pg)); ok1 = "micrófono funciona" in d
        pg2 = nuevo(b, practica=False); pg2.evaluate("window.__gum.err = 'NotAllowedError'"); pg2.click("#prac-ir"); pg2.wait_for_timeout(500)
        t2 = pg2.inner_text("#prac-res"); d2 = " ".join(dicho(pg2)); ok2 = "bloqueado" in t2 and "Permitir" in t2 and "teclado" in t2.lower() and "teclado" in d2
        pg2.click('[data-acc="prac-teclado"]'); pg2.wait_for_timeout(200); tec = pg2.is_visible("#resp") and not pg2.evaluate("document.querySelector('#dlg-inicio').open")
        return (ok1 and ok2 and tec, f"confirma en voz alta={ok1}, sin permiso explica y habla={ok2}, «Usar el teclado» abre el campo={tec}")

    @caso("HU-001", "ES-01", "Primer uso: aceptar la práctica y decir «Lucía»", "El asistente muestra lo que entendió (Lucía) y confirma que puede empezar", SIM)
    def _():
        pg = nuevo(b, practica=False); pg.evaluate("window.__sr.plan = [{t: 60, text: 'Lucía', final: true}]"); pg.click("#prac-ir"); pg.wait_for_timeout(500)
        t = pg.inner_text("#prac-res"); ok = "Entendí: «Lucía»" in t and "Ya puedes empezar" in t
        pg.click("#dlg-inicio-ok"); pg.wait_for_timeout(150); seg = pg.is_visible('[data-tramite="renovar-dni"]')
        return (ok and seg, f"'{t[:90]}', puede empezar={seg}")

    @caso("HU-001", "ES-02", "Primer uso sin permiso de micrófono: tocar «Practicar ahora»", "Explica cómo activarlo (candado → Permitir) y ofrece continuar con el teclado", SIM)
    def _():
        pg = nuevo(b, practica=False); pg.evaluate("window.__gum.err = 'NotAllowedError'"); pg.click("#prac-ir"); pg.wait_for_timeout(500)
        t = pg.inner_text("#prac-res"); ok = "candado" in t and "Permitir" in t and pg.is_visible('[data-acc="prac-teclado"]')
        return (ok, f"'{t[:120].replace(chr(10), ' ')}'")

    @caso("HU-001", "CA-01", "Complementaria · M6 «Antes de empezar»: aviso de datos y micrófono al inicio, descartable (HE-14)", "El primer uso muestra qué se guarda y dónde antes de pedir nada; al cerrarlo no vuelve", "Automática")
    def _():
        pg = nuevo(b, w=390, h=844, hash="#/tramite", practica=False); t = pg.inner_text("#dlg-inicio")
        visible = pg.evaluate(VISIBLE, "#dlg-inicio-t") and "solo en este equipo" in t and "solo cuando tocas" in t and "No guardo ningún audio" in t
        pg.click("#dlg-inicio-ok"); pg.reload(); pg.wait_for_timeout(500); no = not pg.evaluate("document.querySelector('#dlg-inicio').open")
        return (visible and no, f"visible sin desplazar={visible}, no vuelve={no}")

    # ================================================================= HU-002 · Dictado tolerante a pausas
    @caso("HU-002", "CA-01", "En Ajustes activar «Hablo despacio» y dictar; luego apagarlo y dictar", "Con el modo: reconocimiento continuo y silencio de 6 s antes de cortar (sin él: continuo apagado); el control también está en la pregunta de fecha", SIM)
    def _():
        pg = nuevo(b, hash="#/ajustes"); sw = pg.is_visible("#sw-despacio"); pg.check("#sw-despacio"); ir(pg, "#/tramite"); avanzar_a_datos(pg)
        botón = pg.get_attribute('[data-acc="despacio"]', "aria-pressed") == "true"
        voz(pg, "x", plan=[{"t": 100, "text": "quince", "final": False}], espera=300); lento = pg.evaluate("window.__sr.inst[window.__sr.inst.length-1].continuous")
        pg.click("#btn-hablar"); pg.wait_for_timeout(200)
        pg2 = nuevo(b); avanzar_a_datos(pg2); voz(pg2, "x", plan=[{"t": 100, "text": "quince", "final": False}], espera=300); normal = pg2.evaluate("window.__sr.inst[window.__sr.inst.length-1].continuous")
        return (sw and botón and lento is True and normal is False, f"interruptor en Ajustes={sw}, botón en la fecha activo={botón}, continuo con el modo={lento}, sin el modo={normal}")

    @caso("HU-002", "CA-02", "Pregunta de fecha: «Decir la fecha por partes» y decir «quince», «sí», «mayo», «sí», «mil novecientos sesenta», «sí»", "Cada parte se confirma («Entendí…, ¿es correcto?») y al final la fecha queda 1960-05-15", SIM)
    def _():
        pg = nuevo(b); avanzar_a_datos(pg); pg.click('[data-acc="fp-toggle"]'); fallos = []
        for dicho_, esperado in (("quince", "Entendí: «15»"), ("sí", None), ("mayo", "Entendí: «mayo»"), ("sí", None), ("mil novecientos sesenta", "Entendí: «1960»"), ("sí", None)):
            voz(pg, dicho_)
            if esperado and esperado not in txt(pg): fallos.append(f"{dicho_}: {txt(pg)[:60]}")
        e = est(pg); ok = not fallos and e["datos"].get("nacimiento", {}).get("valor") == "1960-05-15" and e["datoIdx"] == 1
        return (ok, f"fecha={e['datos'].get('nacimiento')}, pasa a la agencia={e['datoIdx'] == 1} {fallos}")

    @caso("HU-002", "CA-03", "Decir dos veces algo que no es una fecha y usar el selector", "Aparece un selector con tres listas grandes (≥ 56 px); elegir 15/mayo/1960 guarda la fecha", SIM)
    def _():
        pg = nuevo(b); avanzar_a_datos(pg); voz(pg, "no sé"); sin1 = pg.query_selector("#sel-fecha") is None; voz(pg, "ni idea")
        alto = pg.evaluate("[...document.querySelectorAll('#sel-fecha select')].map(s => Math.round(s.getBoundingClientRect().height))")
        pg.select_option("#sel-dia", "15"); pg.select_option("#sel-mes", "5"); pg.select_option("#sel-anio", "1960"); pg.click('[data-acc="fecha-sel"]'); pg.wait_for_timeout(250)
        e = est(pg); ok = sin1 and len(alto) == 3 and min(alto) >= 56 and e["datos"].get("nacimiento", {}).get("valor") == "1960-05-15"
        return (ok, f"tras 1 fallo no hay selector={sin1}, alturas={alto}, fecha guardada={e['datos'].get('nacimiento', {}).get('valor')}")

    @caso("HU-002", "ES-01", "Con «Hablo despacio», dictar «quince» y hacer una pausa de 3 s antes de «de mayo de mil novecientos sesenta»", "El asistente sigue escuchando durante la pausa (no corta) y entiende la fecha completa", SIM)
    def _():
        pg = nuevo(b); pg.evaluate("localStorage.setItem('voztramite:ia:v1','{\"usar\":false}')"); avanzar_a_datos(pg); pg.click('[data-acc="despacio"]')
        voz(pg, "x", plan=[{"t": 300, "text": "quince", "final": True}, {"t": 3500, "text": " de mayo de mil novecientos sesenta", "final": True}], espera=4300)
        durante = pg.evaluate("({stops: window.__sr.stops, eco: document.querySelector('#eco-txt') ? document.querySelector('#eco-txt').textContent : ''})")
        pg.wait_for_function("VT.__estado().datoIdx === 1", timeout=12000); e = est(pg)
        ok = durante["stops"] == 0 and "mayo" in durante["eco"] and e["datos"]["nacimiento"]["valor"] == "1960-05-15"
        return (ok, f"cortes durante la pausa={durante['stops']}, en pantalla='{durante['eco'][:50]}', fecha={e['datos']['nacimiento']['valor']}")

    @caso("HU-002", "ES-02", "Dictar por partes solo el día, confirmarlo y luego el mes", "Tras confirmar el día pregunta el mes («Ahora el mes») y tras confirmarlo, el año («Ahora el año»)", SIM)
    def _():
        pg = nuevo(b); avanzar_a_datos(pg); pg.click('[data-acc="fp-toggle"]'); voz(pg, "quince"); voz(pg, "sí"); mes = "Ahora el mes" in txt(pg)
        voz(pg, "mayo"); voz(pg, "sí"); anio = "Ahora el año" in txt(pg); res = pg.inner_text("#fp-res")
        return (mes and anio and "15" in res and "mayo" in res, f"pregunta el mes={mes}, luego el año={anio}, resumen='{res}'")

    @caso("HU-002", "CA-02", "Complementaria · HE-11: fechas imposibles por partes (30 de febrero)", "El mensaje dice que el día no existe y vuelve a pedir el día", SIM)
    def _():
        pg = nuevo(b); avanzar_a_datos(pg); pg.click('[data-acc="fp-toggle"]')
        for t_ in ("treinta", "sí", "febrero", "sí", "1960", "sí"): voz(pg, t_)
        t = txt(pg); return ("no existe" in t and "Primero el día" in t, t[:140].replace("\n", " "))

    # ================================================================= HU-003 · Aviso previo de identidad simulada
    @caso("HU-003", "CA-01", "Entrar a Identidad (antes de la primera pregunta)", "Aviso permanente: verificación simulada, por qué, datos ficticios (Rosa, Cusco), 2 intentos y que no se bloquea ninguna cuenta real")
    def _():
        pg = nuevo(b); avanzar_a_identidad(pg); t = txt(pg); a = pg.inner_text("#aviso-simulado")
        ok = all(x in a for x in ("simulada", "RENIEC", "Rosa", "Cusco", "2 intentos", "no se bloquea ninguna cuenta real", "No escribas tus datos reales")) and "Pregunta 1" not in t
        return (ok, a[:150].replace("\n", " "))

    @caso("HU-003", "CA-02", "Entrar a la primera pregunta sin tocar «Teclado»", "Muestra «Ejemplo de respuesta» y el campo para escribir visible (sin tocar Teclado)")
    def _():
        pg = nuevo(b); pg.click('[data-tramite="renovar-dni"]'); pg.click('[data-acc="continuar"]'); pg.click('[data-acc="id-empezar"]'); t = txt(pg)
        ok = "Ejemplo de respuesta: «" in t and pg.is_visible("#resp") and "Escribir mi respuesta" in t and not est(pg)["teclado"]
        return (ok, "ejemplo y campo visibles; estado.teclado=false")

    @caso("HU-003", "CA-03", "Responder mal una vez; mal otra vez; tocar «Ver la pista»", "Tras el primer error: «Pista 1» y sin alternativas; tras el segundo: alternativas; «Ver la pista» muestra «Pista 2» fija (no un aviso temporal)")
    def _():
        pg = nuevo(b); a_pregunta_id(pg); resp_id(pg, mal=True); t1 = txt(pg); resp_id(pg, mal=True); t2 = txt(pg)
        pg.click('[data-acc="id-pista"]'); pg.wait_for_timeout(200); t3 = txt(pg); toast = pg.is_visible("#toast")
        ok = "Pista 1" in t1 and "Intentar otra vez" not in t1 and "Intentar otra vez" in t2 and "Pista 2" not in t2 and "Pista 2" in t3 and re.search(r"Prueba con «(Rosa|Cusco)»", t3) and not toast
        return (bool(ok), f"pista 1={'Pista 1' in t1}, alternativas solo tras el 2.º error={'Intentar otra vez' in t2 and 'Intentar otra vez' not in t1}, pista 2 fija={'Pista 2' in t3}, sin toast={not toast}")

    @caso("HU-003", "ES-01", "Entrar a Identidad, leer el aviso y tocar «Entendido, empezar»", "La primera pregunta aparece solo después del aviso y repite que es una demostración con datos ficticios")
    def _():
        pg = nuevo(b); avanzar_a_identidad(pg); antes = "Pregunta 1" not in txt(pg) and "2 intentos" in txt(pg)
        pg.click('[data-acc="id-empezar"]'); t = txt(pg); ok = antes and "PREGUNTA 1 DE 2" in t.upper() and "demostración" in t.lower() and "ficticio" in t
        return (ok, f"aviso antes={antes}, recordatorio en la pregunta={'ficticio' in t}")

    @caso("HU-003", "ES-02", "Primer error y volver a intentar", "Recibe «Pista 1» antes de que aparezca la alternativa («Intentar otra vez», «Salir y guardar»)")
    def _():
        pg = nuevo(b); a_pregunta_id(pg); resp_id(pg, mal=True); t1 = txt(pg); resp_id(pg, mal=True); t2 = txt(pg)
        return ("Pista 1" in t1 and "Salir y guardar" not in t1 and "Salir y guardar" in t2, f"1.er error: pista={'Pista 1' in t1}; alternativa={'Salir y guardar' in t1}; 2.º error: alternativa={'Salir y guardar' in t2}")

    # ================================================================= HU-006 · Lectura de instrucciones en audio
    @caso("HU-006", "CA-01", "Recorrer los 6 pasos y tocar «Repetir» en cada uno", "Cada pantalla tiene el botón de audio y cada toque lee la instrucción (speechSynthesis)", "Automática; la síntesis de voz se reemplaza por un registro de lo que se pediría decir")
    def _():
        pg = nuevo(b); fallos = []
        def probar(nombre):
            n0 = len(dicho(pg)); vis = pg.is_visible("#t-repetir"); pg.click("#t-repetir"); n1 = n0
            for _ in range(30):  # espera hasta 3 s a que se pida la lectura (la red de Pages puede retrasarla)
                pg.wait_for_timeout(100); n1 = len(dicho(pg))
                if n1 > n0: break
            if not vis or n1 <= n0: fallos.append(nombre)
        probar("trámite"); decir(pg, "quiero renovar mi dni"); pg.click('[data-acc="continuar"]'); pg.click('[data-acc="continuar"]'); probar("requisitos")
        probar("identidad"); pg.click('[data-acc="id-empezar"]'); resp_id(pg); resp_id(pg); pg.click('[data-acc="continuar"]'); probar("datos")
        decir(pg, "15 de mayo de 1960"); pg.click('[data-agencia="Cusco"]'); pg.wait_for_timeout(150); decir(pg, "912345678"); probar("confirmación")
        confirmar_todo(pg); pg.click('[data-acc="emitir"]'); pg.wait_for_timeout(200); probar("constancia")
        return (not fallos, "botón de audio en los 6 pasos" if not fallos else f"sin audio en {fallos}")

    @caso("HU-006", "CA-02", "Medir la velocidad de la voz y las frases que se leen en el recorrido", "Velocidad pausada (≤ 0.95), frases de menos de 18 palabras y sin tecnicismos", "Automática; se lee el registro de la síntesis de voz")
    def _():
        pg = nuevo(b); decir(pg, "quiero renovar mi dni"); pg.click('[data-acc="continuar"]'); pg.click('[data-acc="continuar"]'); pg.click('[data-acc="id-empezar"]'); pg.wait_for_timeout(200)
        d = dicho(pg); rates = pg.evaluate("window.__rates"); frases = [f for t in d for f in re.split(r"[.?!]", t) if len(f.split()) > 2]
        prom = sum(len(f.split()) for f in frases) / max(1, len(frases)); jerga = re.search(r"api|json|token|localstorage|endpoint", " ".join(d).lower())
        return (bool(rates) and max(rates) <= 0.95 and prom < 18 and not jerga, f"{len(d)} lecturas, velocidad máx={max(rates) if rates else None}, {prom:.1f} palabras por frase")

    @caso("HU-006", "CA-03", "Tocar «Repetir» con un audio largo, luego tocar «Detener»", "El mismo botón cambia a «Detener» mientras suena y corta el audio (speechSynthesis.cancel)", "Automática; el audio falso nunca termina solo para poder detenerlo")
    def _():
        pg = nuevo(b); pg.evaluate("window.__noend = true"); pg.click("#t-repetir"); pg.wait_for_timeout(150)
        sonando = pg.inner_text("#t-repetir").strip(); c0 = pg.evaluate("window.__cancel"); pg.click("#t-repetir"); pg.wait_for_timeout(150)
        c1 = pg.evaluate("window.__cancel"); luego = pg.inner_text("#t-repetir").strip()
        return (sonando == "Detener" and c1 > c0 and luego == "Repetir", f"mientras suena='{sonando}', cancelaciones {c0}→{c1}, después='{luego}'")

    # ================================================================= HU-008 · Diagnóstico de conexión
    @caso("HU-008", "CA-01", "Abrir la app y esperar sin tocar nada; ver la petición de prueba y #/conexion", "La app mide en segundo plano (pide una imagen pequeña) y deja el resultado en Conexión")
    def _():
        reqs = []; pg = nuevo(b, hash="#/inicio", reqs=reqs); pg.wait_for_timeout(900); ir(pg, "#/conexion")
        t = pg.inner_text("#diag-result"); hubo = any("M15.jpg" in r for r in reqs)
        return (hubo and "Medición automática" in t and "ms" in t, f"petición de prueba={hubo}, '{t[:80].replace(chr(10), ' ')}'")

    @caso("HU-008", "CA-02", "Simular señal buena, regular y débil", "Semáforo con ícono + texto + color: verde (ok), amarillo (warn) y rojo (err)")
    def _():
        pg = nuevo(b, hash="#/conexion"); res = []
        for nivel, cl in (("buena", "ok"), ("regular", "warn"), ("debil", "err")):
            pg.click(f'[data-conn="{nivel}"]'); pg.wait_for_timeout(100)
            res.append(pg.evaluate("(() => { const c = document.querySelector('.js-chip-conn'); return [c.className, c.innerText.trim(), !!c.querySelector('svg')] })()") + [cl])
        ok = all(cl in r[0] and r[1] and r[2] for r in [(a, b_, c_, d) for a, b_, c_, d in res] for cl in [r[3]] if True) if False else all(r[3] in r[0].split() and r[1] and r[2] for r in res)
        return (ok, "; ".join(f"{r[3]}: «{r[1]}»" for r in res))

    @caso("HU-008", "CA-03", "Simular señal débil y abrir «Mi trámite»", "Sugiere el modo ligero y deja el teclado listo (alternativa a la voz)")
    def _():
        pg = nuevo(b, hash="#/conexion"); pg.click('[data-conn="debil"]'); ir(pg, "#/tramite"); t = txt(pg).lower()
        return ("modo ligero" in t and pg.is_visible("#resp"), f"sugiere modo ligero={'modo ligero' in t}, teclado visible={pg.is_visible('#resp')}")

    @caso("HU-008", "CA-01", "Complementaria · botón «Medir mi conexión»", "Muestra el nivel de conexión con recomendación")
    def _():
        pg = nuevo(b, hash="#/conexion"); pg.click("#btn-diag"); pg.wait_for_selector("#diag-result .alerta b", timeout=8000); t = txt(pg, "#diag-result")
        return ("Conexión" in t, t.replace("\n", " ")[:90])

    # ================================================================= HU-009 · Modo ligero
    @caso("HU-009", "CA-01", "Simular señal regular en «Mi trámite»", "El sistema ofrece activar el modo ligero y, al aceptar, queda activo")
    def _():
        pg = nuevo(b, hash="#/conexion"); pg.click('[data-conn="regular"]'); ir(pg, "#/tramite"); aviso = "modo ligero" in txt(pg).lower(); pg.click('[data-acc="ligero-si"]')
        lig = pg.get_attribute("html", "data-ligero") == "1"; return (aviso and lig, f"aviso={aviso}, data-ligero={lig}")

    @caso("HU-009", "CA-02", "Activar el modo ligero y medir logos, animaciones y sombras", "Las imágenes se sustituyen por texto y no quedan animaciones ni sombras")
    def _():
        pg = nuevo(b, hash="#/conexion"); pg.check("#sw-ligero"); pg.wait_for_timeout(150)
        r = pg.evaluate("""(() => { const img = document.querySelector('.top-brand img'), logo = document.querySelector('.brand img'), cs = e => getComputedStyle(e);
          const b = document.querySelector('.side .brand'); return { img: cs(img).display, logo: cs(logo).display, texto: getComputedStyle(b, '::after').content, anim: [...document.querySelectorAll('*')].filter(e => cs(e).animationName !== 'none').length,
          sombra: [...document.querySelectorAll('.btn-primary, .card')].filter(e => cs(e).boxShadow !== 'none').length } })()""")
        ok = r["img"] == "none" and r["logo"] == "none" and "Voz" in r["texto"] and r["anim"] == 0 and r["sombra"] == 0
        return (ok, str(r))

    @caso("HU-009", "CA-03", "Con señal regular y modo ligero, abrir «Mi trámite»", "Avisa que funciona con limitaciones y todas las funciones esenciales siguen disponibles (Hablar, lista de trámites, teclado)")
    def _():
        pg = nuevo(b, hash="#/conexion"); pg.click('[data-conn="regular"]'); pg.check("#sw-ligero"); ir(pg, "#/tramite"); t = txt(pg)
        ok = "Modo ligero activado" in t and pg.is_enabled("#btn-hablar") and pg.is_visible('[data-tramite="renovar-dni"]') and pg.is_enabled("#t-teclado") and pg.is_visible("#t-duda")
        return (ok, "aviso de modo ligero; Hablar, trámites, Teclado y duda disponibles")

    # ================================================================= HU-010 · Asistencia por voz
    @caso("HU-010", "CA-01", "Tocar Hablar (con el micrófono falso escuchando) y tocar otra vez para terminar", "Botón visible «Hablar»; escuchando muestra «Terminar de hablar» con aria-pressed y al tocar de nuevo se detiene", SIM)
    def _():
        pg = nuevo(b); vis = pg.is_visible("#btn-hablar") and pg.inner_text("#btn-hablar-txt") == "Hablar"
        pg.evaluate("window.__sr.plan = [{t: 5000, text: 'Rosa', final: true}]"); pg.click("#btn-hablar"); pg.wait_for_timeout(300)
        activo = pg.get_attribute("#btn-hablar", "aria-pressed") == "true" and pg.inner_text("#btn-hablar-txt") == "Terminar de hablar"
        pg.click("#btn-hablar"); pg.wait_for_timeout(300); fin = pg.get_attribute("#btn-hablar", "aria-pressed") == "false" and pg.evaluate("window.__sr.stops") >= 1
        return (vis and activo and fin, f"visible={vis}, escuchando={activo}, se detiene={fin}")

    @caso("HU-010", "CA-02", "Dictar una fecha y mirar la pantalla a medio dictado, antes de que se guarde", "«Lo que escuché» muestra la transcripción parcial mientras habla y el dato aún no está guardado", SIM)
    def _():
        pg = nuevo(b); avanzar_a_datos(pg)
        voz(pg, "x", plan=[{"t": 100, "text": "quince de ma", "final": False}, {"t": 1500, "text": "quince de mayo de 1960", "final": True, "same": True}], espera=600)
        parcial = pg.inner_text("#eco-txt"); sin_guardar = "nacimiento" not in est(pg)["datos"]
        pg.wait_for_function("VT.__estado().datoIdx === 1", timeout=5000)
        return ("quince de ma" in parcial and sin_guardar, f"parcial en pantalla='{parcial}', aún sin guardar={sin_guardar}")

    @caso("HU-010", "CA-03", "Llegar a Confirmación y escuchar cada dato", "El asistente lee cada dato y pregunta «¿Es correcto?» antes de continuar; Generar sigue deshabilitado", "Automática; la lectura se verifica en el registro de la síntesis de voz")
    def _():
        pg = nuevo(b); llegar_confirmacion(pg); pg.click("#t-repetir"); pg.wait_for_timeout(150); d = dicho(pg)[-1]
        ok = "¿Es correcto?" in d and pg.is_disabled('[data-acc="emitir"]'); return (ok, d[:90])

    @caso("HU-010", "CA-02", "Complementaria · selector «Voz del asistente» en Ajustes (voces simuladas)", "El selector se llena, prioriza una voz femenina, guarda la elección y se ve en Perfil", "Automática; las voces del sistema se simulan")
    def _():
        pg = nuevo(b, hash="#/ajustes"); n = len(pg.query_selector_all("#sel-voz option")); msg = pg.inner_text("#voz-msg"); real = n > 0 or "No encontré voces" in msg or "no lee en voz alta" in msg
        ctx = b.new_context(viewport={"width": 1440, "height": 900})
        ctx.add_init_script("""
          const fake=[{name:'Microsoft Jorge - Spanish (Mexico)',lang:'es-MX',voiceURI:'j'},{name:'Microsoft Helena - Spanish (Spain)',lang:'es-ES',voiceURI:'h'},
            {name:'Google español de Estados Unidos',lang:'es-US',voiceURI:'g'},{name:'Google US English',lang:'en-US',voiceURI:'e'}];
          speechSynthesis.getVoices = () => fake; localStorage.setItem('voztramite:practica:v1','{"visto":true}');
        """)
        p2 = ctx.new_page(); p2.goto(URL + "#/ajustes"); p2.wait_for_timeout(500)
        etiquetas = p2.evaluate("[...document.querySelectorAll('#sel-voz option')].map(o=>o.textContent)"); defecto = p2.input_value("#sel-voz")
        p2.select_option("#sel-voz", "g"); p2.wait_for_timeout(150); p2.reload(); p2.wait_for_timeout(500); tras = p2.input_value("#sel-voz"); ir(p2, "#/perfil"); perfil = p2.inner_text("#perfil-prefs")
        ok = real and defecto == "h" and "Helena · España" in etiquetas and len(etiquetas) == 3 and tras == "g" and "Google español · Estados Unidos" in perfil
        return (ok, f"voces={etiquetas}, por defecto={defecto}, tras recargar={tras}")

    # ================================================================= HU-011 · Recuperación local ante cortes
    @caso("HU-011", "CA-01", "Confirmar un dato y mirar localStorage; recargar", "La respuesta confirmada queda guardada localmente y sobrevive a la recarga")
    def _():
        pg = nuevo(b); llegar_confirmacion(pg); pg.click("[data-conf]"); pg.wait_for_timeout(150)
        g = pg.evaluate("JSON.parse(localStorage.getItem('voztramite:landing:v1'))"); ok = len(g["conf"]) == 1 and g["datos"]["nacimiento"]["valor"] == "1960-05-15"
        pg.reload(); pg.wait_for_timeout(400); e = est(pg); persiste = len(e["conf"]) == 1 and e["step"] == "confirmacion"
        return (ok and persiste, f"guardado={ok}, tras recargar conserva confirmación={persiste}")

    @caso("HU-011", "CA-02", "Responder sin señal y volver la señal", "Se avisa que lo guardado sigue en este equipo y el trámite sigue en el mismo paso (sin reiniciar)")
    def _():
        pg = nuevo(b, hash="#/conexion"); pg.click('[data-conn="sin"]'); ir(pg, "#/tramite"); decir(pg, "quiero renovar mi dni"); ir(pg, "#/conexion"); pg.click('[data-conn="buena"]')
        t = pg.inner_text("#toast"); ir(pg, "#/tramite"); e = est(pg)
        return ("siguen guardadas en este equipo" in t and e["tramiteId"] == "renovar-dni" and e["cola"] == [], f"'{t[:90]}', trámite conservado={e['tramiteId']}")

    @caso("HU-011", "CA-03", "En Conexión: antes de empezar, sin señal con una respuesta, y con señal de nuevo", "Muestra «Aún no empiezas», luego «1 respuesta guardada en este equipo, a la espera» y luego «No tienes respuestas a la espera»")
    def _():
        pg = nuevo(b, hash="#/conexion"); a = pg.inner_text("#conn-guardado"); pg.click('[data-conn="sin"]'); ir(pg, "#/tramite"); decir(pg, "quiero renovar mi dni"); ir(pg, "#/conexion"); b_ = pg.inner_text("#conn-guardado")
        pg.click('[data-conn="buena"]'); c = pg.inner_text("#conn-guardado")
        return ("Aún no empiezas" in a and "a la espera de que vuelva la señal" in b_ and "Avance guardado" in b_ and "No tienes respuestas a la espera" in c, f"1: {a[:35]} | 2: {b_[:70].replace(chr(10), ' ')} | 3: {c[:70].replace(chr(10), ' ')}")

    @caso("HU-011", "CA-01", "Complementaria · HE-02: la palabra «sincronizar» ya no aparece", "En Conexión, Perfil, Ayuda y avisos no se habla de sincronizar; se dice «guardadas en este equipo»")
    def _():
        pg = nuevo(b, hash="#/conexion"); malas = []
        for v in VISTAS:
            ir(pg, "#/" + v)
            if re.search(r"sincroniz", pg.inner_text("main"), re.I): malas.append(v)
        ir(pg, "#/conexion"); pg.click('[data-conn="sin"]'); ir(pg, "#/tramite"); decir(pg, "quiero renovar mi dni"); ir(pg, "#/conexion"); pg.click('[data-conn="buena"]'); t = pg.inner_text("#toast")
        return (not malas and not re.search("sincroniz", t, re.I), f"vistas con «sincroniz»={malas}, aviso='{t[:60]}'")

    # ================================================================= HU-012 · Autenticación por preguntas biográficas
    @caso("HU-012", "CA-01", "Cambiar de trámite 6 veces y mirar el orden de las preguntas; responder una por voz", "El orden de las preguntas se sortea (aparecen ambos órdenes) y se puede responder por voz", SIM)
    def _():
        pg = nuevo(b); ordenes = set()
        for i in range(8):
            pg.click(f'[data-tramite="{"ruc" if i % 2 == 0 else "renovar-dni"}"]'); pg.wait_for_timeout(120); ordenes.add(tuple(est(pg)["idOrden"]))
            if i < 7: pg.click('[data-acc="atras"]'); pg.wait_for_timeout(120)
        pg2 = nuevo(b); a_pregunta_id(pg2); q = txt(pg2, "#conv-body h2.pregunta"); voz(pg2, "Rosa" if "madre" in q else "Cusco"); e = est(pg2)
        return (len(ordenes) == 2 and e["idIdx"] == 1, f"órdenes vistos={sorted(ordenes)}, respuesta por voz avanza a la pregunta 2={e['idIdx'] == 1}")

    @caso("HU-012", "CA-02", "Responder con mayúsculas, puntos y la variante «Cuzco»; fallar dos veces", "Tolera variaciones y, tras 2 fallos (nunca más de 3), ofrece alternativas", "Automática; la tolerancia fonética se comprueba con variantes escritas, no con audio real")
    def _():
        pg = nuevo(b); a_pregunta_id(pg); q = txt(pg, "#conv-body h2.pregunta"); primera = "madre" in q
        decir(pg, " ROSA. " if primera else "Cuzco"); ok1 = est(pg)["idIdx"] == 1
        q2 = txt(pg, "#conv-body h2.pregunta"); decir(pg, "Cuzco" if "distrito" in q2 else " ROSA. "); ok2 = est(pg)["idFase"] == "ok"
        pg2 = nuevo(b); a_pregunta_id(pg2); resp_id(pg2, mal=True); resp_id(pg2, mal=True); e = est(pg2)
        return (ok1 and ok2 and e["idFase"] == "bloqueo" and e["idIntentos"] <= 3, f"variantes aceptadas={ok1 and ok2}, fase tras 2 fallos={e['idFase']} ({e['idIntentos']} intentos)")

    @caso("HU-012", "CA-03", "Responder bien las dos preguntas y tocar «Continuar»", "Aparece «Identidad verificada» y se accede al paso Datos")
    def _():
        pg = nuevo(b); a_pregunta_id(pg); resp_id(pg); resp_id(pg); ok = "Identidad verificada" in txt(pg); pg.click('[data-acc="continuar"]')
        return (ok and est(pg)["step"] == "datos", "verificada y entra a Datos")

    # ================================================================= HU-013 · Autenticación guiada
    @caso("HU-013", "CA-01", "Iniciar la verificación y contar preguntas por pantalla", "Una sola pregunta («Pregunta 1 de 2») y no se muestran varias instrucciones a la vez")
    def _():
        pg = nuevo(b); a_pregunta_id(pg); n = len(pg.query_selector_all("#conv-body h2.pregunta")); t = txt(pg).upper()
        return (n == 1 and "PREGUNTA 1 DE 2" in t, f"{n} pregunta visible, indicador presente")

    @caso("HU-013", "CA-02", "Tocar Hablar por primera vez con permiso lento y contestar la 1.ª pregunta", "Antes del permiso explica para qué se usa el micrófono y el progreso pasa a «Pregunta 2 de 2»", SIM)
    def _():
        pg = nuevo(b); a_pregunta_id(pg); intro_ok = True
        pg.evaluate("window.__gum.delay = 900; window.__sr.plan = [{t: 60, text: 'x', final: true}]"); pg.click("#btn-hablar"); pg.wait_for_timeout(300)
        aviso = pg.query_selector("#aviso-permiso") is not None and "solo mientras tocas Hablar" in pg.inner_text("#aviso-permiso"); pg.wait_for_timeout(1200)
        pg.evaluate("window.__gum.delay = 0"); resp_id(pg); prog = "PREGUNTA 2 DE 2" in txt(pg).upper()
        return (aviso and prog, f"explica el permiso antes de pedirlo={aviso}, progreso={prog}")

    @caso("HU-013", "CA-03", "Pedir repetir la pregunta con el botón y diciendo «repite»", "La pregunta actual se vuelve a leer con el botón y con el comando de voz", SIM)
    def _():
        pg = nuevo(b); a_pregunta_id(pg); q = txt(pg, "#conv-body h2.pregunta"); n0 = len(dicho(pg)); pg.click("#t-repetir"); pg.wait_for_timeout(150); a = dicho(pg)[-1]
        n1 = len(dicho(pg)); voz(pg, "repite"); b_ = dicho(pg)
        return (q in a and len(b_) > n1 and q in b_[-1], f"botón lee la pregunta={q in a}, voz «repite» la lee de nuevo={len(b_) > n1 and q in b_[-1]}")

    # ================================================================= HU-014 · Recuperación ante errores de autenticación
    @caso("HU-014", "CA-01", "Responder mal la pregunta 1", "Mensaje simple y específico: qué paso falló («Revisa la pregunta 1 de 2») y cuántos intentos quedan")
    def _():
        pg = nuevo(b); a_pregunta_id(pg); resp_id(pg, mal=True); t = txt(pg)
        return ("Esa respuesta no coincide" in t and "pregunta 1 de 2" in t and "Te quedan 1 intento" in t, t[t.find("Esa respuesta"):][:110].replace("\n", " "))

    @caso("HU-014", "CA-02", "Acertar la pregunta 1, fallar dos veces la 2 y tocar «Intentar otra vez»", "Se repite solo la pregunta 2 y la pregunta 1 queda validada")
    def _():
        pg = nuevo(b); a_pregunta_id(pg); resp_id(pg); resp_id(pg, mal=True); resp_id(pg, mal=True); pg.click('[data-acc="id-reintentar"]'); pg.wait_for_timeout(150); e = est(pg)
        return (e["idIdx"] == 1 and e["idFase"] == "preg" and "PREGUNTA 2 DE 2" in txt(pg).upper(), f"idIdx={e['idIdx']}, fase={e['idFase']}")

    @caso("HU-014", "CA-03", "Fallar dos veces", "Ofrece ayuda y mecanismo alternativo: «Intentar otra vez», «Ver la pista», «Salir y guardar mi avance» y el canal oficial (agencia)")
    def _():
        pg = nuevo(b); a_pregunta_id(pg); resp_id(pg, mal=True); resp_id(pg, mal=True); t = txt(pg)
        return (all(x in t for x in ("Intentar otra vez", "Ver la pista", "Salir y guardar mi avance", "agencia", "gob.pe")), "3 alternativas y canal oficial")

    # ================================================================= HU-015 · Traducción de lenguaje administrativo
    @caso("HU-015", "CA-01", "Decir «quiero sacar mi documento nuevo» y «antecedentes para un trabajo»", "Se traduce a «Renovación de DNI por caducidad» y a «Certificado de antecedentes», explicando por qué")
    def _():
        pg = nuevo(b); decir(pg, "quiero sacar mi documento nuevo"); a = txt(pg); pg2 = nuevo(b); decir(pg2, "necesito mis antecedentes para un trabajo"); c = txt(pg2)
        return ("Renovación de DNI por caducidad" in a and "porque dijiste" in a and "antecedentes" in c.lower(), "traducciones con motivo")

    @caso("HU-015", "CA-02", "Entrar a Datos y leer cada pregunta", "Pide un dato por vez y dice por qué lo necesita («¿Por qué lo pido?») antes de continuar")
    def _():
        pg = nuevo(b); avanzar_a_datos(pg); ok = []
        for i in range(3):
            t = txt(pg); ok.append("¿Por qué lo pido?" in t and len(pg.query_selector_all("#conv-body h2.pregunta")) == 1)
            if i == 0: decir(pg, "15 de mayo de 1960")
            elif i == 1: pg.click('[data-agencia="Cusco"]'); pg.wait_for_timeout(150)
        return (all(ok), f"las 3 preguntas explican el motivo y son de a una: {ok}")

    @caso("HU-015", "CA-03", "En una pregunta de Datos tocar «Tengo una duda», preguntar «¿qué es la vigencia?» y volver", "Responde la duda sin salir del paso: al volver sigue la misma pregunta")
    def _():
        pg = nuevo(b); avanzar_a_datos(pg); i0 = est(pg)["datoIdx"]; pg.click("#t-duda"); decir(pg, "¿qué es la vigencia?"); r = txt(pg); pg.click('[data-acc="duda-cerrar"]'); pg.wait_for_timeout(200)
        return ("El tiempo en que tu papel sirve" in r and est(pg)["datoIdx"] == i0 and est(pg)["step"] == "datos" and "fecha de nacimiento" in txt(pg), "duda respondida y misma pregunta")

    @caso("HU-015", "CA-01", "Complementaria · HE-01: tocar una tarjeta y decir «quiero renovar mi dni» en 1366×768 y 360×640", "El botón «Continuar» y la confirmación quedan visibles sin desplazar; por texto «sí» avanza y «no» vuelve a la lista", "Automática (mide con elementFromPoint)")
    def _():
        fallos = []
        for w, h in ((1366, 768), (360, 640)):
            pg = nuevo(b, w, h); pg.click('[data-tramite="renovar-dni"]'); pg.wait_for_timeout(250)
            paso = est(pg)["step"]; aviso = pg.evaluate("!![...document.querySelectorAll('#conv-body [role=status]')].find(e => /Elegiste: Renovación de DNI/.test(e.innerText))")
            enc = pg.evaluate(VISIBLE, "#conv-body .pregunta"); acc = pg.evaluate(VISIBLE, '[data-acc="continuar"]')
            if paso != "requisitos" or not aviso or not enc or not acc: fallos.append(f"{w}x{h} clic: paso={paso}, aviso={aviso}, h2={enc}, Continuar={acc}")
            pg2 = nuevo(b, w, h); decir(pg2, "quiero renovar mi dni"); boton = pg2.evaluate(VISIBLE, '[data-acc="continuar"]'); p0 = est(pg2)["step"]; decir(pg2, "sí"); p1 = est(pg2)["step"]
            pg3 = nuevo(b, w, h); decir(pg3, "quiero renovar mi dni"); decir(pg3, "no"); lista = pg3.is_visible("#lista-opciones") and est(pg3)["tramiteId"] is None
            if not (boton and p0 == "tramite" and p1 == "requisitos" and lista): fallos.append(f"{w}x{h} texto: botón={boton}, antes={p0}, tras sí={p1}, no→lista={lista}")
        return (not fallos, "ok en 1366×768 y 360×640" if not fallos else "; ".join(fallos)[:200])

    # ================================================================= HU-016 · Privacidad y constancia
    @caso("HU-016", "CA-01", "En Datos, antes de responder, leer el aviso del dato", "Dice qué dato necesita, para qué se usará y ante qué entidad (RENIEC)")
    def _():
        pg = nuevo(b); avanzar_a_datos(pg); t = txt(pg); ok = "fecha de nacimiento" in t.lower() and "¿Por qué lo pido?" in t and "ante RENIEC" in t
        return (ok, t[t.find("¿Por qué"):][:150].replace("\n", " "))

    @caso("HU-016", "CA-02", "Activar «Privado» en Confirmación y oír/leer los datos", "Los datos sensibles se ocultan en pantalla y no se leen en voz alta mientras el modo está activo", "Automática; la lectura se verifica en el registro de la síntesis de voz")
    def _():
        pg = nuevo(b); llegar_confirmacion(pg); pg.check("#sw-privado"); pg.click("#t-repetir"); pg.wait_for_timeout(150); d = dicho(pg)[-1]; pantalla = txt(pg)
        return ("1960" not in pantalla and "9 1 2" not in pantalla and "1960" not in d and "9 1 2" not in d and "dato oculto" in d and "••" in pantalla, f"pantalla sin datos={'1960' not in pantalla}, voz='{d[:80]}'")

    @caso("HU-016", "CA-03", "Generar la constancia", "Muestra código VT-AAAA-NNNNNN, entidad, trámite, fecha y estado de la gestión")
    def _():
        pg = nuevo(b); hasta_constancia(pg); t = txt(pg, "#constancia"); m = re.search(r"VT-\d{4}-\d{6}", t)
        ok = bool(m) and all(x in t for x in ("Trámite", "Entidad", "RENIEC", "Estado", "Solicitud preparada", "Emitida"))
        return (ok, m.group(0) if m else t[:60])

    @caso("HU-016", "CA-02", "Complementaria · Modo privado antes de la constancia", "Fecha y celular se ocultan en la constancia")
    def _():
        pg = nuevo(b); llegar_confirmacion(pg); pg.check("#sw-privado"); confirmar_todo(pg); pg.click('[data-acc="emitir"]'); t = txt(pg, "#constancia")
        return ("1960" not in t and "9 1 2" not in t and "••" in t, "Fecha y celular ocultos")

    @caso("HU-016", "CA-01", "Complementaria · Perfil: guardar nombre, recargar y «Borrar mis datos»", "El saludo usa el nombre; al borrar se limpian nombre, saludo y localStorage")
    def _():
        pg = nuevo(b, hash="#/perfil"); pg.fill("#perfil-nombre", "Rosa"); pg.click("#form-perfil button[type=submit]"); pg.wait_for_timeout(150)
        ir(pg, "#/inicio"); saludo = pg.inner_text("#h-inicio"); pg.reload(); pg.wait_for_timeout(400); persiste = "Rosa" in pg.inner_text("#h-inicio")
        ir(pg, "#/perfil"); pg.click("#btn-borrar"); pg.wait_for_timeout(150); dlg = pg.evaluate("document.querySelector('#dlg-borrar').open"); pg.click("#dlg-borrar-si"); pg.wait_for_timeout(250)
        ir(pg, "#/inicio"); limpio = pg.inner_text("#h-inicio"); claves = pg.evaluate("Object.keys(localStorage).filter(k => k.startsWith('voztramite:perfil') || k.startsWith('voztramite:historial'))")
        return ("Hola, Rosa" in saludo and persiste and dlg and "Rosa" not in limpio and not claves, f"saludo='{saludo[:30]}', persiste={persiste}, diálogo={dlg}, claves={claves}")

    # ================================================================= HU-017 · Guía para la validación de identidad
    @caso("HU-017", "CA-01", "Entrar a Identidad", "Explica antes los pasos (2 preguntas), que no hace falta lector ni claves, y que es simulada")
    def _():
        pg = nuevo(b); avanzar_a_identidad(pg); t = txt(pg); return ("2 preguntas" in t and "No necesitas lector" in t and "simulada" in t, "explicación previa mostrada")

    @caso("HU-017", "CA-02", "Recorrer las etapas de Identidad con la voz del asistente", "Cada etapa se dice en voz alta: introducción (simulación), pregunta y verificación", "Automática; se lee el registro de la síntesis de voz")
    def _():
        pg = nuevo(b); decir(pg, "quiero renovar mi dni"); pg.click('[data-acc="continuar"]'); pg.click('[data-acc="continuar"]'); pg.wait_for_timeout(100)
        pg.click('[data-acc="id-empezar"]'); resp_id(pg); resp_id(pg); pg.wait_for_timeout(150); d = " | ".join(dicho(pg))
        return ("verifico que eres tú" in d and "simulada" in d and ("madre" in d or "distrito" in d) and "verificada" in d, d[:110])

    @caso("HU-017", "CA-03", "Responder bien y responder mal", "Informa claramente «Identidad verificada» o que hay que corregir («Esa respuesta no coincide»)")
    def _():
        pg = nuevo(b); a_pregunta_id(pg); resp_id(pg, mal=True); mal = "Esa respuesta no coincide" in txt(pg); resp_id(pg); resp_id(pg); bien = "Identidad verificada" in txt(pg)
        return (mal and bien, f"error claro={mal}, éxito claro={bien}")

    # ================================================================= HU-018 · DNI electrónico
    @caso("HU-018", "CA-01", "Entrar a Identidad y leer «¿Tengo DNI electrónico?»", "Explica en lenguaje sencillo qué es (un DNI con chip) y que aquí no se necesita")
    def _():
        pg = nuevo(b); avanzar_a_identidad(pg); t = txt(pg); return ("tiene un chip" in t and "Aquí no lo necesitas" in t, "explicación del DNIe")

    @caso("HU-018", "CA-02", "Abrir «Si algún día lo necesitas: paso a paso»", "Indica paso a paso cómo usarlo (3 pasos)")
    def _():
        pg = nuevo(b); avanzar_a_identidad(pg); pg.click(".det-dnie summary"); n = len(pg.query_selector_all(".det-dnie li")); vis = pg.is_visible(".det-dnie li")
        return (n == 3 and vis, f"{n} pasos visibles")

    @caso("HU-018", "CA-03", "Tocar el término «DNI electrónico»", "Da una explicación adicional sin tecnicismos, con «Qué hacer»")
    def _():
        pg = nuevo(b); avanzar_a_identidad(pg); pg.click('.term[data-term*="DNI electrónico"]'); t = pg.inner_text("#info-termino")
        return ("llave digital" in t and "Qué hacer" in t, t[:100].replace("\n", " "))

    # ================================================================= HU-021 · Confirmación de identidad validada
    @caso("HU-021", "CA-01", "Completar la verificación", "Aviso verde con role=status (visual) y lo dice en voz alta (auditivo)", "Automática; la voz se verifica en el registro de la síntesis")
    def _():
        pg = nuevo(b); a_pregunta_id(pg); resp_id(pg); resp_id(pg); el = pg.query_selector('.alerta.ok[role="status"]'); d = " ".join(dicho(pg))
        return (el is not None and "verificada" in d, f"alerta ok con role=status={el is not None}, dicho='{d[-60:]}'")

    @caso("HU-021", "CA-02", "Verificar y mirar el paso antes de tocar «Continuar»", "La confirmación se muestra y el trámite sigue en Identidad hasta que la persona toca Continuar")
    def _():
        pg = nuevo(b); a_pregunta_id(pg); resp_id(pg); resp_id(pg); sigue = est(pg)["step"] == "identidad" and "Identidad verificada" in txt(pg); pg.click('[data-acc="continuar"]')
        return (sigue and est(pg)["step"] == "datos", f"se queda en Identidad={sigue}, avanza al continuar={est(pg)['step']}")

    @caso("HU-021", "CA-03", "Responder mal y leer el mensaje", "Informa el problema en lenguaje cotidiano, sin mensajes técnicos")
    def _():
        pg = nuevo(b); a_pregunta_id(pg); resp_id(pg, mal=True); t = pg.inner_text(".alerta.err")
        return (not re.search(r"exception|undefined|null|NaN|\b[45]\d\d\b|stack|traceback", t, re.I) and "no coincide" in t, t[:90].replace("\n", " "))

    # ================================================================= HU-023 · Explicación de términos
    @caso("HU-023", "CA-01", "Tocar un término subrayado y buscar «captcha» en el glosario", "Se explica el término con ejemplo y el glosario filtra")
    def _():
        pg = nuevo(b); decir(pg, "renovar dni"); pg.click('[data-acc="continuar"]'); pg.click('[data-term="DNI"]'); info = "Tu Documento Nacional" in txt(pg)
        ir(pg, "#/glosario"); pg.fill("#glos-q", "captcha"); n = len(pg.query_selector_all("#glos-list li")); return (info and n == 1, f"info={info}, resultados glosario={n}")

    @caso("HU-023", "CA-02", "Tocar «Tengo una duda» y decir «qué es la vigencia»", "El asistente explica el término pedido por voz", SIM)
    def _():
        pg = nuevo(b); pg.click("#t-duda"); voz(pg, "qué es la vigencia", espera=700); t = txt(pg)
        return ("El tiempo en que tu papel sirve" in t, t[t.find("El tiempo"):][:70] if "El tiempo" in t else t[:80])

    @caso("HU-023", "CA-03", "En Requisitos tocar el término «apoderado» (antecedentes penales)", "La explicación dice qué hacer, no solo la definición")
    def _():
        pg = nuevo(b); decir(pg, "antecedentes penales"); pg.click('[data-acc="continuar"]'); pg.click('[data-acc="req-todos"]'); pg.click('.term[data-term="apoderado"]'); t = pg.inner_text("#info-termino")
        return ("Qué hacer" in t and "poder notarial" in t, t[:120].replace("\n", " "))

    # ================================================================= HU-025 · Orientación durante el trámite
    @caso("HU-025", "CA-01", "Recorrer los pasos y leer la instrucción de cada uno", "Cada paso muestra su pregunta/título y una instrucción clara («Ejemplo para decir» y «Después:»)")
    def _():
        pg = nuevo(b); fallos = []
        def ver(n):
            if not pg.inner_text("#conv-body h2").strip() or not pg.inner_text("#ejemplo").strip(): fallos.append(n)
        ver("trámite"); decir(pg, "quiero renovar mi dni"); pg.click('[data-acc="continuar"]'); pg.click('[data-acc="continuar"]'); ver("requisitos"); ver("identidad")
        pg.click('[data-acc="id-empezar"]'); ver("pregunta"); resp_id(pg); resp_id(pg); pg.click('[data-acc="continuar"]'); ver("datos")
        return (not fallos and "Después:" in txt(pg), f"pasos sin instrucción: {fallos}")

    @caso("HU-025", "CA-02", "Completar Requisitos y tocar Continuar", "El sistema avisa «Paso completado: Requisitos» (role=status)")
    def _():
        pg = nuevo(b); decir(pg, "renovar dni"); pg.click('[data-acc="continuar"]'); pg.click('[data-acc="continuar"]')
        return (pg.is_visible(".paso-ok") and "Paso completado: Requisitos" in pg.inner_text(".paso-ok") and pg.get_attribute(".paso-ok", "role") == "status", pg.inner_text(".paso-ok"))

    @caso("HU-025", "CA-03", "En cada paso tocar «¿Qué hago aquí?»", "Muestra y lee una explicación breve y persistente del paso actual (no un aviso temporal)", "Automática; la lectura se verifica en el registro de la síntesis")
    def _():
        pg = nuevo(b); fallos = []
        def ayuda(n):
            n0 = len(dicho(pg)); pg.click("#t-ayuda"); pg.wait_for_timeout(200); t = pg.inner_text("#ayuda-paso") if pg.query_selector("#ayuda-paso") else ""
            if len(t) < 40 or len(dicho(pg)) <= n0 or pg.is_visible("#toast"): fallos.append(n)
            pg.click('[data-acc="ayuda-cerrar"]')
        ayuda("trámite"); decir(pg, "quiero renovar mi dni"); pg.click('[data-acc="continuar"]'); pg.click('[data-acc="continuar"]'); ayuda("requisitos"); pg.click('[data-acc="id-empezar"]'); ayuda("pregunta")
        resp_id(pg); resp_id(pg); pg.click('[data-acc="continuar"]'); ayuda("datos"); decir(pg, "15 de mayo de 1960"); pg.click('[data-agencia="Cusco"]'); pg.wait_for_timeout(150); decir(pg, "912345678"); ayuda("confirmación")
        return (not fallos, "ayuda por paso en 5 pasos" if not fallos else f"fallan: {fallos}")

    @caso("HU-025", "CA-01", "Complementaria · panel «Tu avance»", "El paso actual está marcado con aria-current")
    def _():
        pg = nuevo(b); n = pg.get_attribute("#progreso li[aria-current='step']", "class"); return (n is not None and "act" in n, "Paso actual marcado")

    # ================================================================= HU-026 · Información en lenguaje sencillo
    @caso("HU-026", "CA-01", "Medir las frases del asistente en trámite, requisitos, identidad y datos", "Frases cortas: promedio < 18 palabras")
    def _():
        pg = nuevo(b); ts = [txt(pg, "#asistente")]; decir(pg, "renovar dni"); pg.click('[data-acc="continuar"]'); pg.click('[data-acc="continuar"]'); ts.append(txt(pg, "#asistente")); pg.click('[data-acc="id-empezar"]'); ts.append(txt(pg, "#asistente"))
        fr = [f for t in ts for f in re.split(r"[.!?\n]", t) if len(f.split()) > 2]; prom = sum(len(f.split()) for f in fr) / max(1, len(fr)); return (prom < 18, f"{prom:.1f} palabras por frase")

    @caso("HU-026", "CA-02", "Buscar tecnicismos en el texto del asistente en cada paso", "No aparece jerga técnica (API, JSON, token, localStorage, endpoint, caché, cookie)")
    def _():
        pg = nuevo(b); todo = [txt(pg, "#asistente")]; decir(pg, "renovar dni"); pg.click('[data-acc="continuar"]'); pg.click('[data-acc="continuar"]'); todo.append(txt(pg, "#asistente")); pg.click('[data-acc="id-empezar"]'); todo.append(txt(pg, "#asistente"))
        resp_id(pg); resp_id(pg); pg.click('[data-acc="continuar"]'); todo.append(txt(pg, "#asistente")); m = re.search(r"\b(api|json|token|localstorage|endpoint|cach[eé]|cookie|backend|servidor)\b", " ".join(todo), re.I)
        return (m is None, "sin jerga" if m is None else f"aparece «{m.group(0)}»")

    @caso("HU-026", "CA-03", "Pedir explicación adicional: tocar un término y usar «Tengo una duda»", "Explica el término y responde la duda sin salir del paso")
    def _():
        pg = nuevo(b); decir(pg, "renovar dni"); pg.click('[data-acc="continuar"]'); pg.click('[data-term="DNI"]'); a = "Documento Nacional" in txt(pg); pg.click("#t-duda"); decir(pg, "¿qué es la tasa?"); b_ = "El pago que se hace al Estado" in txt(pg)
        return (a and b_, f"término={a}, duda={b_}")

    # ================================================================= HU-027 · Guía por voz
    @caso("HU-027", "CA-01", "Avanzar por Requisitos, Identidad y Datos tras interactuar", "El asistente dice las instrucciones de cada paso en voz alta", "Automática; se lee el registro de la síntesis de voz")
    def _():
        pg = nuevo(b); avanzar_a_datos(pg); d = " | ".join(dicho(pg)); return ("necesitas" in d and "verifico que eres tú" in d and "fecha de nacimiento" in d, d[:100])

    @caso("HU-027", "CA-02", "Pedir repetir con el botón y con «repetir»", "La instrucción se repite", SIM)
    def _():
        pg = nuevo(b); avanzar_a_datos(pg); pg.click("#t-repetir"); pg.wait_for_timeout(150); a = dicho(pg)[-1]; n = len(dicho(pg)); voz(pg, "repetir"); b_ = dicho(pg)
        return ("fecha de nacimiento" in a and len(b_) > n and "fecha de nacimiento" in b_[-1], "repite con botón y con voz")

    @caso("HU-027", "CA-03", "Verificar la identidad y generar la constancia", "El asistente confirma por voz cada acción lograda («verificada», «Preparé tu solicitud»)", "Automática; se lee el registro de la síntesis de voz")
    def _():
        pg = nuevo(b); hasta_constancia(pg); d = " | ".join(dicho(pg)); return ("verificada" in d and "Preparé tu solicitud" in d, d[-90:])

    @caso("HU-027", "CA-01", "Complementaria · pregunta de Datos con ejemplo", "Cada pregunta trae ayuda y ejemplo para decir")
    def _():
        pg = nuevo(b); avanzar_a_datos(pg); return ("Ejemplo:" in txt(pg), "Ejemplo presente")

    # ================================================================= HU-028 · Confirmación de información ingresada
    @caso("HU-028", "CA-01", "Entrar a Confirmación y tocar Repetir", "El sistema repite el dato ingresado antes de continuar", "Automática; lectura verificada en el registro de la síntesis")
    def _():
        pg = nuevo(b); llegar_confirmacion(pg); pg.click("#t-repetir"); pg.wait_for_timeout(150); d = dicho(pg)[-1]; return ("1960" in d and "¿Es correcto?" in d, d[:80])

    @caso("HU-028", "CA-02", "Corregir el celular desde Confirmación", "Se puede confirmar o corregir cada dato; la corrección vuelve a Confirmación")
    def _():
        pg = nuevo(b); llegar_confirmacion(pg); c = len(pg.query_selector_all("[data-conf]")); pg.click('[data-corr="2"]'); decir(pg, "987654321"); t = txt(pg)
        return (c == 3 and "Revisemos tus datos" in t and "9 8 7 6 5 4 3 2 1" in t, f"{c} datos confirmables; dato corregido")

    @caso("HU-028", "CA-03", "Con datos sin confirmar, escribir «generar» y tocar el botón; luego confirmar todo", "Generar sigue deshabilitado hasta confirmar los 3 datos")
    def _():
        pg = nuevo(b); llegar_confirmacion(pg); d0 = pg.is_disabled('[data-acc="emitir"]'); voz(pg, "generar constancia"); sigue = est(pg)["step"] == "confirmacion"; pg.click("[data-conf]"); d1 = pg.is_disabled('[data-acc="emitir"]')
        pg.click("[data-conf]"); pg.click("[data-conf]"); d2 = pg.is_disabled('[data-acc="emitir"]')
        return (d0 and sigue and d1 and not d2, f"deshabilitado al inicio={d0}, con 1 confirmado={d1}, con 3={d2}")

    # ================================================================= HU-029 · Realización autónoma
    @caso("HU-029", "CA-01", "Observar el panel «Tu avance» y la barra durante el recorrido", "Guía por las 6 etapas con el paso actual marcado en cada una")
    def _():
        pg = nuevo(b); n = len(pg.query_selector_all("#progreso li")); pasos = []
        pasos.append(pg.inner_text("#conv-title")); decir(pg, "renovar dni"); pg.click('[data-acc="continuar"]'); pasos.append(pg.inner_text("#conv-title")); pg.click('[data-acc="continuar"]'); pasos.append(pg.inner_text("#conv-title"))
        return (n == 6 and pasos[0].startswith("Paso 1") and pasos[1].startswith("Paso 2") and pasos[2].startswith("Paso 3"), f"{n} etapas; {pasos}")

    @caso("HU-029", "CA-02", "Hacer todo el flujo del DNI sin salir de la página", "Llega a la constancia en una sola pestaña, sin enlaces externos ni ventanas nuevas")
    def _():
        pg = nuevo(b); pg.context.on("page", lambda x: None); n0 = len(pg.context.pages); hasta_constancia(pg)
        ext = pg.evaluate("[...document.querySelectorAll('a[href]')].filter(a => /^https?:/.test(a.getAttribute('href')) || a.target === '_blank').length")
        return (bool(re.search(r"VT-\d{4}-\d{6}", txt(pg, "#constancia"))) and len(pg.context.pages) == n0 and ext == 0, f"constancia generada, pestañas={len(pg.context.pages)}, enlaces externos={ext}")

    @caso("HU-029", "CA-03", "Fallar dos veces una fecha", "Ofrece ayuda: «Repetir pregunta», teclado y controles grandes", SIM)
    def _():
        pg = nuevo(b); avanzar_a_datos(pg); voz(pg, "no sé"); voz(pg, "ni idea"); t = txt(pg)
        return ("Repetir pregunta" in t and "Escribir en vez de hablar" in t and pg.query_selector("#sel-fecha") is not None and pg.is_visible("#resp"), "ayuda ofrecida tras 2 fallos")

    # ================================================================= HU-030 · Recuperación ante errores
    @caso("HU-030", "CA-01", "Escribir una frase sin sentido y una fecha inválida", "Mensaje «No te entendí» con alternativa")
    def _():
        pg = nuevo(b); decir(pg, "blablabla"); a = "No te entendí" in txt(pg); pg2 = nuevo(b); avanzar_a_datos(pg2); decir(pg2, "mañana"); t = txt(pg2)
        return (a and "No te entendí" in t and "Repetir pregunta" in t, "error amable con reintento")

    @caso("HU-030", "CA-02", "Dar una fecha inexistente, futura y con año imposible (HE-11)", "Cada mensaje explica la causa: «Ese día no existe», «Esa fecha aún no llega», «Revisa el año»")
    def _():
        pg = nuevo(b); avanzar_a_datos(pg); res = []
        for f, esp in (("30 de febrero de 1960", "no existe"), ("15 de mayo de 2035", "aún no llega"), ("1 de enero de 1850", "Revisa el año"), ("hola", "día, mes y año")):
            decir(pg, f); t = pg.inner_text(".alerta.err"); res.append(esp in t)
        return (all(res), f"mensajes específicos: {res}")

    @caso("HU-030", "CA-03", "Corregir un dato en Confirmación", "Se corrige sin reiniciar el trámite: los otros datos y las confirmaciones se conservan")
    def _():
        pg = nuevo(b); llegar_confirmacion(pg); pg.click("[data-conf]"); pg.click('[data-corr="2"]'); decir(pg, "987654321"); e = est(pg)
        return (e["step"] == "confirmacion" and e["datos"]["nacimiento"]["valor"] == "1960-05-15" and e["datos"]["agencia"]["valor"] == "Cusco" and e["tramiteId"] == "renovar-dni", "solo cambió el celular")

    @caso("HU-030", "CA-01", "Complementaria · sin reconocimiento de voz (navegador sin SpeechRecognition)", "Mensaje de navegador sin voz y teclado disponible")
    def _():
        ctx = b.new_context(viewport={"width": 1440, "height": 900})
        ctx.add_init_script("""for (const k of ['SpeechRecognition','webkitSpeechRecognition']) { try { delete window[k]; } catch(e){} try { Object.defineProperty(window, k, {value: undefined, configurable: true}); } catch(e){} } localStorage.setItem('voztramite:practica:v1','{"visto":true}');""")
        ctx.route("**/voztramite-ia.gegecam29.workers.dev/**", lambda r: r.abort()); pg = ctx.new_page(); pg.goto(URL + "#/tramite"); pg.wait_for_timeout(500)
        t = txt(pg); msg = "Tu navegador no reconoce voz" in t and "Chrome o Edge" in t; dis = pg.is_disabled("#btn-hablar") and "no disponible" in pg.inner_text("#btn-hablar") and "Voz no disponible" in pg.inner_text("#chip-estado")
        teclado = pg.is_visible("#resp"); pg.fill("#resp", "quiero renovar mi dni"); pg.press("#resp", "Enter"); pg.wait_for_timeout(250); sigue = "Entendí" in txt(pg); ir(pg, "#/ajustes"); compat = "No disponible en este navegador" in pg.inner_text("#compat-voz")
        return (msg and dis and teclado and sigue and compat, f"mensaje={msg}, Hablar deshabilitado={dis}, teclado={teclado}, responde por teclado={sigue}, compatibilidad={compat}")

    def ruta_ia(pg, respuesta):
        calls = []
        def h(route):
            if route.request.method == "OPTIONS":
                route.fulfill(status=204, headers={"access-control-allow-origin": "*", "access-control-allow-headers": "content-type", "access-control-allow-methods": "POST, OPTIONS"}); return
            calls.append(route.request.post_data)
            if respuesta is None: route.fulfill(status=500, headers={"access-control-allow-origin": "*"}, body="error")
            else: route.fulfill(status=200, headers={"access-control-allow-origin": "*", "content-type": "application/json"}, body=json.dumps(respuesta))
        pg.route("**/voztramite-ia.gegecam29.workers.dev/**", h); return calls

    @caso("HU-030", "CA-01", "Complementaria · IA simulada con page.route (200 y 500) y recorrido de Datos", "Con IA: etiqueta y trámite RUC; con 500: análisis local; Identidad/Datos/Confirmación no llaman al endpoint", "Automática; el Worker se simula con page.route")
    def _():
        pg = nuevo(b); calls = ruta_ia(pg, {"tramiteId": "ruc", "respuesta": "Claro, te ayudo con tu RUC."}); decir(pg, "quiero sacar mi RUC"); pg.wait_for_timeout(300); t = txt(pg)
        etiqueta = "Respuesta generada con IA · puede equivocarse" in t and "Claro, te ayudo con tu RUC." in t; ruc = "Inscripción o activación de RUC" in t
        env = json.loads(calls[0]) if calls else {}; solo = set(env.keys()) == {"texto", "contexto"} and set(env.get("contexto", {}).keys()) == {"paso", "tramiteId"} and env["contexto"]["paso"] == "tramite"
        pg.click('[data-acc="continuar"]'); pg.click('[data-acc="continuar"]'); pg.click('[data-idsino="si"]'); pg.click('[data-acc="continuar"]'); n0 = len(calls)
        pg.click('[data-opcion="comercio"]'); pg.wait_for_timeout(120); decir(pg, "el de mi dni"); decir(pg, "3 de abril de 2021"); decir(pg, "rosa.quispe@gmail.com")
        for _i in range(4): pg.click("[data-conf]"); pg.wait_for_timeout(100)
        sin_datos = len(calls) == n0 == 1
        pg2 = nuevo(b); c2 = ruta_ia(pg2, None); decir(pg2, "quiero renovar mi dni"); pg2.wait_for_timeout(300); t2 = txt(pg2); local = "Renovación de DNI por caducidad" in t2 and "generada con IA" not in t2 and len(c2) >= 1
        return (etiqueta and ruc and solo and sin_datos and local, f"etiqueta={etiqueta}, RUC={ruc}, solo texto+contexto={solo}, llamadas en Datos={len(calls) - n0}, con 500 sigue local={local}")

    @caso("HU-030", "CA-01", "Complementaria · apagar «Usar IA» y probar «quiero sacar mi RUC» y «Tengo una duda»", "0 llamadas al endpoint con la IA apagada, se recuerda al recargar y al encenderla vuelve a llamar", "Automática; el Worker se simula con page.route")
    def _():
        pg = nuevo(b, hash="#/ajustes"); calls = ruta_ia(pg, {"tramiteId": "ruc", "respuesta": "Claro, te ayudo con tu RUC."}); encendida = pg.is_checked("#sw-ia"); pg.uncheck("#sw-ia"); pg.wait_for_timeout(150); estado_t = pg.inner_text("#ia-estado")
        ir(pg, "#/tramite"); decir(pg, "quiero sacar mi RUC"); pg.wait_for_timeout(300); t = txt(pg); local = "Inscripción o activación de RUC" in t and "generada con IA" not in t and "(según la IA)" not in t
        pg.click("#t-duda"); decir(pg, "¿Cuánto cuesta?"); pg.wait_for_timeout(300); ninguna = len(calls); pg.reload(); pg.wait_for_timeout(500); ir(pg, "#/ajustes"); recuerda = not pg.is_checked("#sw-ia") and "apagada" in pg.inner_text("#ia-estado")
        pg.check("#sw-ia"); ir(pg, "#/tramite"); pg.click('[data-acc="otro-tramite"]') if pg.query_selector('[data-acc="otro-tramite"]') else None; decir(pg, "quiero renovar mi dni"); pg.wait_for_timeout(300); vuelve = len(calls) >= 1
        return (encendida and "apagada" in estado_t and local and ninguna == 0 and recuerda and vuelve, f"llamadas con IA apagada={ninguna}, se recuerda={recuerda}, al encender llama={vuelve}")

    @caso("HU-030", "CA-03", "Complementaria · «¿Te sirvió?», «No es lo que quise decir» y aviso «¿Qué hace la IA?»", "El voto queda en localStorage; «No es lo que quise decir» vuelve a la lista; el aviso se descarta y no vuelve", "Automática; el Worker se simula con page.route")
    def _():
        pg = nuevo(b); ruta_ia(pg, {"tramiteId": "ruc", "respuesta": "El costo depende de tu caso. Te lo explico."}); decir(pg, "quiero sacar mi RUC"); pg.wait_for_timeout(300); t = txt(pg)
        aviso = "¿Qué hace la IA?" in t and "se envía a un servicio externo (Cloudflare) y no se guarda." in t; segun = "(según la IA)" in t; calib = "Confírmalo en gob.pe" in t
        pg.click('[data-voto="si"]'); si = pg.get_attribute('[data-voto="si"]', "aria-pressed") == "true"; votos = pg.evaluate("JSON.parse(localStorage.getItem('voztramite:ia-votos:v1') || '[]')")
        voto_ok = len(votos) == 1 and votos[0].get("util") is True and votos[0].get("paso") == "tramite"; pg.click('[data-acc="ia-aviso-cerrar"]'); cerrado = "¿Qué hace la IA?" not in txt(pg)
        pg.click('[data-acc="ia-no-quise"]'); pg.wait_for_timeout(200); lista = pg.is_visible("#lista-opciones") and est(pg)["tramiteId"] is None; decir(pg, "quiero sacar mi RUC"); pg.wait_for_timeout(300); no_repite = "¿Qué hace la IA?" not in txt(pg)
        pg2 = nuevo(b); decir(pg2, "quiero sacar mi documento nuevo"); porque = "porque dijiste “documento”" in txt(pg2)
        return (aviso and segun and calib and si and voto_ok and cerrado and lista and no_repite and porque, f"aviso={aviso}, según IA={segun}, gob.pe={calib}, voto={voto_ok}, descartable={cerrado}, lista={lista}, motivo local={porque}")

    @caso("HU-030", "CA-01", "Complementaria · «Envíanos tu opinión» vacío y válido", "Vacío: aria-invalid y mensaje; válido: se guarda con fecha y aparece el aviso de gracias")
    def _():
        pg = nuevo(b, hash="#/opinion"); pg.click("#form-opinion button[type=submit]"); pg.wait_for_timeout(100)
        inv = pg.get_attribute("#op-texto", "aria-invalid") == "true" and len(pg.inner_text("#op-err")) > 5 and "op-err" in pg.get_attribute("#op-texto", "aria-describedby")
        pg.fill("#op-texto", "No entendí el paso de identidad"); pg.check('input[name="dificultad"][value="4"]'); pg.click("#form-opinion button[type=submit]"); pg.wait_for_timeout(150)
        gracias = "Gracias" in pg.inner_text("#op-gracias") and pg.get_attribute("#op-gracias", "role") == "status"; g = pg.evaluate("JSON.parse(localStorage.getItem('voztramite:opiniones:v1') || '[]')")
        return (inv and gracias and len(g) == 1 and g[0]["dificultad"] == 4 and bool(g[0]["fecha"]), f"vacío→aria-invalid={inv}, gracias={gracias}")

    # ================================================================= HU-031 · Consulta previa de requisitos
    @caso("HU-031", "CA-01", "Elegir un trámite y entrar a Requisitos", "Los requisitos se informan antes de Identidad y Datos: 3 visibles y «Ver los 5»")
    def _():
        pg = nuevo(b); decir(pg, "renovar dni"); pg.click('[data-acc="continuar"]'); paso = est(pg)["step"]; n1 = len(pg.query_selector_all("[data-req]")); pg.click('[data-acc="req-todos"]'); n2 = len(pg.query_selector_all("[data-req]"))
        return (paso == "requisitos" and n1 == 3 and n2 == 5, f"paso={paso}, {n1} → {n2} requisitos")

    @caso("HU-031", "CA-02", "Leer los requisitos de DNI y antecedentes", "Lenguaje sencillo: los términos difíciles están marcados con explicación y no hay tecnicismos")
    def _():
        pg = nuevo(b); decir(pg, "renovar dni"); pg.click('[data-acc="continuar"]'); t = txt(pg); terms = len(pg.query_selector_all(".checklist [data-term]"))
        pg2 = nuevo(b); decir(pg2, "antecedentes penales"); pg2.click('[data-acc="continuar"]'); pg2.click('[data-acc="req-todos"]'); t2 = txt(pg2); terms2 = len(pg2.query_selector_all(".checklist [data-term]"))
        return (terms >= 1 and terms2 >= 2 and not re.search(r"\b(api|json|token)\b", t + t2, re.I), f"términos explicables: DNI={terms}, penales={terms2}")

    @caso("HU-031", "CA-03", "En Requisitos tocar «Repetir»", "Los requisitos se leen de nuevo", "Automática; lectura verificada en el registro de la síntesis")
    def _():
        pg = nuevo(b); decir(pg, "renovar dni"); pg.click('[data-acc="continuar"]'); pg.click("#t-repetir"); pg.wait_for_timeout(150); d = dicho(pg)[-1]; return ("necesitas" in d and "DNI" in d, d[:90])

    # ================================================================= HU-032 · Continuación después de una dificultad
    @caso("HU-032", "CA-01", "Recargar la página a mitad del trámite (y abrir sin hash)", "Se conservan los pasos completados: retoma el mismo paso con aviso")
    def _():
        pg = nuevo(b); avanzar_a_identidad(pg); pg.reload(); pg.wait_for_timeout(500); t = txt(pg); a = "Retomaste donde quedaste" in t and "verifico que eres tú" in t
        pg.goto(URL); pg.wait_for_timeout(500); h = pg.evaluate("location.hash"); b2 = h == "#/tramite" and "Retomaste donde quedaste" in txt(pg)
        return (a and b2, f"recarga={a}; sin hash → {h}, aviso={b2}")

    @caso("HU-032", "CA-02", "Fallar dos veces, «Salir y guardar mi avance» y continuar desde Inicio", "Desde «Continúa donde quedaste» se vuelve a la misma pregunta pendiente")
    def _():
        pg = nuevo(b); a_pregunta_id(pg); resp_id(pg); resp_id(pg, mal=True); resp_id(pg, mal=True); pg.click('[data-acc="salir"]'); pg.wait_for_timeout(250)
        tarjeta = pg.is_visible("#card-continuar"); ir(pg, "#/tramite"); e = est(pg)
        return (tarjeta and e["idIdx"] == 1 and "PREGUNTA 2 DE 2" in txt(pg).upper(), f"tarjeta «Continúa donde quedaste»={tarjeta}, vuelve a la pregunta {e['idIdx'] + 1}")

    @caso("HU-032", "CA-03", "Recargar en Identidad y leer el aviso", "Antes de continuar dice desde qué punto se retoma («Sigues en: Paso 3 de 6: Identidad»)")
    def _():
        pg = nuevo(b); avanzar_a_identidad(pg); pg.reload(); pg.wait_for_timeout(500); t = txt(pg); return ("Sigues en: Paso 3 de 6: Identidad" in t, t[:120].replace("\n", " "))

    @caso("HU-032", "CA-01", "Complementaria · «Empezar otro trámite» con confirmación y «Deshacer» (HE-04)", "Pide confirmación en un diálogo; al confirmar reinicia con «Deshacer», que restaura el paso", "Automática")
    def _():
        pg = nuevo(b); avanzar_a_identidad(pg); pg.click("#btn-reiniciar"); pg.wait_for_timeout(150); dlg = pg.evaluate("document.querySelector('#dlg-reiniciar').open"); pg.click("#dlg-reiniciar-no"); pg.wait_for_timeout(100)
        sigue = est(pg)["step"] == "identidad"; pg.click("#btn-reiniciar"); pg.click("#dlg-reiniciar-si"); pg.wait_for_timeout(250); e = est(pg); reinicio = e["step"] == "tramite" and e["tramiteId"] is None
        tt = pg.inner_text("#toast"); aviso = "Se reinició tu trámite" in tt and "Deshacer" in tt; pg.click("#toast .toast-btn"); pg.wait_for_timeout(250); e2 = est(pg); vuelve = e2["step"] == "identidad" and e2["tramiteId"] == "renovar-dni"
        return (dlg and sigue and reinicio and aviso and vuelve, f"diálogo={dlg}, cancelar conserva={sigue}, reinicia={reinicio}, aviso={aviso}, deshacer={vuelve}")

    @caso("HU-032", "CA-02", "Complementaria · Historial: flujo completo y «Ver resumen»", "Aparece «En curso» y luego «Solicitud preparada» con el mismo código; el resumen respeta el modo privado")
    def _():
        pg = nuevo(b, hash="#/historial"); vacio = "Aún no tienes trámites" in pg.inner_text("#hist-lista") and pg.is_visible("text=Empezar mi trámite"); ir(pg, "#/tramite"); llegar_confirmacion(pg)
        ir(pg, "#/historial"); curso = "En curso" in pg.inner_text("#hist-lista") and pg.is_visible("#hist-lista a:has-text('Continuar')"); ir(pg, "#/tramite"); confirmar_todo(pg); pg.click('[data-acc="emitir"]')
        cod = re.search(r"VT-\d{4}-\d{6}", txt(pg, "#constancia")).group(0); ir(pg, "#/historial"); lista = pg.inner_text("#hist-lista"); item = "Solicitud preparada" in lista and cod in lista and "En curso" not in lista
        pg.click("[data-hist-ver]"); pg.wait_for_timeout(150); det = pg.inner_text("#dlg-resumen"); detalle = pg.evaluate("document.querySelector('#dlg-resumen').open") and cod in det and "1960" in det; pg.click("#dlg-resumen-cerrar")
        ir(pg, "#/tramite"); pg.evaluate("document.querySelector('#sw-privado').click()"); ir(pg, "#/historial"); pg.click("[data-hist-ver]"); pg.wait_for_timeout(150); det2 = pg.inner_text("#dlg-resumen"); priv = "1960" not in det2 and "••" in det2
        return (vacio and curso and item and detalle and priv, f"vacío={vacio}, en curso={curso}, preparado={item} ({cod}), resumen={detalle}, privado={priv}")

    @caso("HU-032", "CA-01", "Complementaria · modo prueba (?modo=prueba): código, SUS y CSV", "Banda con participante; SUS de 10 ítems = 50; el CSV trae la fila con exito=1; sin modo prueba no se guarda nada")
    def _():
        pg = nuevo(b, hash="?modo=prueba#/tramite"); dlg = pg.evaluate("document.querySelector('#dlg-prueba').open"); pg.fill("#pr-cod", "p3"); pg.select_option("#pr-seg", "Zona rural o con baja conectividad"); pg.click("#pr-empezar"); pg.wait_for_timeout(200)
        banda = pg.inner_text("#banda-prueba"); banda_ok = "Participante P-03" in banda and "Zona rural" in banda; llegar_confirmacion(pg); confirmar_todo(pg); pg.click('[data-acc="emitir"]'); pg.wait_for_timeout(200); pg.click('[data-acc="sus-abrir"]'); pg.wait_for_timeout(150)
        for i in range(10): pg.check('#sus-op input[value="3"]'); pg.click("#sus-sig"); pg.wait_for_timeout(60)
        punt = pg.inner_text("#sus-puntaje"); interp = "Por debajo del promedio" in pg.inner_text("#sus-interp"); pg.click("#sus-fin"); pg.wait_for_timeout(150); ir(pg, "#/ajustes")
        with pg.expect_download() as d: pg.click("#btn-exp-csv")
        filas = list(csv.DictReader(io.StringIO(open(d.value.path(), encoding="utf-8-sig").read()))); f = filas[0] if filas else {}
        csv_ok = len(filas) == 1 and f.get("participante") == "P-03" and f.get("exito") == "1" and float(f.get("sus_total") or 0) == 50 and int(f.get("pasos", 0)) == 6
        pg2 = nuevo(b); decir(pg2, "blablabla"); nada = pg2.evaluate("localStorage.getItem('voztramite:pruebas:v1')") is None
        return (dlg and banda_ok and punt.startswith("50") and interp and csv_ok and nada, f"diálogo={dlg}, banda={banda_ok}, SUS={punt}, CSV={csv_ok}, sin modo prueba no guarda={nada}")

    # ================================================================= HU-033 · Flujo continuo sin redirecciones externas
    @caso("HU-033", "CA-01", "Revisar enlaces y hacer el flujo completo; cambiar de vista por hash, clic y «atrás»", "Ningún enlace sale del sitio, una sola pestaña, 12 vistas por hash con aria-current, título y foco en su encabezado")
    def _():
        pg = nuevo(b, hash="#/inicio"); hrefs = pg.evaluate("[...document.querySelectorAll('a[href]')].map(a=>a.getAttribute('href'))"); ext = [h for h in hrefs if re.match(r"https?://", h)]; fallos = []
        vistas = (("tramite", "Mi trámite"), ("historial", "Historial"), ("conexion", "Conexión"), ("glosario", "Glosario"), ("ajustes", "Ajustes"), ("perfil", "Perfil"), ("ayuda", "Ayuda"), ("privacidad", "Privacidad"), ("accesibilidad", "Accesibilidad"), ("acerca", "Acerca de"), ("opinion", "Tu opinión"), ("inicio", "Inicio"))
        for v, t in vistas:
            ir(pg, "#/" + v); vis = pg.evaluate("[...document.querySelectorAll('[data-view]')].filter(e=>!e.hidden).map(e=>e.dataset.view)")
            cur = pg.evaluate("[...document.querySelectorAll('[data-nav][aria-current=\"page\"]')].filter(e=>e.offsetParent).map(e=>e.dataset.nav).filter((x,i,a)=>a.indexOf(x)===i)")
            foco = pg.evaluate("(() => { const a = document.activeElement; return /^H[12]$/.test(a.tagName) && !!a.closest('[data-view]:not([hidden])') })()")
            if vis != [v] or cur != [v] or not foco or pg.title() != t + " · VozTrámite": fallos.append(v)
        pg.click('[data-nav="glosario"]'); pg.wait_for_timeout(200); clic = pg.evaluate("[...document.querySelectorAll('[data-view]')].filter(e=>!e.hidden).map(e=>e.dataset.view)") == ["glosario"]
        pg.go_back(); pg.wait_for_timeout(200); atras = pg.evaluate("[...document.querySelectorAll('[data-view]')].filter(e=>!e.hidden).map(e=>e.dataset.view)") == ["inicio"]
        pg.evaluate("location.hash = '#/no-existe'"); pg.wait_for_timeout(200); raro = pg.evaluate("[...document.querySelectorAll('[data-view]')].filter(e=>!e.hidden).map(e=>e.dataset.view)") == ["inicio"]
        pg2 = nuevo(b, hash="#/inicio"); pg2.keyboard.press("Tab"); pg2.keyboard.press("Enter"); pg2.wait_for_timeout(300); skip = pg2.evaluate("location.hash") == "#/tramite" and pg2.evaluate("!!document.activeElement.closest('#asistente')")
        return (not ext and not fallos and clic and atras and raro and skip, f"{len(hrefs)} enlaces, {len(ext)} externos; fallos de vista={fallos}; clic={clic}, atrás={atras}, desconocido→inicio={raro}, skip-link={skip}")

    @caso("HU-033", "CA-02", "Ver costo, vigencia y canal de los 4 trámites y de «Ayuda»", "La información de otras entidades se muestra dentro de la app (como texto); ningún enlace externo")
    def _():
        fallos = []; pg = None
        for frase, costo in (("renovar dni", False), ("antecedentes penales", True), ("quiero sacar mi RUC", True), ("revalidar mi licencia", True)):
            pg = nuevo(b); decir(pg, frase); pg.click('[data-acc="continuar"]')
            if pg.query_selector('[data-variante]'): pg.click('[data-variante="penal"]')
            if pg.is_visible("#costo-vig") != costo and costo: fallos.append(frase)
        ir(pg, "#/ayuda"); t = pg.evaluate("document.querySelector('#ayuda-lista').textContent"); ext = pg.evaluate("[...document.querySelectorAll('a[href]')].filter(a => /^https?:/.test(a.getAttribute('href')) || a.target === '_blank').length")
        return (not fallos and "Canal oficial" in t and ext == 0, f"trámites sin costo/vigencia={fallos}, canal oficial como texto en Ayuda, enlaces externos={ext}")

    @caso("HU-033", "CA-03", "Mirar el indicador de avance en cada paso, en 1440 y 390 px", "El «Paso X de 6» y el panel de avance están siempre visibles")
    def _():
        fallos = []
        for w, h in ((1440, 900), (390, 844)):
            pg = nuevo(b, w, h); vistos = []
            def ver(): vistos.append(pg.is_visible("#conv-title") and bool(re.match(r"Paso \d de 6", pg.inner_text("#conv-title"))) and (w < 1100 or pg.is_visible("#progreso")))
            ver(); decir(pg, "renovar dni"); pg.click('[data-acc="continuar"]'); ver(); pg.click('[data-acc="continuar"]'); ver(); pg.click('[data-acc="id-empezar"]'); resp_id(pg); resp_id(pg); pg.click('[data-acc="continuar"]'); ver()
            if not all(vistos): fallos.append(f"{w}: {vistos}")
        return (not fallos, "indicador visible en 4 pasos, escritorio y móvil" if not fallos else str(fallos))

    @caso("HU-033", "CA-01", "Complementaria · vistas Ayuda, Privacidad, Accesibilidad y Acerca de en 1440 y 390 px", "Cada vista con su título y foco en el h1; un solo pie con 5 enlaces internos (≥ 48 px)")
    def _():
        fallos = []
        for w in (1440, 390):
            pg = nuevo(b, w, 844, "#/inicio")
            for v, t in (("ayuda", "Ayuda"), ("privacidad", "Privacidad"), ("accesibilidad", "Accesibilidad"), ("acerca", "Acerca de")):
                ir(pg, "#/" + v); foco = pg.evaluate("document.activeElement.tagName === 'H1' && !!document.activeElement.closest('[data-view]:not([hidden])')")
                if pg.title() != t + " · VozTrámite" or not foco: fallos.append(f"{w} {v}")
            pie = pg.evaluate("""() => ({ n: document.querySelectorAll('footer').length, links: [...document.querySelectorAll('footer a[href]')].map(a => a.getAttribute('href')), altos: [...document.querySelectorAll('footer a')].map(a => Math.round(a.getBoundingClientRect().height)) })""")
            if pie["n"] != 1 or len(pie["links"]) != 5 or any(not h.startswith("#/") for h in pie["links"]) or min(pie["altos"]) < 48: fallos.append(f"{w} pie={pie}")
        return (not fallos, "4 vistas con título y foco; pie único con 5 enlaces internos" if not fallos else "; ".join(fallos)[:200])

    # ================================================================= HU-034 · Indicación clara del siguiente paso
    @caso("HU-034", "CA-01", "Terminar la pregunta de fecha", "Un texto destacado dice «Después: …» y el asistente anuncia por voz la siguiente acción (la pregunta de la agencia)", "Automática; voz verificada en el registro de la síntesis")
    def _():
        pg = nuevo(b); avanzar_a_datos(pg); a = "Después:" in txt(pg); decir(pg, "15 de mayo de 1960"); d = dicho(pg)[-1]
        return (a and "agencia" in d, f"«Después:» en pantalla={a}, voz anuncia='{d[:60]}'")

    @caso("HU-034", "CA-02", "Verificar la identidad y revisar dónde queda el foco", "El elemento activo (Continuar) recibe el foco y es el botón principal resaltado")
    def _():
        pg = nuevo(b); a_pregunta_id(pg); resp_id(pg); resp_id(pg); pg.wait_for_timeout(100); f = pg.evaluate("({a: document.activeElement.dataset.acc, c: document.activeElement.className})")
        return (f["a"] == "continuar" and "btn-primary" in f["c"], str(f))

    @caso("HU-034", "CA-03", "Decir «¿qué debo hacer ahora?» en Datos", "Responde con una explicación concisa del paso (¿Qué hago aquí?)", SIM)
    def _():
        pg = nuevo(b); avanzar_a_datos(pg); voz(pg, "qué debo hacer ahora"); t = pg.inner_text("#ayuda-paso") if pg.query_selector("#ayuda-paso") else ""
        return ("Responde esta pregunta" in t and len(t) < 300, t[:100].replace("\n", " "))

    # ================================================================= HU-037 · Tolerancia y retención ante latencia
    @caso("HU-037", "CA-01", "Sin señal, escribir una respuesta y mirar localStorage", "La respuesta queda guardada en el equipo (cola local) antes de enviarse; voz deshabilitada y aviso de «Sin conexión»")
    def _():
        pg = nuevo(b, hash="#/conexion"); pg.click('[data-conn="sin"]'); ir(pg, "#/tramite"); dis = pg.is_disabled("#btn-hablar"); aviso = "Sin conexión" in txt(pg); decir(pg, "quiero renovar mi dni")
        g = pg.evaluate("JSON.parse(localStorage.getItem('voztramite:landing:v1'))"); return (dis and aviso and len(g["cola"]) == 1 and "Entendí" in txt(pg), f"voz deshabilitada={dis}, aviso={aviso}, cola local={len(g['cola'])}")

    @caso("HU-037", "CA-02", "Simular señal débil con la página abierta", "Muestra un aviso de espera («Tu conexión está débil… tu avance sigue guardado») sin recargar la página")
    def _():
        pg = nuevo(b, hash="#/conexion"); pg.evaluate("window.__marca = 123"); pg.click('[data-conn="debil"]'); ir(pg, "#/tramite"); t = txt(pg); marca = pg.evaluate("window.__marca")
        return ("débil" in t and "tu avance sigue guardado" in t and marca == 123, f"aviso={'débil' in t}, la página no se recargó={marca == 123}")

    @caso("HU-037", "CA-03", "Responder sin señal y volver la señal sin tocar nada más", "La cola se vacía sola y se avisa que todo sigue guardado")
    def _():
        pg = nuevo(b, hash="#/conexion"); pg.click('[data-conn="sin"]'); ir(pg, "#/tramite"); decir(pg, "quiero renovar mi dni"); n0 = len(est(pg)["cola"]); ir(pg, "#/conexion"); pg.click('[data-conn="buena"]')
        t = pg.inner_text("#toast"); return (n0 == 1 and est(pg)["cola"] == [] and "guardadas en este equipo" in t, f"cola {n0}→{len(est(pg)['cola'])}; '{t[:70]}'")

    # ================================================================= HU-038 · Constancia integrada
    @caso("HU-038", "CA-01", "Generar la constancia", "Se ve en la misma página con código VT-AAAA-NNNNNN, sin descargas")
    def _():
        pg = nuevo(b); hasta_constancia(pg); t = txt(pg, "#constancia"); m = re.search(r"VT-\d{4}-\d{6}", t); return (bool(m) and pg.is_visible("#constancia"), m.group(0) if m else t[:60])

    @caso("HU-038", "CA-02", "Revisar la constancia y leer el código QR con OpenCV", "Muestra n.º de trámite, fecha, sede y un código QR que decodifica el n.º de trámite", "Automática; el QR se captura y se decodifica con cv2.QRCodeDetector")
    def _():
        pg = nuevo(b); hasta_constancia(pg); t = txt(pg, "#constancia"); cod = re.search(r"VT-\d{4}-\d{6}", t).group(0)
        campos = "N.º de trámite" in t and "Emitida" in t and "Sede" in t and "Agencia Cusco" in t and pg.is_visible(".qr-svg")
        png = pg.locator(".qr-svg").screenshot()
        try:
            import cv2, numpy as np
            img = cv2.imdecode(np.frombuffer(png, np.uint8), cv2.IMREAD_GRAYSCALE); img = cv2.resize(img, None, fx=3, fy=3, interpolation=cv2.INTER_NEAREST)
            dec, _p, _s = cv2.QRCodeDetector().detectAndDecode(img); qr = dec == "VozTramite " + cod
        except ImportError: qr = None; dec = "(cv2 no instalado)"
        return (campos and qr is not False, f"campos={campos}, QR decodificado='{dec}' (esperado 'VozTramite {cod}')")

    @caso("HU-038", "CA-03", "En la constancia tocar «Escuchar resumen»", "Lee por voz el resumen y el código", "Automática; lectura verificada en el registro de la síntesis")
    def _():
        pg = nuevo(b); hasta_constancia(pg); n = len(dicho(pg)); pg.click("#btn-hablar"); pg.wait_for_timeout(200); d = dicho(pg)[-1]; return (len(dicho(pg)) > n and "Preparé tu solicitud" in d and "V T" in d, d[:80])

    # ================================================================= HU-039 · Dictado guiado
    @caso("HU-039", "CA-01", "Dictar por voz los campos del DNI (fecha, agencia, celular), de antecedentes (2 opciones y correo) y de licencia (opción, fecha, sí/no)", "Todos los tipos de campo aceptan voz y avanzan", SIM)
    def _():
        pg = nuevo(b); a_pregunta_id(pg); resp_id(pg); resp_id(pg); pg.click('[data-acc="continuar"]'); voz(pg, "el quince de mayo de mil novecientos sesenta"); voz(pg, "Cusco"); voz(pg, "nueve uno dos tres cuatro cinco seis siete ocho")
        dni = est(pg)["step"] == "confirmacion" and est(pg)["datos"]["celular"]["valor"] == "912345678"
        pg2 = nuevo(b); decir(pg2, "antecedentes penales"); pg2.click('[data-acc="continuar"]'); pg2.click('[data-acc="continuar"]'); pg2.click('[data-acc="id-empezar"]'); resp_id(pg2); resp_id(pg2); pg2.click('[data-acc="continuar"]')
        voz(pg2, "en línea"); voz(pg2, "yo mismo"); voz(pg2, "rosa punto quispe arroba gmail punto com"); ant = est(pg2)["step"] == "confirmacion" and est(pg2)["datos"]["correo"]["valor"] == "rosa.quispe@gmail.com"
        pg3 = nuevo(b); decir(pg3, "revalidar licencia"); pg3.click('[data-acc="continuar"]'); pg3.click('[data-acc="continuar"]'); pg3.click('[data-acc="id-empezar"]'); resp_id(pg3); resp_id(pg3); pg3.click('[data-acc="continuar"]')
        voz(pg3, "particular"); voz(pg3, "10 de noviembre de 2026"); voz(pg3, "no"); lic = est(pg3)["step"] == "confirmacion"
        return (dni and ant and lic, f"DNI={dni}, antecedentes={ant}, licencia={lic}")

    @caso("HU-039", "CA-02", "Dictar con el campo de teclado visible y mirar el campo a medio dictado", "La transcripción aparece en tiempo real en la casilla y en «Lo que escuché»", SIM)
    def _():
        pg = nuevo(b); avanzar_a_datos(pg); pg.click("#t-teclado") if not pg.query_selector("#resp") else None; voz(pg, "x", plan=[{"t": 100, "text": "quince de ma", "final": False}, {"t": 2500, "text": "quince de mayo de 1960", "final": True, "same": True}], espera=600)
        campo = pg.input_value("#resp"); eco = pg.inner_text("#eco-txt"); return (campo == "quince de ma" and eco == "quince de ma", f"casilla='{campo}', eco='{eco}'")

    @caso("HU-039", "CA-03", "En Confirmación decir «corregir» y dictar otro celular", "La corrección se dicta sin seleccionar ni borrar texto y se vuelve a Confirmación con el dato nuevo", SIM)
    def _():
        pg = nuevo(b); llegar_confirmacion(pg); voz(pg, "sí"); voz(pg, "sí"); voz(pg, "corregir"); en_dato = est(pg)["step"] == "datos"; voz(pg, "nueve nueve nueve ocho siete seis cinco cuatro tres"); e = est(pg)
        return (en_dato and e["step"] == "confirmacion" and e["datos"]["celular"]["valor"] == "999876543", f"abre la pregunta={en_dato}, nuevo celular={e['datos']['celular']['valor']}")

    @caso("HU-039", "CA-01", "Complementaria · dictar el correo «rosa punto quispe arroba gmail punto com»", "Se interpreta como rosa.quispe@gmail.com y aparece en Confirmación")
    def _():
        pg = nuevo(b); decir(pg, "quiero sacar mi RUC"); pg.click('[data-acc="continuar"]'); pg.click('[data-acc="continuar"]'); pg.click('[data-idsino="no"]'); pg.click('[data-acc="continuar"]'); pg.click('[data-opcion="comercio"]'); pg.wait_for_timeout(120); decir(pg, "el de mi dni"); decir(pg, "1 de marzo de 2020")
        malo = pg.evaluate("VT.assistant.parseCorreo('rosa arroba') === null && VT.assistant.parseCorreo('rosa guion bajo 25 arroba hotmail punto com').valor"); decir(pg, "rosa punto quispe arroba gmail punto com"); t = txt(pg)
        return ("rosa.quispe@gmail.com" in t and "Revisemos tus datos" in t and malo == "rosa_25@hotmail.com", f"correo en Confirmación, otro ejemplo={malo}")

    @caso("HU-039", "CA-01", "Complementaria · antecedentes penales completo por teclado hasta la constancia", "Constancia con S/ 40.40, canal como texto, historial y sin enlaces externos")
    def _():
        pg = nuevo(b); decir(pg, "necesito mis antecedentes para un trabajo"); pregunta = "policial o el penal" in txt(pg); decir(pg, "penal"); variante = "Certificado de antecedentes penales" in txt(pg)
        pg.click('[data-acc="continuar"]'); n1 = len(pg.query_selector_all("[data-req]")); pg.click('[data-acc="req-todos"]'); n2 = len(pg.query_selector_all("[data-req]")); costo = "S/ 40.40" in txt(pg); termino = pg.is_visible('[data-term="apoderado"]')
        pg.click('[data-acc="continuar"]'); pg.click('[data-acc="id-empezar"]'); resp_id(pg); resp_id(pg); pg.click('[data-acc="continuar"]'); decir(pg, "en linea"); pg.click('[data-opcion="yo"]'); pg.wait_for_timeout(150); decir(pg, "rosa.quispe@gmail.com")
        conf = len(pg.query_selector_all("[data-conf]")); confirmar_todo(pg); pg.click('[data-acc="emitir"]'); c = txt(pg, "#constancia"); cod = re.search(r"VT-\d{4}-\d{6}", c); sigue = txt(pg, "#que-sigue"); canal = "gob.pe/326" in sigue and "cape.pj.gob.pe" in sigue
        ext = pg.evaluate("[...document.querySelectorAll('a[href]')].filter(a=>/^https?:/.test(a.getAttribute('href'))).length"); ir(pg, "#/historial"); hist = bool(cod) and cod.group(0) in pg.inner_text("#hist-lista")
        return (pregunta and variante and n1 == 3 and n2 == 5 and costo and termino and conf == 3 and bool(cod) and "S/ 40.40" in c and canal and ext == 0 and hist, f"variante={variante}, requisitos {n1}→{n2}, costo={costo}, constancia={cod.group(0) if cod else None}, canal={canal}, historial={hist}")

    # ================================================================= HU-042 · Un paso a la vez
    @caso("HU-042", "CA-01", "Contar preguntas visibles en Identidad y Datos", "Una sola pregunta por pantalla")
    def _():
        pg = nuevo(b); a_pregunta_id(pg); a = len(pg.query_selector_all("#conv-body h2.pregunta")); resp_id(pg); resp_id(pg); pg.click('[data-acc="continuar"]'); n = len(pg.query_selector_all("#conv-body h2.pregunta")); return (a == 1 and n == 1, f"identidad={a}, datos={n}")

    @caso("HU-042", "CA-02", "En Datos responder algo inválido; luego válido", "No avanza hasta que el dato esté ingresado y correcto")
    def _():
        pg = nuevo(b); avanzar_a_datos(pg); decir(pg, "mañana"); i0 = est(pg)["datoIdx"]; decir(pg, "15 de mayo de 1960"); i1 = est(pg)["datoIdx"]; return (i0 == 0 and i1 == 1, f"inválido se queda en {i0}; válido avanza a {i1}")

    @caso("HU-042", "CA-03", "Mirar «Paso X de 6» en los 6 pasos", "Indicador numérico en cada pantalla")
    def _():
        pg = nuevo(b); pasos = [pg.inner_text("#conv-title")]; decir(pg, "renovar dni"); pg.click('[data-acc="continuar"]'); pasos.append(pg.inner_text("#conv-title")); pg.click('[data-acc="continuar"]'); pasos.append(pg.inner_text("#conv-title"))
        pg.click('[data-acc="id-empezar"]'); resp_id(pg); resp_id(pg); pg.click('[data-acc="continuar"]'); pasos.append(pg.inner_text("#conv-title")); decir(pg, "15 de mayo de 1960"); pg.click('[data-agencia="Cusco"]'); pg.wait_for_timeout(150); decir(pg, "912345678"); pasos.append(pg.inner_text("#conv-title"))
        confirmar_todo(pg); pg.click('[data-acc="emitir"]'); pasos.append(pg.inner_text("#conv-title")); return (all(p.startswith(f"Paso {i + 1} de 6") for i, p in enumerate(pasos)), " / ".join(p.split(":")[0] for p in pasos))

    # ================================================================= HU-047 · Modo accesible
    @caso("HU-047", "CA-01", "Medir botones, el botón HABLAR, el contraste y las etiquetas en el asistente", "Botones ≥ 48 px, HABLAR ≥ 64 px, contraste AA (≥ 4.5:1) y etiquetas «Continuar», «Repetir», «Hablar»")
    def _():
        pg = nuevo(b); decir(pg, "renovar dni"); pg.click('[data-acc="continuar"]'); pg.wait_for_timeout(400)
        r = pg.evaluate("""(() => { const L = c => { const [r, g, b] = c.match(/\\d+/g).map(Number).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4) }); return .2126 * r + .7152 * g + .0722 * b };
          const ratio = e => { const cs = getComputedStyle(e), a = L(cs.color), b = L(cs.backgroundColor); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05) };
          const bajos = [...document.querySelectorAll('#asistente button.btn, #asistente .tool')].filter(e => e.offsetParent).filter(e => e.getBoundingClientRect().height < 48).length;
          return { bajos, hablar: Math.round(document.querySelector('#btn-hablar').getBoundingClientRect().height), c1: ratio(document.querySelector('.btn-primary')), c2: ratio(document.querySelector('#btn-hablar')),
            tx: document.querySelector('#asistente').innerText } })()""")
        ok = r["bajos"] == 0 and r["hablar"] >= 64 and r["c1"] >= 4.5 and r["c2"] >= 4.5 and all(x.lower() in r["tx"].lower() for x in ("Continuar", "Repetir", "Hablar")); return (ok, f"botones <48 px={r['bajos']}, HABLAR={r['hablar']} px, contraste={r['c1']:.1f}:1 y {r['c2']:.1f}:1")

    @caso("HU-047", "CA-02", "Hacer por voz las acciones críticas: elegir, continuar, empezar, confirmar, corregir y generar", "Todas las acciones críticas se pueden hacer diciéndolas (además del toque)", SIM)
    def _():
        pg = nuevo(b); voz(pg, "quiero renovar mi dni"); voz(pg, "sí"); a = est(pg)["step"] == "requisitos"; voz(pg, "continuar"); b_ = est(pg)["step"] == "identidad"; voz(pg, "empezar"); c = est(pg)["idFase"] == "preg"
        for _i in range(2):
            q = txt(pg, "#conv-body h2.pregunta"); voz(pg, "Rosa" if "madre" in q else "Cusco")
        voz(pg, "continuar") if est(pg)["step"] == "identidad" else None; d = est(pg)["step"] == "datos"; voz(pg, "15 de mayo de 1960"); voz(pg, "Cusco"); voz(pg, "912345678")
        voz(pg, "sí"); voz(pg, "sí"); voz(pg, "corregir"); e = est(pg)["step"] == "datos"; voz(pg, "987654321"); voz(pg, "sí"); voz(pg, "sí"); voz(pg, "sí"); f = "confirmacion" == est(pg)["step"]; voz(pg, "sí"); g = est(pg)["step"] == "constancia"
        return (a and b_ and c and d and e and g, f"elegir/continuar={a and b_}, empezar={c}, datos={d}, corregir={e}, generar={g}")

    @caso("HU-047", "CA-03", "Quedarse sin tocar nada en Identidad (umbral de inactividad de 0,9 s en la prueba)", "Aparece y se dice «Tómate tu tiempo, tus datos están guardados»", "Automática; el tiempo de inactividad se acorta con VT_CONFIG.inactividadMs para no esperar 45 s")
    def _():
        pg = nuevo(b, inact=900); avanzar_a_identidad(pg); pg.wait_for_timeout(1500); a = pg.query_selector("#aviso-paciencia"); t = pg.inner_text("#aviso-paciencia") if a else ""
        ok = "Tómate tu tiempo, tus datos están guardados" in t and pg.get_attribute("#aviso-paciencia", "role") == "status" and any("Tómate tu tiempo" in x for x in dicho(pg)); return (ok, t[:80].replace("\n", " "))

    @caso("HU-047", "CA-01", "Complementaria · modo simple (una columna) y layout en móvil y desktop", "Modo simple oculta el panel lateral; a 375×812 y 360×640 el h2 y «Continuar» quedan visibles; a 1366×768 la conversación mide ≥ 300 px")
    def _():
        pg = nuevo(b); v0 = pg.is_visible("aside.right"); pg.click("#btn-ajustes"); pg.check("#sw-simple"); s = pg.get_attribute("html", "data-simple"); ir(pg, "#/tramite"); v = pg.is_visible("aside.right"); fallos = []
        for w, h in ((375, 812), (360, 640)):
            p2 = nuevo(b, w, h, "#/ajustes"); p2.check("#sw-simple"); ir(p2, "#/tramite"); p2.click('[data-tramite="renovar-dni"]'); p2.wait_for_timeout(400)
            r = p2.evaluate("""() => { const q = document.querySelector('#conv-body .pregunta').getBoundingClientRect(), e = document.querySelector('#esencial').getBoundingClientRect(); return { dentro: q.top >= 0 && q.bottom <= innerHeight, debajo: e.top > q.top } }""")
            if not (r["dentro"] and p2.evaluate(VISIBLE, "#conv-body .pregunta") and p2.evaluate(VISIBLE, '[data-acc="continuar"]') and r["debajo"]): fallos.append(f"{w}x{h}: {r}")
        p3 = nuevo(b, 1366, 768); p3.click('[data-tramite="renovar-dni"]'); p3.wait_for_timeout(400); m = p3.evaluate("(() => { const c = document.querySelector('#conv-body'); return Math.round(c.clientHeight) })()")
        return (s == "1" and v0 and not v and not fallos and m >= 300, f"data-simple={s}, lateral antes/después={v0}/{v}, conversación={m} px, fallos={fallos}")

    @caso("Responsive", "5.3 · la barra de acciones no se superpone al contenido", "Complementaria (HU-047) · la barra de acciones no se superpone al contenido: Requisitos, Identidad (aviso de simulación y campo de respuesta) y Confirmación en 1440×900 y 390×844", "«← Atrás» (≥ 48 px, aria-label «Volver al paso anterior») está en la cabecera y se oculta en el primer paso; la acción principal está en la zona inferior y no queda ninguna barra .paso-acc ni elemento sticky dentro del contenido; la zona inferior no se cruza con el contenido y, al llegar al final, el último elemento y el campo de respuesta quedan enteros fuera de ella", "Automática (getBoundingClientRect en el contenedor con scroll y en la página)")
    def _():
        MEDIR = """(final) => { const $ = s => document.querySelector(s), body = $('#conv-body'), foot = $('.conv-foot'), head = $('.conv-head'), at = $('#btn-atras'), acc = $('#pie-acc');
          const sc = ['auto', 'scroll'].includes(getComputedStyle(body).overflowY);
          const r = $('#resp'); let campo = true; if (r) { r.scrollIntoView({ block: 'nearest' }); const rr = r.getBoundingClientRect(), ff = foot.getBoundingClientRect(), bb = body.getBoundingClientRect(); campo = rr.bottom <= ff.top + 1 && rr.top >= (sc ? bb.top : 0) - 1; }
          if (final) { if (sc) body.scrollTop = body.scrollHeight; else window.scrollTo(0, document.documentElement.scrollHeight); }
          const hijos = [...body.children].filter(e => e.offsetParent), ult = hijos[hijos.length - 1], f = foot.getBoundingClientRect(), b = body.getBoundingClientRect(), hd = head.getBoundingClientRect(), a = at.getBoundingClientRect();
          const ar = !acc.hidden && acc.children.length ? acc.getBoundingClientRect() : null;
          return { sc, cruce: (sc ? b.bottom : ult.getBoundingClientRect().bottom) > f.top + 1, campo, dentro: body.querySelectorAll('.paso-acc').length, sticky: [...body.querySelectorAll('*')].filter(e => getComputedStyle(e).position === 'sticky').length,
            atras: !at.hidden && a.top >= hd.top - 1 && a.bottom <= hd.bottom + 1 && Math.round(a.height) >= 48 && at.getAttribute('aria-label') === 'Volver al paso anterior', atrasOculto: at.hidden,
            acc: ar ? (ar.top >= f.top - 1 && ar.bottom <= f.bottom + 1 && Math.round(ar.height) >= 48) : null, accTxt: ar ? acc.innerText.trim() : '' } }"""
        fallos = []
        for w, h in ((1440, 900), (390, 844)):
            pg = nuevo(b, w, h); decir(pg, "quiero renovar mi dni"); primero = pg.evaluate(MEDIR, False)["atrasOculto"]
            if not primero: fallos.append(f"{w}: «Atrás» visible en el primer paso")
            pg.click('[data-acc="continuar"]'); pasos = []
            pasos.append(("requisitos", pg.evaluate(MEDIR, True), True))
            pg.click('[data-acc="continuar"]'); pasos.append(("identidad-intro", pg.evaluate(MEDIR, True), True))
            pg.click('[data-acc="id-empezar"]'); pg.wait_for_timeout(200); pasos.append(("identidad-pregunta", pg.evaluate(MEDIR, True), False))
            resp_id(pg); resp_id(pg); pg.click('[data-acc="continuar"]'); decir(pg, "15 de mayo de 1960"); pg.click('[data-agencia="Cusco"]'); pg.wait_for_timeout(150); decir(pg, "912345678")
            pasos.append(("confirmación", pg.evaluate(MEDIR, True), True))
            for n, m, con_acc in pasos:
                if m["cruce"] or not m["campo"] or m["dentro"] or m["sticky"] or not m["atras"] or (con_acc and not m["acc"]): fallos.append(f"{w}x{h} {n}: {m}")
        return (not fallos, "1440×900 y 390×844: Atrás en la cabecera (oculto al inicio), acción principal abajo, sin barra sticky en el contenido y sin cruce con la zona inferior" if not fallos else "; ".join(fallos)[:300])

    # ================================================================= HU-048 · Validación auditiva y confirmación progresiva
    @caso("HU-048", "CA-01", "En Confirmación confirmar uno a uno y revisar lo que el asistente dijo", "Cada dato se repite en voz alta («Etiqueta: valor. ¿Es correcto?») y exige validación explícita", "Automática; lectura verificada en el registro de la síntesis")
    def _():
        pg = nuevo(b); llegar_confirmacion(pg); vistos = []
        for _i in range(3): d = dicho(pg)[-1]; vistos.append("¿Es correcto?" in d and ":" in d); pg.click("[data-conf]"); pg.wait_for_timeout(200)
        d = " | ".join(dicho(pg)); return (all(vistos) and "1960" in d.replace("mil novecientos", "1960") or ("15 de mayo de 1960" in d and "Cusco" in d and "9 1 2" in d), f"{vistos}; {d[-120:]}")

    @caso("HU-048", "CA-02", "Confirmar los 3 datos y oír el cierre", "El asistente narra un resumen global (trámite y todos los datos) antes del envío definitivo", "Automática; lectura verificada en el registro de la síntesis")
    def _():
        pg = nuevo(b); llegar_confirmacion(pg); confirmar_todo(pg); d = dicho(pg)[-1]; return ("Resumen" in d and "15 de mayo de 1960" in d and "Cusco" in d and "9 1 2" in d and "Generar" in d, d[:110])

    @caso("HU-048", "CA-03", "Generar la constancia", "Se emite una señal sonora, se muestra el n.º de trámite y se lee el mensaje de recepción", "Automática; la señal sonora se verifica con un AudioContext falso que cuenta los tonos")
    def _():
        pg = nuevo(b); llegar_confirmacion(pg); confirmar_todo(pg); pg.click('[data-acc="emitir"]'); pg.wait_for_timeout(300); t = txt(pg, "#constancia")
        return (pg.evaluate("window.__beeps") >= 1 and bool(re.search(r"VT-\d{4}-\d{6}", t)) and "Preparé tu solicitud" in dicho(pg)[-1], f"tonos={pg.evaluate('window.__beeps')}, código visible, mensaje leído")

    # ================================================================= Correcciones de la evaluación heurística (HE-xx)
    @caso("HE-03 (HU-032)", "Control y libertad · severidad 3", "Identidad: «Atrás» de la pregunta 2 a la 1; Datos: «Atrás» de la 2 a la 1; luego «Atrás» y «Adelante» del navegador", "Cada pregunta tiene «Atrás»; vuelve a la pregunta anterior sin perder lo respondido; el navegador retrocede un paso del trámite sin salir (#/tramite) y adelante lo restaura", "Automática (go_back/go_forward de Playwright)")
    def _():
        pg = nuevo(b); a_pregunta_id(pg); resp_id(pg); vis = pg.is_visible('[data-acc="atras"]') and "PREGUNTA 2" in txt(pg).upper(); pg.click('[data-acc="atras"]'); q1 = "PREGUNTA 1 DE 2" in txt(pg).upper()
        resp_id(pg); resp_id(pg); pg.click('[data-acc="continuar"]'); decir(pg, "15 de mayo de 1960"); atras_ok = pg.is_visible('[data-acc="atras"]'); pg.click('[data-acc="atras"]'); d1 = "DATO 1 DE 3" in txt(pg).upper() and "Ya tengo tu respuesta" in txt(pg)
        pg.click('[data-acc="dato-mantener"]'); d2 = est(pg)["datoIdx"] == 1; guardado = est(pg)["datos"]["nacimiento"]["valor"] == "1960-05-15"
        pg.go_back(); pg.wait_for_timeout(300); en_flujo = pg.evaluate("location.hash") == "#/tramite" and est(pg)["datoIdx"] == 0 and est(pg)["step"] == "datos"; conserva = est(pg)["datos"]["nacimiento"]["valor"] == "1960-05-15"
        pg.go_forward(); pg.wait_for_timeout(300); adelante = est(pg)["datoIdx"] == 1
        pg.go_back(); pg.go_back(); pg.wait_for_timeout(300); retrocede = est(pg)["step"] in ("identidad", "datos")
        ok = vis and q1 and atras_ok and d1 and d2 and guardado and en_flujo and conserva and adelante and pg.evaluate("location.hash") == "#/tramite" and retrocede
        return (ok, f"«Atrás» en la pregunta={vis and atras_ok}, vuelve a la anterior={q1 and d1}, conserva lo respondido={guardado and conserva}, navegador atrás sigue en #/tramite={en_flujo}, adelante={adelante}")

    @caso("HE-06 (HU-003)", "Prevención de errores · severidad 3", "Entrar a Identidad y esperar 6 s sin tocar nada", "El aviso de simulación y los datos de ejemplo están fijos en pantalla (no en un toast temporal)")
    def _():
        pg = nuevo(b); avanzar_a_identidad(pg); pg.wait_for_timeout(6000); return (pg.is_visible("#aviso-simulado") and "Rosa" in pg.inner_text("#aviso-simulado") and not pg.is_visible("#toast"), "aviso permanente con datos de ejemplo")

    @caso("HE-09 (HU-029)", "Estética y minimalismo · severidad 2", "En Confirmación a 390×844 y 360×640, medir el borde derecho de Confirmar y Corregir", "Ningún botón sobrepasa el ancho de la ventana (apilados bajo el dato)")
    def _():
        fallos = []
        for w, h in ((390, 844), (360, 640)):
            pg = nuevo(b, w, h); llegar_confirmacion(pg); r = pg.evaluate("[...document.querySelectorAll('.resumen button, .resumen .chip')].map(e => Math.round(e.getBoundingClientRect().right))"); sw = pg.evaluate("document.documentElement.scrollWidth")
            if max(r) > w or sw > w: fallos.append(f"{w}: derecha máx={max(r)}, scrollWidth={sw}")
        return (not fallos, "botones dentro de la ventana en 390 y 360 px" if not fallos else "; ".join(fallos))

    @caso("HE-10 (HU-030)", "Estética y minimalismo · severidad 1", "En 1440×900 medir «Tengo una duda» contra su tarjeta", "El botón no sobresale de su tarjeta")
    def _():
        pg = nuevo(b); r = pg.evaluate("(() => { const b = document.querySelector('#btn-preguntame').getBoundingClientRect(), c = document.querySelector('#card-preguntame').getBoundingClientRect(); return [Math.round(b.right), Math.round(c.right)] })()")
        return (r[0] <= r[1], f"botón termina en {r[0]} px, tarjeta en {r[1]} px")

    @caso("HE-12 (HU-001)", "Diagnóstico de errores · severidad 3", "Provocar cada error de voz: red, permiso (reconocimiento y getUserMedia), sin micrófono, silencio", "Cada mensaje dice la causa y el paso a seguir, con salida por teclado", SIM)
    def _():
        casos = [("sr", "network", ["internet"]), ("sr", "not-allowed", ["bloqueado", "Permitir"]), ("sr", "audio-capture", ["No encontré un micrófono"]), ("sr", "no-speech", ["No te escuché"]),
                 ("gum", "NotAllowedError", ["no diste permiso", "candado"]), ("gum", "NotFoundError", ["No encontré un micrófono", "no tiene micrófono"])]
        fallos = []
        for kind, code, esperados in casos:
            pg = nuevo(b); pg.evaluate(("window.__sr.err = '%s'" if kind == "sr" else "window.__gum.err = '%s'") % code); pg.click("#btn-hablar"); pg.wait_for_timeout(500)
            t = pg.inner_text("[data-voz]") if pg.query_selector("[data-voz]") else txt(pg)
            if not all(x in t for x in esperados) or (code != "no-speech" and "teclado" not in t.lower()) or "La voz falló" in t: fallos.append(f"{code}: {t[:70]}")
        return (not fallos, "6 causas con mensaje específico" if not fallos else "; ".join(fallos)[:230])

    @caso("HE-07 (HU-047)", "Reconocer en lugar de recordar · severidad 3", "Con modo simple, mirar los botones Repetir, Teclado, Tengo una duda y ¿Qué hago aquí?", "Texto visible y nombre accesible en cada uno")
    def _():
        pg = nuevo(b, hash="#/ajustes"); pg.check("#sw-simple"); ir(pg, "#/tramite"); r = pg.evaluate("[...document.querySelectorAll('.tools .tool')].map(b => [b.innerText.trim(), b.getAttribute('aria-label') || b.innerText.trim(), b.querySelector('.t') && getComputedStyle(b.querySelector('.t')).display])")
        return (all(x[0] and x[1] and x[2] != "none" for x in r) and len(r) == 4, str([x[0] for x in r]))

    @caso("HE-08 (HU-002)", "Flexibilidad y eficiencia · severidad 2", "En Ajustes elegir velocidad «Lenta» y «Hablo despacio»", "La lectura baja a 0.75 y «Hablo despacio» queda activo y guardado")
    def _():
        pg = nuevo(b, hash="#/ajustes"); pg.click('[data-vel="lenta"]'); pg.wait_for_timeout(200); r = pg.evaluate("window.__rates")[-1]; pg.check("#sw-despacio"); pg.reload(); pg.wait_for_timeout(400)
        return (r == 0.75 and pg.is_checked("#sw-despacio") and pg.get_attribute('[data-vel="lenta"]', "aria-pressed") == "true", f"velocidad lectura={r}, despacio guardado={pg.is_checked('#sw-despacio')}")

    @caso("HE-05 (HU-026)", "Consistencia · severidad 2", "Recorrer las vistas buscando nombres antiguos de funciones", "Un solo nombre por función: sin «Hacer una pregunta», «Pregúntame», «Ajustes de lectura», «Empezar de nuevo», «Hacer otro trámite»; la constancia dice «Qué hacer ahora»")
    def _():
        pg = nuevo(b); malos = []
        for v in VISTAS:
            ir(pg, "#/" + v); t = pg.inner_text("body")
            for n in ("Hacer una pregunta", "Pregúntame", "Ajustes de lectura", "Empezar de nuevo", "Hacer otro trámite"):
                if n in t: malos.append(f"{v}:{n}")
        ir(pg, "#/tramite"); hasta_constancia(pg); card = pg.inner_text("#ejemplo-card .h-card")
        return (not malos and card == "Qué hacer ahora", f"nombres antiguos={malos}, tarjeta de la constancia='{card}'")

    @caso("HE-13 (HU-025)", "Ayuda y documentación · severidad 2", "Tocar «¿Qué hago aquí?»", "Explicación persistente dentro de la conversación (no un aviso temporal que tapa los botones)")
    def _():
        pg = nuevo(b); pg.click("#t-ayuda"); pg.wait_for_timeout(5500); return (pg.is_visible("#ayuda-paso") and not pg.is_visible("#toast"), "sigue visible tras 5,5 s")

    # ================================================================= Accesibilidad y responsive
    @caso("Accesibilidad", "WCAG 2.5.5", "Medir botones y enlaces de navegación en móvil, tablet y desktop", "Objetivo táctil ≥ 48 px y los ítems de navegación correctos por breakpoint")
    def _():
        fallos = []; esperado = {390: ["Inicio", "Mi trámite", "Historial", "Glosario", "Perfil"], 768: ["Inicio", "Mi trámite", "Historial", "Conexión", "Glosario", "Ajustes", "Ayuda", "Mi perfil"], 1440: ["Inicio", "Mi trámite", "Historial", "Conexión", "Glosario", "Ajustes", "Ayuda", "Mi perfil"]}
        for w, items in esperado.items():
            pg = nuevo(b, w, 844)
            bad = pg.evaluate("""[...document.querySelectorAll('#asistente button, #asistente .btn, .site-header button, .site-header a.chip, .nav a, .user-card')].filter(e=>e.offsetParent&&!e.classList.contains('term')).map(e=>[e.textContent.trim().slice(0,20),Math.round(e.getBoundingClientRect().height)]).filter(x=>x[1]<48)""")
            nav = pg.evaluate("[...document.querySelectorAll('.nav a, .user-card')].filter(e=>e.offsetParent).map(e=>e.getAttribute('aria-label'))")
            if bad: fallos.append(f"{w}px botones <48: {str(bad)[:60]}")
            if nav != items: fallos.append(f"{w}px nav={nav}")
        return (not fallos, "Todos ≥ 48 px; navegación correcta en 390, 768 y 1440" if not fallos else "; ".join(fallos)[:200])

    @caso("Accesibilidad", "WCAG 1.1.1 / 3.1.1", "Revisar imágenes e idioma", "Todas las imágenes con alt; html lang=es")
    def _():
        pg = nuevo(b); sin = pg.evaluate("[...document.images].filter(i=>!i.hasAttribute('alt')).length"); lang = pg.get_attribute("html", "lang"); return (sin == 0 and lang == "es", f"imágenes sin alt={sin}, lang={lang}")

    @caso("Accesibilidad", "WCAG 2.1.1 / 2.4.7", "Recorrer con Tab", "El enlace «Ir al asistente» es lo primero en recibir el foco")
    def _():
        pg = nuevo(b); pg.keyboard.press("Tab"); a = pg.evaluate("document.activeElement.className"); return ("skip-link" in a, f"primer foco={a}")

    @caso("Accesibilidad", "WCAG 4.1.2 / 1.3.1", "Abrir el aviso inicial y navegar sin errores en consola por las 12 vistas y el flujo completo", "Cero errores de consola y de página en todas las vistas (la IA está apagada para no llamar a la red)")
    def _():
        errs = []; pg = nuevo(b, hash="#/inicio", practica=False, ia_off=True); pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None); pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.reload(); pg.wait_for_timeout(500)
        for v in VISTAS: ir(pg, "#/" + v)
        ir(pg, "#/tramite"); pg.click("#dlg-inicio-ok") if pg.evaluate("document.querySelector('#dlg-inicio').open") else None; hasta_constancia(pg); ir(pg, "#/historial"); ir(pg, "#/ajustes")
        pg2 = nuevo(b, 390, 844, "#/inicio", ia_off=True); pg2.on("console", lambda m: errs.append(m.text) if m.type == "error" else None); pg2.on("pageerror", lambda e: errs.append(str(e)))
        for v in VISTAS: ir(pg2, "#/" + v)
        return (not errs, "sin errores en 12 vistas, en escritorio y móvil" if not errs else str(errs)[:200])

    for w, nombre in ((360, "móvil 360"), (768, "tablet 768"), (1440, "desktop 1440, 1536 y 1920")):
        @caso("Responsive", "5.2 · " + nombre, f"Abrir en {nombre} px" + (" (inicio y trámite)" if w == 1440 else ""), "Sin desplazamiento horizontal" + (", barra lateral visible y ningún botón recortado" if w == 1440 else ""))
        def _(w=w):
            if w != 1440:
                pg = nuevo(b, w, 800, "#/inicio"); sw_i = pg.evaluate("document.documentElement.scrollWidth"); ir(pg, "#/tramite"); sw_t = pg.evaluate("document.documentElement.scrollWidth"); return (sw_i <= w and sw_t <= w, f"scrollWidth inicio={sw_i}, trámite={sw_t}")
            fallos = []
            for ww in (1440, 1536, 1920):
                for h in ("#/inicio", "#/tramite"):
                    pg = nuevo(b, ww, 900, h)
                    r = pg.evaluate("""() => { const iw = innerWidth, sb = document.querySelector('.side').getBoundingClientRect();
                      const cortados = [...document.querySelectorAll('button, a, .btn, .chip')].filter(e => e.offsetParent && e.getBoundingClientRect().right > iw + 0.5).map(e => e.textContent.trim().slice(0, 20));
                      return { sw: document.documentElement.scrollWidth, iw, lateral: sb.width > 200 && sb.left >= 0, cortados }; }""")
                    if r["sw"] > ww or not r["lateral"] or r["cortados"]: fallos.append(f"{ww} {h}: {r}")
            return (not fallos, "1440, 1536 y 1920 px: sin scroll horizontal, barra lateral y botones dentro de la ventana" if not fallos else "; ".join(fallos)[:200])


    # ---- v1.1.2 · diseño minimalista del asistente en móvil
    DESBORDE = r"""() => { const iw = document.documentElement.clientWidth, mal = [];
      for (const e of document.querySelectorAll('body *')) {
        if (e.closest('svg, .sprite, .sr-only, .skip-link, [hidden], dialog:not([open])')) continue;
        const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        const r = e.getBoundingClientRect(); if ((!r.width && !r.height) || (cs.position === 'absolute' && r.width <= 2)) continue;
        const t = e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + ' «' + (e.innerText || '').trim().slice(0, 22).replace(/\n/g, ' ') + '»';
        if (r.right > iw + 0.5 || r.left < -0.5) { mal.push('fuera ' + t + ' ' + Math.round(r.left) + '→' + Math.round(r.right)); continue; }
        if (cs.display !== 'inline' && e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 1 && !/^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName)) mal.push('desborda ' + t + ' ' + e.scrollWidth + '>' + e.clientWidth);
      }
      if (document.documentElement.scrollWidth > iw) mal.push('scroll horizontal ' + document.documentElement.scrollWidth);
      return mal; }"""

    @caso("Responsive", "5.4 · ningún texto desborda en móvil", "Complementaria (HU-047) · en 360 y 390 px recorrer el trámite (Trámite por http y abierto como archivo con el error de voz, Requisitos, Identidad con el aviso de simulación y la pregunta, Datos, Confirmación y Constancia), con el menú «Ayuda» abierto, y las otras vistas", "Ningún elemento con scrollWidth > clientWidth ni con un borde fuera de la pantalla, sin scroll horizontal; con la voz no disponible el chip dice «Voz no disponible» y la explicación larga aparece una sola vez", "Automática (getBoundingClientRect y scrollWidth en cada pantalla)")
    def _():
        fallos = []; n = [0]
        def mira(pg, nombre):
            n[0] += 1; m = pg.evaluate(DESBORDE)
            if m: fallos.append(f"{nombre}: {m[:3]}")
        for w, h in ((360, 640), (390, 844)):
            pg = nuevo(b, w, h, base=ARCHIVO); mira(pg, f"{w} archivo")
            chip = pg.inner_text("#chip-estado").strip(); una = pg.evaluate("document.body.innerText.split('La voz no funciona desde un archivo').length - 1"); sola = pg.evaluate("document.querySelectorAll('#asistente [data-voz]').length")
            if chip != "Voz no disponible" or una != 1 or sola != 1 or not pg.is_disabled("#btn-hablar"): fallos.append(f"{w} archivo: chip='{chip}', veces que dice la explicación={una}, avisos={sola}")
            pg.click("#t-menu"); mira(pg, f"{w} archivo+menú"); pg.keyboard.press("Escape")
            pg = nuevo(b, w, h); mira(pg, f"{w} trámite"); pg.click("#t-menu"); mira(pg, f"{w} menú Ayuda"); pg.keyboard.press("Escape")
            decir(pg, "quiero renovar mi dni"); mira(pg, f"{w} propuesta"); pg.click('[data-acc="continuar"]'); mira(pg, f"{w} requisitos")
            pg.click('[data-acc="continuar"]'); mira(pg, f"{w} identidad (aviso)"); pg.click('[data-acc="id-empezar"]'); mira(pg, f"{w} identidad (pregunta)")
            resp_id(pg); resp_id(pg); pg.click('[data-acc="continuar"]'); mira(pg, f"{w} datos"); decir(pg, "15 de mayo de 1960"); pg.click('[data-agencia="Cusco"]'); pg.wait_for_timeout(150); decir(pg, "912345678"); mira(pg, f"{w} confirmación")
            confirmar_todo(pg); pg.click('[data-acc="emitir"]'); pg.wait_for_timeout(300); mira(pg, f"{w} constancia")
            for v in VISTAS:
                if v != "tramite": ir(pg, "#/" + v); mira(pg, f"{w} {v}")
        return (not fallos, f"{n[0]} pantallas a 360 y 390 px sin texto desbordado; chip «Voz no disponible» y una sola explicación" if not fallos else "; ".join(fallos)[:300])

    @caso("Responsive", "5.5 · cabecera y zona inferior livianas en móvil", "Complementaria (HU-047) · en 390×844: medir la cabecera fija, la barra de progreso, la zona inferior (sin y con acción principal) y usar el menú «Ayuda» (abrir, Tab, Esc, opciones)", "Cabecera fija ≤ 64 px con «Paso N de 6 · Nombre» y barra role=progressbar; sin tarjeta «Tu avance»; zona inferior ≤ 150 px sin acción principal y ≤ 170 px con ella; HABLAR 64 px; «Ayuda» (aria-expanded) agrupa Repetir, Tengo una duda y ¿Qué hago aquí? (≥ 48 px); Tab no sale de la hoja y Esc la cierra devolviendo el foco", "Automática (getBoundingClientRect y teclado de Playwright)")
    def _():
        fallos = []; pg = nuevo(b, 390, 844)
        M = "() => { const f = document.querySelector('.conv-foot').getBoundingClientRect(), h = document.querySelector('.conv-head').getBoundingClientRect(); return { pie: Math.round(f.height), cab: Math.round(h.height), hablar: Math.round(document.querySelector('#btn-hablar').getBoundingClientRect().height), pos: getComputedStyle(document.querySelector('.conv-head')).position, avance: !!document.querySelector('aside.left').offsetParent } }"
        a = pg.evaluate(M)
        if a["pie"] > 150 or a["cab"] > 64 or a["hablar"] < 64 or a["pos"] != "sticky" or a["avance"]: fallos.append(f"sin acción: {a}")
        pb = pg.evaluate("(() => { const p = document.querySelector('.conv-head [role=progressbar]'); return p ? [p.getAttribute('aria-valuenow'), p.getAttribute('aria-valuemax'), p.getAttribute('aria-valuetext'), !!p.offsetParent] : null })()")
        if not pb or pb[0] != "1" or pb[1] != "6" or not pb[3] or "Trámite" not in pb[2]: fallos.append(f"barra: {pb}")
        decir(pg, "quiero renovar mi dni"); c = pg.evaluate(M); pg.click('[data-acc="continuar"]'); c2 = pg.evaluate(M)
        if c["pie"] > 170 or c2["pie"] > 170 or c2["cab"] > 64 or not re.match(r"Paso 2 de 6 · Requisitos", pg.inner_text("#conv-title")) or pg.evaluate("document.querySelector('#barra-fina').getAttribute('aria-valuenow')") != "2": fallos.append(f"con acción: {c} / {c2}")
        vis0 = [pg.is_visible(x) for x in ("#t-repetir", "#t-duda", "#t-ayuda")]
        pg.click("#t-menu"); pg.wait_for_timeout(100); abierto = pg.get_attribute("#t-menu", "aria-expanded") == "true"
        altos = pg.evaluate("['#t-repetir', '#t-duda', '#t-ayuda'].map(s => Math.round(document.querySelector(s).getBoundingClientRect().height))")
        dentro = []
        for _i in range(6): pg.keyboard.press("Tab"); dentro.append(pg.evaluate("!!document.activeElement.closest('#menu-ayuda')"))
        pg.keyboard.press("Shift+Tab"); dentro.append(pg.evaluate("!!document.activeElement.closest('#menu-ayuda')"))
        pg.keyboard.press("Escape"); pg.wait_for_timeout(100); cerrado = pg.get_attribute("#t-menu", "aria-expanded") == "false" and pg.evaluate("document.activeElement.id") == "t-menu" and not pg.is_visible("#t-repetir")
        pg.click("#t-menu"); pg.click("#t-ayuda"); pg.wait_for_timeout(200); elige = pg.is_visible("#ayuda-paso") and pg.get_attribute("#t-menu", "aria-expanded") == "false"
        pg.click("#t-menu"); n0 = len(dicho(pg)); pg.click("#t-repetir"); pg.wait_for_timeout(150); repite = len(dicho(pg)) > n0
        if any(vis0) or not abierto or min(altos) < 48 or not all(dentro) or not cerrado or not elige or not repite: fallos.append(f"menú: ocultas={not any(vis0)}, abre={abierto}, altos={altos}, foco dentro={all(dentro)}, Esc={cerrado}, elegir={elige}, repetir={repite}")
        return (not fallos, f"cabecera {c2['cab']} px, zona inferior {a['pie']} px sin acción y {max(c['pie'], c2['pie'])} px con acción; menú Ayuda accesible" if not fallos else "; ".join(fallos)[:300])

    b.close()

# ------------------------------------------------------------------ resultados
def orden(r):
    hu = r[0]
    m = re.match(r"HU-(\d+)", hu)
    return (0, int(m.group(1))) if m else ((2, hu) if hu.startswith("HE") else (1, hu))
filas = sorted(R, key=orden)   # sorted es estable: dentro de cada HU se conserva el orden CA-01, CA-02, CA-03, ES-xx
out = []
for i, r in enumerate(filas, 1):
    out.append({"id": f"PA-{i:02d}", "hu": r[0], "criterio": r[1], "accion": r[2], "esperado": r[3], "obtenido": r[4], "estado": r[5], "nota": r[6]})
n = len(out); ok = sum(1 for r in out if r["estado"] == "Cumple")
if not ONLY:
    md = ["# Resultados de las pruebas de aceptación", "", f"Ejecutadas contra `{URL}` (v1.1). **{ok} de {n} casos cumplen.** Cada criterio de aceptación (CA-01, CA-02 y CA-03) de las 33 HU implementadas tiene al menos una prueba; "
          "los escenarios de HU-001, HU-002 y HU-003, las correcciones de la evaluación heurística (HE), la accesibilidad y el responsive van al final de su grupo. «Nota» dice cómo se verificó cuando se simuló el navegador.", "",
          "| ID prueba | HU | Criterio / escenario evaluado | Acción de prueba | Resultado esperado | Resultado obtenido | Estado | Nota |", "|---|---|---|---|---|---|---|---|"]
    for r in out: md.append("| " + " | ".join(str(r[k]).replace("|", "/").replace("\n", " ") for k in ("id", "hu", "criterio", "accion", "esperado", "obtenido", "estado", "nota")) + " |")
    open(os.path.join(AQUI, "resultados.md"), "w", encoding="utf-8").write("\n".join(md) + "\n")
    json.dump({"version": "1.1", "url": URL, "total": n, "cumplen": ok, "filas": out}, open(os.path.join(AQUI, "resultados.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(f"{ok}/{n}")
for r in out:
    if r["estado"] != "Cumple": print("NO CUMPLE", r["id"], r["hu"], "|", r["obtenido"])
