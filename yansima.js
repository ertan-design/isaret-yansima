/* İşaret Yansıması: el hareketi -> Türkçe söz (ekran + ses) -> GPT olayı.
   Öğretmez; yalnız yansıtır. Kamera görüntüsü tarayıcıda işlenir, hiçbir yere gönderilmez, kaydedilmez. */
const $ = s => document.querySelector(s);
const SURUM = "0.10.14";
const sozluk = await (await fetch("sozluk.json")).json();
const ISARET = Object.fromEntries(sozluk.isaretler.map(i => [i.kod, i]));
const olaylar = [];
let son = { kod: "", t: 0 };

/* yansıt: ekrana yaz, Türkçe söyle, olay yay (window olayı + postMessage + sayfadaki günlük) */
function yansit(kod, guven = 1, kaynak = "kamera") {
  const i = ISARET[kod];
  if (!i || guven < 0.6) return;
  const simdi = performance.now();
  if (son.kod === kod && simdi - son.t < 1200) return;
  son = { kod, t: simdi };
  const el = $("#soz");
  el.classList.remove("gor"); void el.offsetWidth; el.textContent = i.soz; el.classList.add("gor");
  if ("speechSynthesis" in window) {
    const u = new SpeechSynthesisUtterance(i.soz); u.lang = "tr-TR";
    const tr = speechSynthesis.getVoices().find(v => v.lang && v.lang.toLowerCase().startsWith("tr"));
    if (tr) u.voice = tr;
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  }
  const olay = { tur: "isaret", kod, soz: i.soz, olay: i.olay, guven: Math.round(guven * 100) / 100, kaynak, zaman: new Date().toISOString() };
  olaylar.unshift(olay); olaylar.length = Math.min(olaylar.length, 30);
  $("#olaylar").textContent = olaylar.map(o => JSON.stringify(o)).join("\n");
  window.dispatchEvent(new CustomEvent("gpt-isaret", { detail: olay }));
  if (window.parent !== window) window.parent.postMessage(olay, "*");
  document.querySelectorAll(".dokun button").forEach(b => b.classList.toggle("yak", b.dataset.kod === kod));
}

/* kamerasız yol: her işaret bir düğme (erişilebilirlik ve sınama için) */
$("#dokun").replaceChildren(...sozluk.isaretler.map(i => {
  const b = document.createElement("button");
  b.type = "button"; b.dataset.kod = i.kod; b.textContent = `${i.el} · ${i.soz}`;
  b.addEventListener("click", () => { son.kod = ""; yansit(i.kod, 1, "dokunma"); });
  return b;
}));

/* kamera yolu: MediaPipe Gesture Recognizer, tarayıcıda */
let tanima = null, video = $("#kamera"), tuval = $("#iz"), c = tuval.getContext("2d");
async function kameraAc() {
  $("#ac").hidden = true; $("#durum").textContent = "Model yükleniyor…";
  try {
    const { FilesetResolver, GestureRecognizer } = await import(`https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${SURUM}/vision_bundle.mjs`);
    const dosya = await FilesetResolver.forVisionTasks(`https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${SURUM}/wasm`);
    tanima = await GestureRecognizer.createFromOptions(dosya, {
      baseOptions: { modelAssetPath: "model/gesture_recognizer.task", delegate: "GPU" }, runningMode: "VIDEO", numHands: 1 });
    const akis = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: 640, height: 480 }, audio: false });
    video.srcObject = akis; await video.play();
    $("#durum").textContent = "Kamera açık · görüntü cihazda kalır, kaydedilmez";
    document.body.dataset.kamera = "acik";
    dongu();
  } catch (e) {
    $("#durum").textContent = "Kamera açılamadı: " + (e && e.name || "hata") + " · düğmelerle dokunabilirsin";
    document.body.dataset.kamera = "hata:" + (e && e.name || "");
    $("#ac").hidden = false;
  }
}
let sonKare = -1;
function dongu() {
  requestAnimationFrame(dongu);
  if (!tanima || video.readyState < 2 || video.currentTime === sonKare) return;
  sonKare = video.currentTime;
  const r = tanima.recognizeForVideo(video, performance.now());
  tuval.width = video.videoWidth; tuval.height = video.videoHeight;
  c.clearRect(0, 0, tuval.width, tuval.height);
  for (const el of r.landmarks || []) {
    c.fillStyle = "#d8b98a";
    for (const n of el) { c.beginPath(); c.arc(n.x * tuval.width, n.y * tuval.height, 4, 0, 7); c.fill(); }
  }
  const g = r.gestures && r.gestures[0] && r.gestures[0][0];
  if (g && g.categoryName !== "None") yansit(g.categoryName, g.score, "kamera");
}
$("#ac").addEventListener("click", kameraAc);
document.body.dataset.hazir = "1";
window.ISARET_YANSIMA = { yansit, sozluk };
