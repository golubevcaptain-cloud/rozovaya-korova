const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const QRCode = require("qrcode");
const crypto = require("crypto");

const app = express();
const server = http.createServer(app);
const io = new Server(server);
app.use(express.static("public"));

const QUESTIONS = [
  "Что самое подозрительное можно найти под кроватью?",
  "Что категорически нельзя брать с собой на первое свидание?",
  "Что можно случайно уронить с балкона?",
  "Какую вещь люди чаще всего забывают в гостях?",
  "Какой продукт невозможно есть красиво?",
  "Что лучше всего подходит для еды в три часа ночи?",
  "Какую еду стыдно заказывать на первом свидании?",
  "Что можно добавить в любое блюдо, чтобы его испортить?",
  "Какой мультяшный персонаж был бы ужасным соседом?",
  "Какую самую нелепую причину можно придумать, чтобы не идти на работу?",
  "Что самое странное можно сказать при знакомстве с родителями?",
  "Какой подарок может испортить день рождения?",
  "Что человек первым делом купит, если внезапно станет миллионером?",
  "Что самое нелепое можно делать в общественном транспорте?",
  "Если бы у животных была своя мафия, кто был бы главарём?",
  "Какое животное лучше всего подошло бы на должность президента?",
  "Что нужно обязательно взять с собой на необитаемый остров, кроме еды и воды?",
  "Что самое нелепое можно написать на надгробии?",
  "Каким фруктом сложнее всего жонглировать?",
  "Какой твой любимый палец?",
  "Какой самый тяжёлый овощ или фрукт?",
  "Назови музыкальную группу или певца на букву С.",
  "Какое твоё нелюбимое животное Австралии?",
  "Какая самая лучшая сеть фастфуда?",
  "Какой фрукт можно целиком засунуть в рот, не разрезая?",
  "Назови еду, в которой есть дырка.",
  "Назови любую холодную страну.",
  "Какая лучшая начинка для пиццы?",
  "Какое молоко лучше: цельное, полужирное или обезжиренное?",
  "Где лучше всего провести первое свидание: в ресторане, пабе или на дискотеке?",
  "Без какой части тела человек может прожить?",
  "Что ты делаешь первым делом утром?",
  "Сколько Биг Маков обычный человек способен съесть за 20 минут?",
  "Какую еду люди чаще всего едят руками, хотя есть приборы?",
  "Какое животное выглядит так, будто постоянно чем-то недовольно?",
  "Какую суперспособность люди выбрали бы чаще всего?",
  "Какой предмет в доме чаще всего теряется?",
  "Какую еду невозможно есть тихо?",
  "Какое животное победило бы в конкурсе на самое наглое?",
  "Что люди делают, когда думают, что за ними никто не наблюдает?",
  "Какую вещь стыдно покупать в аптеке?",
  "Какой запах большинство людей считает приятным?"
];

const rooms = new Map();
const makeCode = () => Math.random().toString(36).slice(2, 6).toUpperCase();
const cleanName = s => String(s || "").trim().slice(0, 20);

function publicState(room) {
  return {
    code: room.code,
    duration: room.duration,
    phase: room.phase,
    questionIndex: room.questionIndex,
    question: QUESTIONS[room.questionIndex] || null,
    totalQuestions: QUESTIONS.length,
    startedAt: room.startedAt,
    players: [...room.players.values()].map(p => ({
      id: p.id, name: p.name, score: p.score, connected: p.connected,
      answered: room.answers.has(p.id), answer: room.phase === "reveal" ? (room.answers.get(p.id) ?? null) : null
    }))
  };
}
function emitState(room) { io.to(room.code).emit("state", publicState(room)); }
function endRound(room) {
  if (!room || room.phase !== "question") return;
  clearTimeout(room.timer);
  room.phase = "reveal";
  room.startedAt = null;
  emitState(room);
}
function getRoom(socket, code) {
  const room = rooms.get(code);
  if (!room || room.hostId !== socket.id) return null;
  return room;
}

io.on("connection", socket => {
  socket.on("createRoom", async (_, cb) => {
    let code;
    do { code = makeCode(); } while (rooms.has(code));
    const room = {
      code, hostId: socket.id, duration: 10, phase: "lobby", questionIndex: 0,
      startedAt: null, players: new Map(), answers: new Map(), timer: null
    };
    rooms.set(code, room);
    socket.join(code);
    const forwardedProto = socket.handshake.headers["x-forwarded-proto"];
    const protocol = (process.env.PUBLIC_URL ? "" : (forwardedProto || "http").split(",")[0] + "://");
    const host = socket.handshake.headers.host || "localhost:3000";
    const baseUrl = process.env.PUBLIC_URL || (protocol + host);
    const joinUrl = `${baseUrl}/?room=${code}`;
    let qr;
    try { qr = await QRCode.toDataURL(joinUrl, { width: 300, margin: 1 }); }
    catch { qr = ""; }
    cb && cb({ code, joinUrl, qr, state: publicState(room) });
  });

  socket.on("joinRoom", ({ code, name, resumeToken }, cb) => {
  code = String(code || "").trim().toUpperCase();
  const room = rooms.get(code);
  const playerName = cleanName(name);

  if (!room) return cb && cb({ error: "Комната не найдена. Проверьте код или QR-код." });
  if (!playerName) return cb && cb({ error: "Введите имя." });

  // Возвращение ранее подключённого игрока
  if (resumeToken) {
    const existing = [...room.players.values()].find(
      p => p.resumeToken === resumeToken
    );

    if (existing) {
      const oldId = existing.id;

      if (oldId !== socket.id) {
        room.players.delete(oldId);
        existing.id = socket.id;
        room.players.set(socket.id, existing);

        if (room.answers.has(oldId)) {
          const oldAnswer = room.answers.get(oldId);
          room.answers.delete(oldId);
          room.answers.set(socket.id, oldAnswer);
        }
      }

      existing.connected = true;
      socket.join(code);
      socket.data.roomCode = code;
      socket.data.playerId = socket.id;

      cb && cb({
        ok: true,
        playerId: socket.id,
        resumeToken: existing.resumeToken,
        resumed: true
      });

      emitState(room);
      return;
    }
  }

  // Новые игроки могут войти только до начала игры
  if (room.phase !== "lobby") {
    return cb && cb({
      error: "Игра уже началась. Попросите ведущего создать новую комнату."
    });
  }

  if (room.players.size >= 7) {
    return cb && cb({ error: "В комнате уже максимальное количество игроков (7)." });
  }

  const duplicate = [...room.players.values()].some(
    p => p.name.toLowerCase() === playerName.toLowerCase()
  );

  if (duplicate) {
    return cb && cb({ error: "Такое имя уже занято. Выберите другое." });
  }

  const token = crypto.randomBytes(24).toString("hex");

  const player = {
    id: socket.id,
    name: playerName,
    score: 0,
    connected: true,
    resumeToken: token
  };

  room.players.set(player.id, player);
  socket.join(code);
  socket.data.roomCode = code;
  socket.data.playerId = player.id;

  cb && cb({
    ok: true,
    playerId: player.id,
    resumeToken: token,
    resumed: false
  });

  emitState(room);
});

  socket.on("getPlayerState", (_, cb) => {
    const room = rooms.get(socket.data.roomCode);
    if (room) cb && cb(publicState(room));
  });

  socket.on("submitAnswer", ({ answer }, cb) => {
    const room = rooms.get(socket.data.roomCode);
    const player = room && room.players.get(socket.data.playerId);
    if (!room || !player || room.phase !== "question") return cb && cb({ error: "Сейчас ответы не принимаются." });
    if (room.answers.has(player.id)) return cb && cb({ error: "Вы уже отправили ответ." });
    const value = String(answer || "").trim().slice(0, 100);
    if (!value) return cb && cb({ error: "Напишите ответ." });
    room.answers.set(player.id, value);
    cb && cb({ ok: true });
    emitState(room);
  });

  socket.on("hostAction", ({ action, value, playerId }, cb) => {
    const room = getRoom(socket, value && value.code || socket.data.hostCode);
    if (!room) return cb && cb({ error: "Комната ведущего не найдена. Обновите страницу и создайте комнату заново." });

if (action === "setDuration" && room.phase === "lobby") {
  room.duration = Number(value) === 20 ? 20 : 15;
} else if (action === "startRound" && (room.phase === "lobby" || room.phase === "reveal")) {
      if (room.questionIndex >= QUESTIONS.length) return cb && cb({ error: "Вопросы закончились." });
      room.answers.clear();
      room.phase = "question";
      room.startedAt = Date.now();
      clearTimeout(room.timer);
      room.timer = setTimeout(() => endRound(room), room.duration * 1000);
    } else if (action === "endRound") {
      endRound(room);
    } else if (action === "nextQuestion" && room.phase === "reveal") {
      room.questionIndex++;
      if (room.questionIndex >= QUESTIONS.length) room.phase = "finished";
      else {
        room.answers.clear();
        room.phase = "question";
        room.startedAt = Date.now();
        clearTimeout(room.timer);
        room.timer = setTimeout(() => endRound(room), room.duration * 1000);
      }
    } else if (action === "score" || action === "unscore") {
      const p = room.players.get(playerId);
      if (p) p.score = Math.max(0, p.score + (action === "score" ? 1 : -1));
    } else if (action === "addManualPlayer" && room.phase === "lobby") {
      const name = cleanName(value);
      if (!name) return cb && cb({ error: "Введите имя игрока." });
      if (room.players.size >= 7) return cb && cb({ error: "Максимум 7 игроков." });
      if ([...room.players.values()].some(p => p.name.toLowerCase() === name.toLowerCase())) return cb && cb({ error: "Такое имя уже есть." });
      const id = "manual-" + crypto.randomBytes(5).toString("hex");
      room.players.set(id, { id, name, score: 0, connected: false });
    } else if (action === "renamePlayer" && room.phase === "lobby") {
      const p = room.players.get(playerId);
      const name = cleanName(value);
      if (p && name) p.name = name;
    } else if (action === "removePlayer" && room.phase === "lobby") {
      room.players.delete(playerId);
    } else if (action === "resetScores") {
      for (const p of room.players.values()) p.score = 0;
    } else {
      return cb && cb({ error: "Это действие сейчас недоступно." });
    }
    emitState(room);
    cb && cb({ ok: true });
  });

  socket.on("hostReconnect", ({ code }, cb) => {
    const room = rooms.get(String(code || "").toUpperCase());
    if (!room) return cb && cb({ error: "Комната не найдена." });
    room.hostId = socket.id;
    socket.join(room.code);
    socket.data.hostCode = room.code;
    cb && cb({ ok: true, state: publicState(room) });
  });

  socket.on("disconnect", () => {
    const code = socket.data.roomCode;
    const room = code && rooms.get(code);
    if (room && room.players.has(socket.data.playerId)) {
      const p = room.players.get(socket.data.playerId);
      p.connected = false;
      emitState(room);
    }
  });
});

app.get("/host", (_, res) => res.sendFile(__dirname + "/public/host.html"));
app.get("/", (_, res) => res.sendFile(__dirname + "/public/player.html"));
app.get("/health", (_, res) => res.json({ ok: true }));

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Pink Cow running on ${PORT}`));
