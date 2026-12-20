
const socket = io();
const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);

let code = params.get("room") || "";
let playerId = null;
let joined = false;
let ticker = null;

function storageKey(room) {
  return "pinkCowPlayer_" + room.toUpperCase();
}

function getSavedPlayer(room) {
  try {
    return JSON.parse(localStorage.getItem(storageKey(room))) || {};
  } catch {
    return {};
  }
}

if (code) {
  code = code.toUpperCase();
  $("code").value = code;
  $("roomLabel").textContent =
    "Комната " + code + " — придумай имя и присоединяйся.";

  const saved = getSavedPlayer(code);
  if (saved.name) $("name").value = saved.name;
}

$("joinBtn").onclick = join;
$("name").addEventListener("keydown", e => {
  if (e.key === "Enter") join();
});

function join() {
  const room = $("code").value.trim().toUpperCase();
  const name = $("name").value.trim();

  $("joinError").textContent = "";

  if (!room || !name) {
    $("joinError").textContent = "Введите код комнаты и имя.";
    return;
  }

  const saved = getSavedPlayer(room);

  socket.emit("joinRoom", {
    code: room,
    name,
    resumeToken: saved.resumeToken || null
  }, r => {
    if (r.error) {
      $("joinError").textContent = r.error;
      return;
    }

    code = room;
    playerId = r.playerId;
    joined = true;

    localStorage.setItem(storageKey(room), JSON.stringify({
      name: r.resumed ? (saved.name || name) : name,
      resumeToken: r.resumeToken
    }));

    $("join").classList.add("hidden");
    $("play").classList.remove("hidden");
    $("playerStatus").textContent =
      "ТЫ В ИГРЕ, " + (r.resumed ? (saved.name || name) : name).toUpperCase() + "!";

    socket.emit("getPlayerState", {}, render);
  });
}

$("answerForm").onsubmit = e => {
  e.preventDefault();

  const answer = $("answer").value.trim();

  socket.emit("submitAnswer", { answer }, r => {
    if (r.error) {
      $("answerStatus").textContent = r.error;
      return;
    }

    $("answer").disabled = true;
    $("answerForm").querySelector("button").disabled = true;
    $("answerStatus").textContent =
      "Ответ принят! Ждём остальных 🐮";
  });
};

function render(s) {
  if (!joined) return;

  const me = s.players.find(p => p.id === playerId);
  if (!me) return;

  $("playerQuestion").textContent =
    s.question || "Игра завершена!";

  if (ticker) clearInterval(ticker);

  if (s.phase === "question") {
    const tick = () => {
      const left = Math.max(
        0,
        Math.ceil((s.startedAt + s.duration * 1000 - Date.now()) / 1000)
      );

      $("playerTimer").textContent = left;
      $("playerTimer").classList.toggle("urgent", left <= 5);
    };

    tick();
    ticker = setInterval(tick, 100);

    $("answer").disabled = me.answered;
    $("answerForm").querySelector("button").disabled = me.answered;

    $("answerStatus").textContent = me.answered
      ? "Ответ принят! Ждём остальных 🐮"
      : "Напиши ответ до окончания времени.";

  } else if (s.phase === "reveal") {
    $("playerTimer").textContent = "✓";
    $("answer").disabled = true;
    $("answerForm").querySelector("button").disabled = true;
    $("answerStatus").textContent =
      "Ответы раскрыты на большом экране!";

  } else if (s.phase === "finished") {
    $("playerTimer").textContent = "🎉";
    $("answerStatus").textContent =
      "Игра завершена. Спасибо за игру!";

  } else {
    $("playerTimer").textContent = s.duration;
    $("answer").disabled = true;
    $("answerForm").querySelector("button").disabled = true;
    $("answerStatus").textContent = "Ждём начала игры…";
  }
}

socket.on("state", render);
