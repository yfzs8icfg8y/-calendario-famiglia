import webpush from "web-push";

const DB_URL = "https://calendario-famiglia-855ce-default-rtdb.europe-west1.firebasedatabase.app";

webpush.setVapidDetails(
  "mailto:tua-email@esempio.it",
  process.env.VAPID_PUBLIC_KEY,
  process.env.VAPID_PRIVATE_KEY
);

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
      if (typeof ev.timestampMinuto === "number" && ev.timestampMinuto <= minutoAttuale) {
        const payload = JSON.stringify({
          title: "📅 Calendario Famiglia",
          body: `${ev.titolo} — ${new Date(ev.dataOra).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}`
        });

        await Promise.allSettled(
          subs.map((sub) => webpush.sendNotification(sub, payload))
        );

        await fetch(`${DB_URL}/appuntamenti/${id}.json`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ notificato: true })
        });

        inviate++;
      }
    }

    return res.status(200).json({ ok: true, minutoAttuale, notificheInviate: inviate });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
}
