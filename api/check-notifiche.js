import webpush from "web-push";

const DB_URL = "https://calendario-famiglia-855ce-default-rtdb.europe-west1.firebasedatabase.app";

const publicVapidKey = process.env.VAPID_PUBLIC_KEY || process.env.PUBLIC_VAPID_KEY;
const privateVapidKey = process.env.VAPID_PRIVATE_KEY || process.env.PRIVATE_VAPID_KEY;

webpush.setVapidDetails(
  "mailto:tua-email@esempio.it",
  publicVapidKey,
  privateVapidKey
);

function calcolaProssimaDataOra(dataOraStr, ricorrenza) {
  const data = new Date(dataOraStr);
  if (Number.isNaN(data.getTime())) return null;

  if (ricorrenza === "settimanale") {
    data.setDate(data.getDate() + 7);
  } else if (ricorrenza === "mensile") {
    data.setMonth(data.getMonth() + 1);
  } else if (ricorrenza === "annuale") {
    data.setFullYear(data.getFullYear() + 1);
  } else {
    return null;
  }

  const y = data.getFullYear();
  const m = String(data.getMonth() + 1).padStart(2, "0");
  const d = String(data.getDate()).padStart(2, "0");
  const hh = String(data.getHours()).padStart(2, "0");
  const mm = String(data.getMinutes()).padStart(2, "0");

  return `${y}-${m}-${d}T${hh}:${mm}`;
}

export default async function handler(req, res) {
  try {
    const minutoAttuale = Math.floor(Date.now() / 60000);

    const [appRes, devRes] = await Promise.all([
      fetch(`${DB_URL}/appuntamenti.json`),
      fetch(`${DB_URL}/dispositivi.json`)
    ]);

    const appuntamenti = (await appRes.json()) || {};
    const dispositivi = (await devRes.json()) || {};

    const subs = Object.values(dispositivi)
      .map((d) => d && d.subscription)
      .filter(Boolean);

    let inviate = 0;

    for (const [id, ev] of Object.entries(appuntamenti)) {
      if (!ev || ev.notificato) continue;

      const triggerMinuto =
        typeof ev.timestampNotifica === "number"
          ? ev.timestampNotifica
          : ev.timestampMinuto;

      if (typeof triggerMinuto === "number" && triggerMinuto <= minutoAttuale) {
        const oraEvento = ev.dataOra
          ? new Date(ev.dataOra).toLocaleTimeString("it-IT", {
              hour: "2-digit",
              minute: "2-digit",
              timeZone: "Europe/Rome"
            })
          : "";

        const anticipoMin = Number(ev.anticipo || 0);
        const infoAnticipo = anticipoMin > 0 ? ` (tra ${anticipoMin} min)` : "";

        const payload = JSON.stringify({
          title: "📅 Calendario Famiglia",
          body: oraEvento
            ? `${ev.titolo} — ${oraEvento}${infoAnticipo}`
            : `${ev.titolo}${infoAnticipo}`
        });

        await Promise.allSettled(
          subs.map((sub) => webpush.sendNotification(sub, payload))
        );

        const prossimaDataOra = calcolaProssimaDataOra(ev.dataOra, ev.ricorrenza);

        if (prossimaDataOra) {
          const nuovoTimestampMinuto = Math.floor(new Date(prossimaDataOra).getTime() / 60000);
          const nuovoTimestampNotifica =
            Math.floor((new Date(prossimaDataOra).getTime() - anticipoMin * 60000) / 60000);

          await fetch(`${DB_URL}/appuntamenti/${id}.json`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              dataOra: prossimaDataOra,
              timestampMinuto: nuovoTimestampMinuto,
              timestampNotifica: nuovoTimestampNotifica,
              notificato: false
            })
          });
        } else {
          await fetch(`${DB_URL}/appuntamenti/${id}.json`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ notificato: true })
          });
        }

        inviate++;
      }
    }

    return res.status(200).json({ ok: true, minutoAttuale, notificheInviate: inviate });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
}
