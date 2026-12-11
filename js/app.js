"use strict";

const TIPOS = {
  test: "Tipo test",
  multiple: "Varias respuestas",
  vf: "Verdadero o falso",
  rellenar: "Rellenar huecos",
  unir: "Unir con flechas",
  ordenar: "Ordenar",
  clasificar: "Clasificar",
};
const COLORES = ["#c2791c", "#2f7fb8", "#8e5bb5", "#2d8f6f", "#c24d72", "#6f7f26"];

const $ = (selector) => document.querySelector(selector);

let estado = { ejercicios: [], notas: [], banco: false };

/* ---------- utilidades ---------- */
function el(etiqueta, atributos = {}, ...hijos) {
  const nodo = document.createElement(etiqueta);
  for (const [clave, valor] of Object.entries(atributos)) {
    if (clave === "class") nodo.className = valor;
    else if (clave.startsWith("on")) nodo.addEventListener(clave.slice(2), valor);
    else if (valor !== false && valor != null) nodo.setAttribute(clave, valor === true ? "" : valor);
  }
  nodo.append(...hijos.filter((h) => h != null && h !== false));
  return nodo;
}

function barajar(lista) {
  const copia = [...lista];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
}

/* Barajado que nunca deja la lista en su orden original. */
function desordenar(lista) {
  let copia = barajar(lista);
  while (lista.length > 1 && copia.every((x, i) => x === lista[i])) copia = barajar(lista);
  return copia;
}

/* Ignora mayúsculas, tildes, artículos y puntuación al comparar respuestas escritas. */
function normalizar(texto) {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[.,;:¡!¿?"«»]/g, "")
    .trim()
    .replace(/^(el|la|los|las|un|una)\s+/, "")
    .replace(/\s+/g, " ");
}

/*
 * Cada tipo de ejercicio pinta sus controles dentro de `caja` y devuelve:
 *   completo()  -> ¿ha respondido a todo?
 *   corregir()  -> marca aciertos y fallos; devuelve { aciertos, total, detalles }
 */
const RENDER = {
  test(p, caja, id) {
    const opciones = barajar(p.opciones.map((texto, i) => ({ texto, ok: i === p.correcta })));
    return eleccion(caja, id, opciones, "radio", p.explicacion);
  },

  multiple(p, caja, id) {
    const opciones = barajar(p.opciones.map((texto, i) => ({ texto, ok: p.correctas.includes(i) })));
    return eleccion(caja, id, opciones, "checkbox", p.explicacion);
  },

  vf(p, caja, id) {
    const opciones = [{ texto: "Verdadero", ok: p.verdadero }, { texto: "Falso", ok: !p.verdadero }];
    return eleccion(caja, id, opciones, "radio", p.explicacion);
  },

  rellenar(p, caja) {
    const campos = [];
    const parrafo = el("p", { class: "texto-huecos" });
    p.texto.split(/\[(\d+)\]/).forEach((trozo, i) => {
      if (i % 2 === 0) return parrafo.append(trozo);
      const campo = el("input", {
        type: "text",
        class: "hueco",
        autocomplete: "off",
        spellcheck: "false",
        "aria-label": `Hueco ${trozo}`,
      });
      campos[trozo - 1] = campo;
      parrafo.append(campo);
    });
    caja.append(parrafo);

    if (estado.banco) {
      const propias = p.huecos.map((h) => h[0]);
      const otras = PREGUNTAS.filter((q) => q.tipo === "rellenar" && q !== p && q.tema === p.tema)
        .flatMap((q) => q.huecos.map((h) => h[0]))
        .filter((palabra) => !propias.includes(palabra));
      const banco = barajar([...propias, ...barajar(otras).slice(0, 3)]);
      caja.append(el("div", { class: "banco", "aria-label": "Banco de palabras" }, ...banco.map((x) => el("span", {}, x))));
    }

    return {
      completo: () => campos.every((c) => c.value.trim()),
      corregir() {
        const usados = new Set();
        const detalles = [];
        let aciertos = 0;
        campos.forEach((campo, i) => {
          const escrito = normalizar(campo.value);
          const candidatos = p.sinOrden ? p.huecos.map((_, j) => j) : [i];
          const j = candidatos.find((c) => !usados.has(c) && p.huecos[c].some((r) => normalizar(r) === escrito));
          const bien = j !== undefined;
          if (bien) {
            usados.add(j);
            aciertos++;
          }
          campo.classList.add(bien ? "bien" : "mal");
          campo.disabled = true;
        });
        campos.forEach((campo, i) => {
          if (campo.classList.contains("bien")) return;
          const j = p.sinOrden ? p.huecos.findIndex((_, k) => !usados.has(k)) : i;
          usados.add(j);
          detalles.push(`Hueco ${i + 1}: escribiste «${campo.value.trim()}», la respuesta es «${p.huecos[j][0]}».`);
        });
        detalles.push(p.explicacion);
        return { aciertos, total: campos.length, detalles };
      },
    };
  },

  unir(p, caja) {
    const izquierda = barajar(p.parejas.map((_, i) => i));
    const derecha = desordenar(izquierda);
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("aria-hidden", "true");
    const uniones = new Map(); // índice izquierda -> índice derecha
    const botones = [{}, {}];
    let activa = null; // { lado, i }
    let guia = null;
    let arrastre = null;
    let corregido = false;
    let resultado = [];

    const columnas = [izquierda, derecha].map((orden, lado) =>
      el("div", { class: "columna" }, ...orden.map((i) => {
        const boton = el("button", { type: "button", class: "ficha", "data-lado": lado, "data-i": i }, p.parejas[i][lado]);
        botones[lado][i] = boton;
        return boton;
      })));
    const zona = el("div", { class: "unir" }, ...columnas, svg);
    caja.append(el("p", { class: "ayuda" }, "Pulsa un elemento y después su pareja, o arrastra de uno a otro. Pulsa uno ya unido para soltarlo."), zona);

    function punto(boton) {
      const base = zona.getBoundingClientRect();
      const r = boton.getBoundingClientRect();
      const x = boton.dataset.lado === "0" ? r.right : r.left;
      return [x - base.left, r.top + r.height / 2 - base.top];
    }

    function linea([x1, y1], [x2, y2], color, clase) {
      const l = document.createElementNS(svg.namespaceURI, "line");
      Object.entries({ x1, y1, x2, y2 }).forEach(([k, v]) => l.setAttribute(k, v));
      if (color) l.style.stroke = color;
      if (clase) l.setAttribute("class", clase);
      svg.append(l);
      return l;
    }

    function dibujar() {
      svg.replaceChildren();
      guia = null;
      Object.values(botones[0]).concat(Object.values(botones[1])).forEach((b) => {
        b.classList.remove("unida", "activa");
        b.style.removeProperty("--color");
        b.removeAttribute("aria-label");
      });
      [...uniones].forEach(([a, b], n) => {
        let color = COLORES[n % COLORES.length];
        if (corregido) color = a === b ? "var(--bien)" : "var(--mal)";
        for (const boton of [botones[0][a], botones[1][b]]) {
          boton.classList.add("unida");
          boton.style.setProperty("--color", color);
          if (corregido) boton.classList.add(a === b ? "bien" : "mal");
        }
        botones[0][a].setAttribute("aria-label", `${p.parejas[a][0]}, unido con ${p.parejas[b][1]}`);
        linea(punto(botones[0][a]), punto(botones[1][b]), color);
      });
      if (activa) botones[activa.lado][activa.i].classList.add("activa");
    }

    function soltar(lado, i) {
      for (const [a, b] of uniones) if ((lado === 0 ? a : b) === i) uniones.delete(a);
    }

    function unir(uno, otro) {
      const [a, b] = uno.lado === 0 ? [uno.i, otro.i] : [otro.i, uno.i];
      soltar(0, a);
      soltar(1, b);
      uniones.set(a, b);
      activa = null;
    }

    function pulsar(ficha) {
      if (activa && activa.lado !== ficha.lado) unir(activa, ficha);
      else if (activa && activa.i === ficha.i) activa = null;
      else {
        soltar(ficha.lado, ficha.i);
        activa = ficha;
      }
      dibujar();
    }

    const datos = (boton) => ({ lado: Number(boton.dataset.lado), i: Number(boton.dataset.i) });

    zona.addEventListener("pointerdown", (e) => {
      const boton = e.target.closest(".ficha");
      if (!boton || corregido || e.button !== 0) return;
      arrastre = { boton, x: e.clientX, y: e.clientY, movido: false };
      boton.setPointerCapture(e.pointerId);
    });
    zona.addEventListener("pointermove", (e) => {
      if (!arrastre) return;
      if (!arrastre.movido && Math.hypot(e.clientX - arrastre.x, e.clientY - arrastre.y) < 8) return;
      if (!arrastre.movido) {
        arrastre.movido = true;
        const origen = datos(arrastre.boton);
        soltar(origen.lado, origen.i);
        activa = origen;
        dibujar();
      }
      const base = zona.getBoundingClientRect();
      guia?.remove();
      guia = linea(punto(arrastre.boton), [e.clientX - base.left, e.clientY - base.top], null, "guia");
    });
    zona.addEventListener("pointerup", (e) => {
      if (!arrastre) return;
      const { movido } = arrastre;
      arrastre = null;
      if (!movido) return;
      const destino = document.elementFromPoint(e.clientX, e.clientY)?.closest(".ficha");
      if (destino && zona.contains(destino) && datos(destino).lado !== activa.lado) unir(activa, datos(destino));
      else activa = null;
      zona.dataset.arrastrado = "1"; // el click que sigue a un arrastre no cuenta
      setTimeout(() => delete zona.dataset.arrastrado);
      dibujar();
    });
    zona.addEventListener("pointercancel", () => {
      arrastre = null;
      activa = null;
      dibujar();
    });
    // El click cubre ratón, toque y teclado.
    zona.addEventListener("click", (e) => {
      const boton = e.target.closest(".ficha");
      if (boton && !corregido && !zona.dataset.arrastrado) pulsar(datos(boton));
    });
    new ResizeObserver(() => { if (!arrastre) dibujar(); }).observe(zona);

    return {
      completo: () => uniones.size === p.parejas.length,
      corregir() {
        corregido = true;
        activa = null;
        dibujar();
        Object.values(botones[0]).concat(Object.values(botones[1])).forEach((b) => (b.disabled = true));
        resultado = p.parejas.map(([a, b, porque], i) => ({ bien: uniones.get(i) === i, texto: `${a} → ${b}. ${porque}` }));
        return {
          aciertos: resultado.filter((r) => r.bien).length,
          total: p.parejas.length,
          detalles: resultado.map((r) => `${r.bien ? "✔" : "✘"} ${r.texto}`),
        };
      },
    };
  },

  ordenar(p, caja) {
    let orden = desordenar(p.elementos.map((_, i) => i));
    let tocado = false;
    const lista = el("ul", { class: "lista numerada" });

    function pintar(foco) {
      lista.replaceChildren(...orden.map((i, pos) => {
        const boton = (salto, simbolo, nombre) => el("button", {
          type: "button",
          class: "boton mover",
          "aria-label": `${nombre} ${p.elementos[i][0]}`,
          "data-clave": `${i}${salto}`,
          disabled: pos + salto < 0 || pos + salto >= orden.length,
          onclick: () => {
            [orden[pos], orden[pos + salto]] = [orden[pos + salto], orden[pos]];
            tocado = true;
            pintar(`${i}${salto}`);
          },
        }, simbolo);
        return el("li", {}, el("span", {}, p.elementos[i][0]), boton(-1, "▲", "Subir"), boton(1, "▼", "Bajar"));
      }));
      if (foco) lista.querySelector(`[data-clave="${foco}"]:not(:disabled)`)?.focus();
    }
    pintar();
    caja.append(el("p", { class: "ayuda" }, "Usa las flechas ▲ ▼ para mover cada elemento."), lista);

    return {
      completo: () => tocado,
      falta: "Mueve los elementos con las flechas antes de corregir.",
      corregir() {
        let aciertos = 0;
        [...lista.children].forEach((li, pos) => {
          const bien = orden[pos] === pos;
          if (bien) aciertos++;
          li.classList.add(bien ? "bien" : "mal");
          li.querySelectorAll("button").forEach((b) => (b.disabled = true));
        });
        return {
          aciertos,
          total: orden.length,
          detalles: ["Orden correcto:", ...p.elementos.map(([texto, porque], i) => `${i + 1}. ${texto}: ${porque}`)],
        };
      },
    };
  },

  clasificar(p, caja) {
    const orden = barajar(p.elementos.map((_, i) => i));
    const elegidos = new Map();
    const filas = orden.map((i) => {
      const botones = p.grupos.map((nombre, g) => el("button", {
        type: "button",
        class: "boton",
        "aria-pressed": "false",
        onclick: () => {
          elegidos.set(i, g);
          botones.forEach((b, k) => b.setAttribute("aria-pressed", String(k === g)));
        },
      }, nombre));
      return el("li", {}, el("span", {}, p.elementos[i][0]), el("div", { class: "grupos" }, ...botones));
    });
    caja.append(el("ul", { class: "lista clasificar" }, ...filas));

    return {
      completo: () => elegidos.size === p.elementos.length,
      corregir() {
        let aciertos = 0;
        const detalles = orden.map((i, n) => {
          const [texto, grupo, porque] = p.elementos[i];
          const bien = elegidos.get(i) === grupo;
          if (bien) aciertos++;
          filas[n].classList.add(bien ? "bien" : "mal");
          filas[n].querySelectorAll("button").forEach((b) => (b.disabled = true));
          return `${bien ? "✔" : "✘"} ${texto} → ${p.grupos[grupo]}. ${porque}`;
        });
        return { aciertos, total: orden.length, detalles };
      },
    };
  },
};

/* Tipo test, varias respuestas y verdadero/falso comparten esta función. */
function eleccion(caja, id, opciones, clase, explicacion) {
  const entradas = opciones.map(() => el("input", { type: clase, name: id }));
  const etiquetas = opciones.map((o, i) => el("label", { class: "opcion" }, entradas[i], el("span", {}, o.texto)));
  caja.append(el("div", { class: "opciones" }, ...etiquetas));

  return {
    completo: () => entradas.some((e) => e.checked),
    corregir() {
      let fallos = 0;
      opciones.forEach((o, i) => {
        const marcada = entradas[i].checked;
        entradas[i].disabled = true;
        if (o.ok) etiquetas[i].classList.add("bien");
        else if (marcada) etiquetas[i].classList.add("mal");
        if (o.ok !== marcada) fallos++;
      });
      const correctas = opciones.filter((o) => o.ok).map((o) => o.texto);
      const detalles = fallos ? [`Respuesta correcta: ${correctas.join("; ")}.`, explicacion] : [explicacion];
      return { aciertos: fallos ? 0 : 1, total: 1, detalles };
    },
  };
}

/* ---------- examen ---------- */
function tarjetaEjercicio(pregunta, numero) {
  const id = `ej${numero}`;
  const enunciado = pregunta.enunciado || "Completa los huecos.";
  const caja = el("div");
  const aviso = el("p", { class: "aviso", role: "alert", hidden: true });
  const boton = el("button", { type: "button", class: "boton principal" }, "Corregir");
  const correccion = el("div", { "aria-live": "polite" });
  const tarjeta = el("article", { class: "tarjeta", id },
    el("p", { class: "etiqueta" }, `Ejercicio ${numero + 1} · ${TIPOS[pregunta.tipo]} · Tema ${pregunta.tema}`),
    el("h2", {}, enunciado),
    caja, aviso, boton, correccion);

  const control = RENDER[pregunta.tipo](pregunta, caja, id);

  boton.addEventListener("click", () => {
    if (!control.completo() && !boton.dataset.confirmado) {
      // En "ordenar" el orden inicial puede ser la respuesta del alumno: se admite al segundo clic.
      aviso.textContent = pregunta.tipo === "ordenar"
        ? "No has movido nada. Si quieres corregirlo así, pulsa otra vez."
        : "Te falta algo por responder.";
      aviso.hidden = false;
      if (pregunta.tipo === "ordenar") boton.dataset.confirmado = "1";
      return;
    }
    aviso.hidden = true;
    boton.hidden = true;
    const r = control.corregir();
    const todo = r.aciertos === r.total;
    const titulo = todo ? "✔ ¡Correcto!" : r.aciertos ? `✘ Casi: ${r.aciertos} de ${r.total}` : "✘ Incorrecto";
    correccion.append(el("div", { class: `correccion ${todo ? "bien" : "mal"}` },
      el("h3", {}, titulo),
      r.detalles.length === 1
        ? el("p", {}, r.detalles[0])
        : el("ul", {}, ...r.detalles.map((d) => el("li", {}, d)))));
    estado.notas[numero] = r.aciertos / r.total;
    actualizarMarcador();
  });

  return tarjeta;
}

function actualizarMarcador() {
  const total = estado.ejercicios.length;
  const hechas = estado.notas.filter((n) => n !== undefined);
  const puntos = hechas.reduce((a, b) => a + b, 0);
  $("#progreso").textContent = `${hechas.length}/${total} corregidos · ${formato(puntos)} puntos`;
  $("#barra-relleno").style.width = `${(hechas.length / total) * 100}%`;
  if (hechas.length === total) mostrarResultado(puntos, total);
}

const formato = (n) => n.toLocaleString("es-ES", { maximumFractionDigits: 1 });

function mostrarResultado(puntos, total) {
  const nota = (puntos / total) * 10;
  const mensaje = nota >= 9 ? "¡Excelente! Digno de un faraón."
    : nota >= 7 ? "Muy bien. Repasa los pocos fallos."
    : nota >= 5 ? "Aprobado, pero conviene repasar."
    : "Toca repasar los apuntes y volver a intentarlo.";
  const falladas = estado.ejercicios.filter((_, i) => estado.notas[i] < 1);
  const caja = $("#resultado");
  caja.replaceChildren(
    el("h2", {}, "Examen terminado"),
    el("p", { class: "nota" }, formato(nota)),
    el("p", {}, mensaje),
    el("div", { class: "acciones" },
      falladas.length > 0 && el("button", { type: "button", class: "boton principal", onclick: () => empezar(barajar(falladas)) }, `Repetir los ${falladas.length === 1 ? "fallados (1)" : `${falladas.length} fallados`}`),
      el("button", { type: "button", class: "boton", onclick: volverAlInicio }, "Nuevo examen")));
  caja.hidden = false;
}

/* Reparte los ejercicios entre los tipos elegidos para que haya variedad. */
function generar(temas, tipos, cantidad) {
  const montones = barajar(tipos)
    .map((tipo) => barajar(PREGUNTAS.filter((p) => p.tipo === tipo && temas.includes(p.tema))))
    .filter((m) => m.length);
  const elegidas = [];
  while (elegidas.length < cantidad && montones.some((m) => m.length)) {
    for (const monton of montones) {
      if (monton.length && elegidas.length < cantidad) elegidas.push(monton.pop());
    }
  }
  return barajar(elegidas);
}

function empezar(ejercicios) {
  estado.ejercicios = ejercicios;
  estado.notas = new Array(ejercicios.length);
  $("#inicio").hidden = true;
  $("#examen").hidden = false;
  $("#resultado").hidden = true;
  $("#ejercicios").replaceChildren(...ejercicios.map(tarjetaEjercicio));
  actualizarMarcador();
  window.scrollTo(0, 0);
}

function volverAlInicio() {
  $("#examen").hidden = true;
  $("#inicio").hidden = false;
  window.scrollTo(0, 0);
}

/* ---------- inicio ---------- */
function casillas(contenedor, nombre, entradas) {
  $(contenedor).append(...entradas.map(([valor, texto]) =>
    el("label", { class: "casilla" }, el("input", { type: "checkbox", name: nombre, value: valor, checked: true }), texto)));
}

casillas("#opciones-temas", "tema", Object.entries(TEMAS).map(([n, t]) => [n, `${n}. ${t}`]));
casillas("#opciones-tipos", "tipo", Object.entries(TIPOS));

$("#configuracion").addEventListener("submit", (e) => {
  e.preventDefault();
  const marcados = (nombre) => [...document.querySelectorAll(`input[name="${nombre}"]:checked`)].map((x) => x.value);
  const preguntas = generar(marcados("tema").map(Number), marcados("tipo"), Number($("#cantidad").value));
  $("#aviso").hidden = preguntas.length > 0;
  $("#aviso").textContent = "Elige al menos un tema y un tipo de ejercicio.";
  if (!preguntas.length) return;
  estado.banco = $("#banco").checked;
  empezar(preguntas);
});

$("#salir").addEventListener("click", () => {
  const empezado = estado.notas.some((n) => n !== undefined);
  const terminado = !$("#resultado").hidden;
  if (!empezado || terminado || confirm("¿Salir del examen? Se perderá el progreso.")) volverAlInicio();
});
