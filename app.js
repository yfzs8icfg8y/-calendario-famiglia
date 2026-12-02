import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getDatabase, ref, push, onValue, query, orderByChild } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js";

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

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);

function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  return Uint8Array.from([...rawData].map((char) => char.charCodeAt(0)));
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
  if (!titolo || !dataOra) return alert("Inserisci titolo e data/ora!");

  const timestampMinuto = Math.floor(new Date(dataOra).getTime() / 60000);

  await push(ref(db, "appuntamenti"), {
    titolo,
    dataOra,
    timestampMinuto,
    notificato: false
  });

  document.getElementById("titolo").value = "";
  document.getElementById("dataOra").value = "";
});

const eventiRef = query(ref(db, "appuntamenti"), orderByChild("timestampMinuto"));
onValue(eventiRef, (snapshot) => {
  const lista = document.getElementById("lista-eventi");
  lista.innerHTML = "";
  const items = [];
  snapshot.forEach((child) => items.push(child.val()));

  if (items.length === 0) {
    lista.innerHTML = "<small>Nessun appuntamento in programma.</small>";
    return;
  }

  items.forEach((ev) => {
    const dataFormattata = new Date(ev.dataOra).toLocaleString("it-IT", {
      dateStyle: "short",
      timeStyle: "short"
    });
    lista.innerHTML += `<div class="evento"><strong>${ev.titolo}</strong><br><small>🕒 ${dataFormattata}</small></div>`;
  });
});
