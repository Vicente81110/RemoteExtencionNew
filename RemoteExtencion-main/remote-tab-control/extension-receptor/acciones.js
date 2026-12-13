// ==========================================================
// Acciones remotas. Este archivo es IDÉNTICO en la extensión
// receptora y en la director (cada extensión necesita su copia).
// Cada acción recibe un objeto de parámetros y devuelve datos
// simples, o lanza un Error con un mensaje legible.
// ==========================================================

const COMANDOS_MEDIA = ["play", "pause", "toggle", "mute", "unmute", "back", "forward"];

function idValido(id) {
  if (!Number.isInteger(id)) throw new Error("Pestaña inválida");
  return id;
}

function blobADataUrl(blob) {
  return new Promise((resolve, reject) => {
    const lector = new FileReader();
    lector.onload = () => resolve(lector.result);
    lector.onerror = () => reject(new Error("No se pudo procesar la imagen"));
    lector.readAsDataURL(blob);
  });
}

// Esta función se inyecta DENTRO de la página: debe ser autocontenida.
async function controlarMedios(cmd) {
  const todos = Array.from(document.querySelectorAll("video, audio"));
  const listos = todos.filter((m) => m.readyState > 0);
  const medios = listos.length ? listos : todos;
  if (!medios.length) return { found: 0 };
  let bloqueado = false;
  for (const m of medios) {
    try {
      if (cmd === "play") await m.play();
      else if (cmd === "pause") m.pause();
      else if (cmd === "toggle") { if (m.paused) await m.play(); else m.pause(); }
      else if (cmd === "mute") m.muted = true;
      else if (cmd === "unmute") m.muted = false;
      else if (cmd === "back") m.currentTime = Math.max(0, m.currentTime - 10);
      else if (cmd === "forward") m.currentTime = m.currentTime + 10;
    } catch (e) {
      bloqueado = true; // el navegador impidió reproducir sin interacción previa
    }
  }
  const p = medios[0];
  return {
    found: medios.length,
    paused: p.paused,
    muted: p.muted,
    time: Math.floor(p.currentTime),
    duration: isFinite(p.duration) ? Math.floor(p.duration) : null,
    blocked: bloqueado,
  };
}

const ACCIONES = {
  async tabs_list() {
    const tabs = await chrome.tabs.query({});
    return tabs.map((t) => ({
      id: t.id,
      windowId: t.windowId,
      title: (t.title || "").slice(0, 90),
      url: (t.url || "").slice(0, 140),
      active: !!t.active,
      audible: !!t.audible,
      muted: !!(t.mutedInfo && t.mutedInfo.muted),
    }));
  },

  async tab_close({ tabId }) {
    await chrome.tabs.remove(idValido(tabId));
    return {};
  },

  async tab_activate({ tabId }) {
    const tab = await chrome.tabs.update(idValido(tabId), { active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
    return {};
  },

  async tab_reload({ tabId }) {
    await chrome.tabs.reload(idValido(tabId));
    return {};
  },

  async tab_mute({ tabId, muted }) {
    await chrome.tabs.update(idValido(tabId), { muted: !!muted });
    return {};
  },

  async media({ tabId, cmd }) {
    idValido(tabId);
    if (!COMANDOS_MEDIA.includes(cmd)) throw new Error("Comando desconocido");
    let resultados;
    try {
      resultados = await chrome.scripting.executeScript({
        target: { tabId, allFrames: true },
        func: controlarMedios,
        args: [cmd],
      });
    } catch (e) {
      throw new Error("No se puede controlar esta pestaña (página protegida)");
    }
    const con = resultados.map((r) => r.result).filter((r) => r && r.found > 0);
    if (!con.length) throw new Error("No hay video ni audio en esa pestaña");
    return { ...con[0], blocked: con.some((c) => c.blocked) };
  },

  // Captura la pestaña visible de la ventana de Chrome que se usó último.
  async capture({ maxWidth }) {
    const ancho = Math.min(1600, Math.max(320, Number(maxWidth) || 960));
    const ventana = await chrome.windows.getLastFocused();
    if (ventana.state === "minimized") throw new Error("Chrome está minimizado en esa PC");
    const [activa] = await chrome.tabs.query({ active: true, windowId: ventana.id });

    let dataUrl;
    try {
      dataUrl = await chrome.tabs.captureVisibleTab(ventana.id, { format: "jpeg", quality: 80 });
    } catch (e) {
      throw new Error("No se pudo capturar (página protegida o ventana oculta)");
    }

    // Se reduce el tamaño para que viaje rápido por la red
    const original = await (await fetch(dataUrl)).blob();
    const bmp = await createImageBitmap(original);
    const escala = Math.min(1, ancho / bmp.width);
    const w = Math.round(bmp.width * escala);
    const h = Math.round(bmp.height * escala);
    const lienzo = new OffscreenCanvas(w, h);
    lienzo.getContext("2d").drawImage(bmp, 0, 0, w, h);
    bmp.close();
    const reducida = await lienzo.convertToBlob({ type: "image/jpeg", quality: 0.55 });

    return {
      image: await blobADataUrl(reducida),
      width: w,
      height: h,
      tabId: activa ? activa.id : null,
      title: activa ? (activa.title || "").slice(0, 90) : "",
    };
  },
};

async function ejecutarAccion(action, params) {
  const fn = Object.prototype.hasOwnProperty.call(ACCIONES, action) ? ACCIONES[action] : null;
  if (!fn) throw new Error("Acción desconocida: " + action);
  return await fn(params && typeof params === "object" ? params : {});
}

// Ejecuta un comando recibido del servidor y devuelve el resultado
async function manejarComando(socket, m) {
  let respuesta;
  try {
    respuesta = { ok: true, data: await ejecutarAccion(m.action, m.params) };
  } catch (e) {
    respuesta = { ok: false, error: (e && e.message) || String(e) };
  }
  if (socket && socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({ type: "result", to: m.from, request_id: m.request_id, ...respuesta }));
  }
}
