const socket = io();
const $ = id => document.getElementById(id);
let code = null, state = null, ticker = null;
function toast(msg){$("toast").textContent=msg;$("toast").classList.add("show");setTimeout(()=>$("toast").classList.remove("show"),2400)}
function action(action,value=null,playerId=null){socket.emit("hostAction",{action,value,playerId,code},r=>{if(r&&r.error)toast(r.error)})}
$("createBtn").onclick=()=>socket.emit("createRoom",{},data=>{code=data.code;socket.emit("hostReconnect",{code},()=>{});$("setup").classList.add("hidden");$("game").classList.remove("hidden");$("roomCode").textContent=code;$("qr").src=data.qr;render(data.state)});
document.querySelectorAll("[data-time]").forEach(b=>b.onclick=()=>{document.querySelectorAll("[data-time]").forEach(x=>x.classList.remove("selected"));b.classList.add("selected");action("setDuration",Number(b.dataset.time))});
$("startBtn").onclick=()=>action("startRound");
$("endBtn").onclick=()=>action("endRound");
$("nextBtn").onclick=()=>action("nextQuestion");
$("addPlayerBtn").onclick=()=>{const n=$("manualName").value.trim();if(n){action("addManualPlayer",n);$("manualName").value=""}};
$("manualName").addEventListener("keydown",e=>{if(e.key==="Enter")$("addPlayerBtn").click()});
function render(s){state=s;$("playerCount").textContent=`${s.players.length} / 7`;$("round").textContent=`ВОПРОС ${Math.min(s.questionIndex+1,s.totalQuestions)} / ${s.totalQuestions}`;$("question").textContent=s.question||"Все вопросы сыграны!";$("phase").textContent=({lobby:"ОЖИДАНИЕ ИГРОКОВ",question:"ИДЁТ РАУНД",reveal:"ОТВЕТЫ ОТКРЫТЫ",finished:"ИГРА ЗАВЕРШЕНА"})[s.phase]||"";$("startBtn").classList.toggle("hidden",s.phase!=="lobby");$("endBtn").classList.toggle("hidden",s.phase!=="question");$("nextBtn").classList.toggle("hidden",s.phase!=="reveal");$("nextBtn").textContent=s.questionIndex===s.totalQuestions-1?"Завершить игру":"Следующий вопрос →";$("addPlayerBox").classList.toggle("hidden",s.phase!=="lobby");$("hint").textContent=s.phase==="question"?`Ответили: ${s.players.filter(p=>p.answered).length} из ${s.players.length}`:s.phase==="reveal"?"Проверь совпадения и начисли очки вручную.":"Ответы игроков появятся здесь после окончания времени.";renderPlayers(s);renderAnswers(s);if(ticker)clearInterval(ticker);if(s.phase==="question"){ticker=setInterval(()=>{const left=Math.max(0,Math.ceil((s.startedAt+s.duration*1000-Date.now())/1000));$("countdown").textContent=left;$("countdown").classList.toggle("urgent",left<=5)},100);}}
function renderPlayers(s){$("players").innerHTML=s.players.map(p=>`<div class="player-row"><div><div class="player-name">${esc(p.name)} ${p.connected?"":"<span class='player-meta'>(вручную)</span>"}</div><div class="player-meta">${p.answered?"Ответ отправлен":"Ожидает ответа"}</div></div><div class="score-actions"><button onclick="score('${p.id}',-1)">−</button><span class="score">${p.score}</span><button onclick="score('${p.id}',1)">+1</button>${s.phase==="lobby"?`<button class="remove" onclick="removeP('${p.id}')">×</button>`:""}</div></div>`).join("")||"<p class='hint'>Пока никто не подключился.</p>";}
function renderAnswers(s){if(s.phase!=="reveal"&&s.phase!=="finished"){$("answers").innerHTML="";return}$("answers").innerHTML=s.players.map(p=>`<div class="answer-card"><strong>${esc(p.name)}</strong><span>${p.answer?esc(p.answer):"<i>Не ответил</i>"}</span></div>`).join("")}
function esc(x){return String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
window.score=(id,delta)=>action(delta>0?"score":"unscore",null,id);
window.removeP=id=>action("removePlayer",null,id);
socket.on("state",render);
