import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import {
  getDatabase,
  ref,
  push,
  update,
  remove,
  onValue,
  query,
  orderByChild
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js";

const firebaseConfig = {
  apiKey: "AIzaSyAToon3b2X_FygVmjBIEjFZHI9ImDYbJyo",
  authDomain: "calendario-famiglia-855ce.firebaseapp.com",
  databaseURL: "https://calendario-famiglia-855ce-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "calendario-famiglia-855ce",
  storageBucket: "calendario-famiglia-855ce.firebasestorage.app",
  messagingSenderId: "1013417677355",
  appId: "1:1013417677355:web:894a3501c430a15242d06e",
  measurementId: "G-WGP6JH46T5"
};

const PUBLIC_VAPID_KEY = "BJg2d2AdX9iyxmX-bDilG4vMkg1dYI9NbK1baGsEWcyMxM6OGI152gEgqfFsfkSyL1WqlsAXius4h6GiLeXm1lM";

const MEMBRI_INFO = {
  tutti: { label: "👥 Tutti", color: "#007AFF" },
  papa: { label: "👨 Papà", color: "#34C759" },
  mamma: { label: "👩 Mamma", color: "#FF2D55" },
  bambini: { label: "🧒 Bambini", color: "#FF9500" }
};

const ANTICIPO_LABELS = {
  0: "All'ora esatta",
  15: "15 min prima",
  60: "1 ora prima",
  1440: "1 giorno prima"
};

const RICORRENZA_LABELS = {
  nessuna: "Singolo",
  settimanale: "Settimanale",
  mensile: "Mensile",
  annuale: "Annuale"
};

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);

let idInModifica = null;
let tuttiEventi = [];
let dataCalendario = new Date();
let giornoSelezionatoISO = null;

function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  return Uint8Array.from([...rawData].map((char) => char.charCodeAt(0)));
}

function toLocalDateKey(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function calcolaTimestampNotifica(dataOraStr, anticipoMinuti) {
  const eventoMs = new Date(dataOraStr).getTime();
  const notificaMs = eventoMs - Number(anticipoMinuti || 0) * 60000;
  return Math.floor(notificaMs / 60000);
}

function resetForm() {
  idInModifica = null;
  document.getElementById("form-titolo").textContent = "Nuovo Appuntamento";
  document.getElementById("btn-salva").textContent = "Aggiungi Appuntamento";
  document.getElementById("btn-annulla-modifica").style.display = "none";
  document.getElementById("titolo").value = "";
  document.getElementById("dataOra").value = "";
  document.getElementById("membro").value = "tutti";
  document.getElementById("anticipo").value = "0";
  document.getElementById("ricorrenza").value = "nessuna";
}

document.getElementById("btn-notifiche").addEventListener("click", async () => {
  try {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      return alert("Questo browser non supporta le notifiche push. Su iPhone apri l'app dalla schermata Home.");
    }

    if (!PUBLIC_VAPID_KEY || PUBLIC_VAPID_KEY === "LA_TUA_CHIAVE_PUBBLICA_VAPID") {
      return alert("Manca ancora la chiave pubblica VAPID in app.js.");
    }

    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      return alert("Permesso negato. Controlla le impostazioni di notifica su iPhone.");
    }

    const reg = await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;

    const subscription = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(PUBLIC_VAPID_KEY)
    });

    const safeKey = btoa(subscription.endpoint).replace(/[^a-zA-Z0-9]/g, "_").slice(-80);
    await push(ref(db, "dispositivi/" + safeKey), {
      subscription: JSON.parse(JSON.stringify(subscription)),
      aggiornato: Date.now()
    });

    alert("✅ Notifiche attivate su questo iPhone!");
  } catch (err) {
    alert("Errore: " + err.message);
  }
});

document.getElementById("btn-salva").addEventListener("click", async () => {
  const titolo = document.getElementById("titolo").value.trim();
  const dataOra = document.getElementById("dataOra").value;
  const membro = document.getElementById("membro").value;
  const anticipo = Number(document.getElementById("anticipo").value || 0);
  const ricorrenza = document.getElementById("ricorrenza").value;

  if (!titolo || !dataOra) return alert("Inserisci titolo e data/ora!");

  const timestampMinuto = Math.floor(new Date(dataOra).getTime() / 60000);
  const timestampNotifica = calcolaTimestampNotifica(dataOra, anticipo);

  const payload = {
    titolo,
    dataOra,
    timestampMinuto,
    timestampNotifica,
    membro,
    anticipo,
    ricorrenza,
    notificato: false
  };

  if (idInModifica) {
    await update(ref(db, "appuntamenti/" + idInModifica), payload);
    resetForm();
  } else {
    await push(ref(db, "appuntamenti"), payload);
    resetForm();
  }
});

document.getElementById("btn-annulla-modifica").addEventListener("click", resetForm);

document.getElementById("prev-mese").addEventListener("click", () => {
  dataCalendario = new Date(dataCalendario.getFullYear(), dataCalendario.getMonth() - 1, 1);
  renderCalendario();
});

document.getElementById("next-mese").addEventListener("click", () => {
  dataCalendario = new Date(dataCalendario.getFullYear(), dataCalendario.getMonth() + 1, 1);
  renderCalendario();
});

document.getElementById("btn-mostra-tutti").addEventListener("click", () => {
  giornoSelezionatoISO = null;
  renderCalendario();
  renderLista();
});

function renderCalendario() {
  const griglia = document.getElementById("griglia-calendario");
  const titoloMese = document.getElementById("mese-corrente");
  const statoFiltro = document.getElementById("stato-filtro");

  const anno = dataCalendario.getFullYear();
  const mese = dataCalendario.getMonth();

  titoloMese.textContent = new Date(anno, mese, 1).toLocaleDateString("it-IT", {
    month: "long",
    year: "numeric"
  });

  statoFiltro.textContent = giornoSelezionatoISO
    ? `Filtro attivo: ${giornoSelezionatoISO.split("-").reverse().join("/")}`
    : "Mostrando tutti gli appuntamenti";

  const giorniSettimana = ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"];
  let html = giorniSettimana.map((g) => `<div class="cal-day-name">${g}</div>`).join("");

  const primoGiorno = new Date(anno, mese, 1);
  const offsetLunedi = (primoGiorno.getDay() + 6) % 7;
  const giorniNelMese = new Date(anno, mese + 1, 0).getDate();
  const oggiKey = toLocalDateKey(new Date());

  for (let i = 0; i < offsetLunedi; i++) {
    html += `<div></div>`;
  }

  for (let giorno = 1; giorno <= giorniNelMese; giorno++) {
    const dataGiorno = new Date(anno, mese, giorno);
    const key = toLocalDateKey(dataGiorno);

    const eventiDelGiorno = tuttiEventi.filter((ev) => {
      if (!ev.dataOra) return false;
      return toLocalDateKey(new Date(ev.dataOra)) === key;
    });

    const dots = eventiDelGiorno.slice(0, 3).map((ev) => {
      const col = (MEMBRI_INFO[ev.membro] || MEMBRI_INFO.tutti).color;
      return `<span class="cal-dot" style="background:${col}"></span>`;
    }).join("");

    const classi = ["cal-day"];
    if (key === oggiKey) classi.push("today");
    if (key === giornoSelezionatoISO) classi.push("selected");

    html += `
      <div class="${classi.join(" ")}" data-date="${key}">
        <div>${giorno}</div>
        <div class="cal-dots">${dots}</div>
      </div>
    `;
  }

  griglia.innerHTML = html;

  griglia.querySelectorAll(".cal-day[data-date]").forEach((el) => {
    el.addEventListener("click", () => {
      const clickedDate = el.getAttribute("data-date");
      giornoSelezionatoISO = giornoSelezionatoISO === clickedDate ? null : clickedDate;
      renderCalendario();
      renderLista();
    });
  });
}

function renderLista() {
  const lista = document.getElementById("lista-eventi");
  lista.innerHTML = "";

  const filtrati = giornoSelezionatoISO
    ? tuttiEventi.filter((ev) => ev.dataOra && toLocalDateKey(new Date(ev.dataOra)) === giornoSelezionatoISO)
    : tuttiEventi;

  if (filtrati.length === 0) {
    lista.innerHTML = "<small>Nessun appuntamento in programma.</small>";
    return;
  }

  filtrati.forEach((ev) => {
    const membroInfo = MEMBRI_INFO[ev.membro] || MEMBRI_INFO.tutti;
    const anticipoTesto = ANTICIPO_LABELS[ev.anticipo ?? 0] || "All'ora esatta";
    const ricorrenzaTesto = RICORRENZA_LABELS[ev.ricorrenza || "nessuna"];
    const dataFormattata = new Date(ev.dataOra).toLocaleString("it-IT", {
      dateStyle: "short",
      timeStyle: "short"
    });

    const div = document.createElement("div");
    div.className = "evento";
    div.style.borderLeftColor = membroInfo.color;
    div.innerHTML = `
      <span class="badge" style="background:${membroInfo.color}">${membroInfo.label}</span>
      <div><strong>${ev.titolo}</strong></div>
      <small>🕒 ${dataFormattata} · 🔔 ${anticipoTesto} · 🔁 ${ricorrenzaTesto}</small>
      <div class="evento-azioni">
        <button class="btn-edit" data-id="${ev.id}">Modifica</button>
        <button class="btn-del" data-id="${ev.id}">Elimina</button>
      </div>
    `;

    div.querySelector(".btn-edit").addEventListener("click", () => {
      idInModifica = ev.id;
      document.getElementById("form-titolo").textContent = "Modifica Appuntamento";
      document.getElementById("btn-salva").textContent = "Salva Modifiche";
      document.getElementById("btn-annulla-modifica").style.display = "block";
      document.getElementById("titolo").value = ev.titolo || "";
      document.getElementById("dataOra").value = ev.dataOra || "";
      document.getElementById("membro").value = ev.membro || "tutti";
      document.getElementById("anticipo").value = String(ev.anticipo ?? 0);
      document.getElementById("ricorrenza").value = ev.ricorrenza || "nessuna";
      window.scrollTo({ top: 0, behavior: "smooth" });
    });

    div.querySelector(".btn-del").addEventListener("click", async () => {
      if (confirm(`Vuoi eliminare l'appuntamento "${ev.titolo}"?`)) {
        await remove(ref(db, "appuntamenti/" + ev.id));
        if (idInModifica === ev.id) resetForm();
      }
    });

    lista.appendChild(div);
  });
}

const eventiRef = query(ref(db, "appuntamenti"), orderByChild("timestampMinuto"));
onValue(eventiRef, (snapshot) => {
  const items = [];
  snapshot.forEach((child) => {
    items.push({
      id: child.key,
      ...child.val()
    });
  });

  tuttiEventi = items;
  renderCalendario();
  renderLista();
});
