/**
 * Online play: the "Play with friends" card, the room chip in the header, and the connection to
 * the server. Creating or joining a room keeps your local game going until the host starts; then
 * the app switches to the online table. Leaving switches back to a fresh local game.
 */
import { $, esc } from "./dom.js";
import { storage, tabStorage } from "./storage.js";
import { openOverlay, closeOverlay } from "./overlays.js";
import { Connection } from "../net/connection.js";
import { createOnlineTable } from "../client/tables.js";
import { SEATS } from "../game/config.js";
import { avatarHTML } from "./render.js";
import { showToast } from "./overlays.js";

const NAME_KEY = "mahjong-name";
/** The room this tab is in, so a reload takes you back to your seat. */
const SESSION_KEY = "mahjong-room";
const MAX_RETRY_DELAY = 8000;

const readSession = () => {
  try {
    return JSON.parse(tabStorage.get(SESSION_KEY)) ?? null;
  } catch {
    return null;
  }
};

/** Put the room code in the address bar, so the page link is also the invite link. */
function setRoomInUrl(code) {
  const url = new URL(location.href);
  if (code) url.searchParams.set("room", code);
  else url.searchParams.delete("room");
  history.replaceState(null, "", url);
}
const inviteLink = (code) => {
  const url = new URL(location.href);
  url.search = "";
  url.hash = "";
  url.searchParams.set("room", code);
  return url.href;
};

/**
 * @param {ReturnType<typeof import("../client/app.js").createApp>} app
 * @param {{ playLocal(): void }} options start a fresh local game
 */
export function initLobby(app, { playLocal }) {
  /** @type {Connection | null} */ let conn = null;
  /** @type {{ code: string, token: string } | null} */ let session = readSession();
  /** The latest lobby message: who's in the room, who hosts, whether it started. */
  let lobby = null;
  let mySeat = -1;
  /** @type {ReturnType<typeof createOnlineTable> | null} */ let table = null;
  let status = "idle"; // idle | connecting | connected | reconnecting
  let rejoining = false;
  /** Before you're in a room: picking create or join, then the form for it. */
  let step = "choose"; // choose | create | join
  let retries = 0;
  let retryTimer = 0;

  const nameInput = $("nameInput");
  nameInput.value = storage.get(NAME_KEY) ?? "";

  /* ---------- drawing ---------- */

  function draw() {
    const inRoom = Boolean(lobby);
    $("lobbyChoose").hidden = inRoom || step !== "choose";
    $("lobbyForm").hidden = inRoom || step === "choose";
    $("codeField").hidden = step !== "join";
    $("goBtn").textContent = step === "join" ? "Join room" : "Create room";
    $("goBtn").disabled = status === "connecting";
    $("onlineTitle").textContent = inRoom
      ? "Play with friends"
      : { choose: "Play with friends", create: "Create a room", join: "Join a room" }[step];
    $("lobbyRoom").hidden = !inRoom;
    $("newGameBtn").hidden = inRoom;

    const chip = $("roomChip");
    chip.hidden = !inRoom && status !== "reconnecting";
    chip.textContent = status === "reconnecting" ? "Reconnecting…" : inRoom ? `Room ${lobby.code}` : "";
    chip.classList.toggle("warn", status === "reconnecting");
    if (!inRoom) return;

    $("roomCode").textContent = lobby.code;
    const host = lobby.host === mySeat;
    $("seatList").innerHTML = Array.from({ length: SEATS }, (_, s) => {
      const p = lobby.players.find((q) => q.seat === s);
      if (!p) return `<li class="cat">${avatarHTML(s)}A cat will play here</li>`;
      const tags = [s === mySeat ? "you" : "", s === lobby.host ? "host" : "", p.connected ? "" : "away"].filter(
        Boolean,
      );
      return `<li>${avatarHTML(s)}<b>${esc(p.name)}</b>${tags.map((t) => `<span class="tag">${t}</span>`).join("")}</li>`;
    }).join("");

    const startBtn = $("startBtn");
    startBtn.hidden = lobby.started || !host;
    $("lobbyHint").textContent = lobby.started
      ? "The game is on. If you leave, a cat takes your seat."
      : host
        ? "Share the code or the link. Start whenever you're ready; cats fill the empty seats."
        : "Waiting for the host to start the game…";
    $("onlineClose").textContent = lobby.started ? "Back to the game" : "Close";
    // The host leaving ends the room for everyone, so say so on the button.
    $("leaveBtn").textContent = host ? (lobby.started ? "End game for everyone" : "Close room") : "Leave room";
  }

  const setError = (msg = "") => ($("lobbyError").textContent = msg);

  /* ---------- connection ---------- */

  async function connect() {
    if (conn?.isOpen) return conn;
    conn = new Connection({ onMessage, onClose: dropped });
    await conn.open();
    return conn;
  }

  function onMessage(msg) {
    switch (msg.type) {
      case "joined":
        session = { code: msg.code, token: msg.token };
        tabStorage.set(SESSION_KEY, JSON.stringify(session));
        setRoomInUrl(msg.code);
        mySeat = msg.seat;
        status = "connected";
        rejoining = false;
        retries = 0;
        setError();
        break;
      case "lobby":
        lobby = msg;
        if (msg.started && !table) {
          table = createOnlineTable((m) => conn?.send(m), app.emit);
          app.use(table);
          closeOverlay("online");
          closeOverlay("help");
        }
        break;
      case "state":
        table?.receive(msg.state);
        break;
      case "event":
        table?.event(msg.name);
        break;
      case "closed":
        // The host left: back to the normal page, playing the cats on this device.
        backToLocal();
        step = "choose";
        closeOverlay("online");
        closeOverlay("result");
        showToast(msg.message);
        break;
      case "error":
        setError(msg.message);
        // Our room is gone (the server restarted, or it closed while we were away).
        if (rejoining) {
          rejoining = false;
          backToLocal();
          step = "choose";
          openOverlay("online");
          setError("That room has closed.");
        }
        break;
    }
    draw();
  }

  /** The connection dropped: keep trying to get back to our seat. */
  function dropped() {
    if (!session) return;
    status = "reconnecting";
    draw();
    clearTimeout(retryTimer);
    retryTimer = setTimeout(rejoin, Math.min(1000 * 2 ** retries++, MAX_RETRY_DELAY));
  }

  async function rejoin() {
    if (!session) return;
    try {
      await connect();
      rejoining = true;
      conn.send({ type: "join", code: session.code, token: session.token, name: myName() });
    } catch {
      dropped();
    }
  }

  /** Forget the room and go back to playing the cats on this device. */
  function backToLocal() {
    clearTimeout(retryTimer);
    session = null;
    tabStorage.remove(SESSION_KEY);
    setRoomInUrl(null);
    lobby = null;
    mySeat = -1;
    status = "idle";
    conn?.close();
    conn = null;
    if (table) {
      table = null;
      playLocal();
    }
    draw();
  }

  /* ---------- buttons ---------- */

  const myName = () => nameInput.value.trim();

  async function send(msg) {
    const name = myName();
    if (!name) {
      setError("Type your name first.");
      nameInput.focus();
      return;
    }
    storage.set(NAME_KEY, name);
    setError();
    status = "connecting";
    draw();
    try {
      await connect();
      conn.send({ ...msg, name });
    } catch (err) {
      status = "idle";
      setError(`${err.message} Online play needs the game's server running (see the README).`);
    }
    draw();
  }

  /** Show the name (and, to join, code) form. */
  function goTo(next) {
    step = next;
    setError();
    draw();
    const focus =
      next === "choose" ? "chooseCreate" : !myName() ? "nameInput" : next === "join" ? "codeInput" : "goBtn";
    $(focus).focus();
  }

  $("onlineBtn").addEventListener("click", () => {
    if (!lobby) step = "choose";
    setError();
    draw();
    openOverlay("online", lobby ? "onlineClose" : "chooseCreate");
  });
  nameInput.addEventListener("input", () => setError());
  $("roomChip").addEventListener("click", () => openOverlay("online", "onlineClose"));
  $("onlineClose").addEventListener("click", () => closeOverlay("online"));
  $("chooseCreate").addEventListener("click", () => goTo("create"));
  $("chooseJoin").addEventListener("click", () => goTo("join"));
  $("backBtn").addEventListener("click", () => goTo("choose"));
  $("lobbyForm").addEventListener("submit", (e) => {
    e.preventDefault();
    if (step === "create") return send({ type: "create" });
    const code = $("codeInput").value.trim().toUpperCase();
    if (!myName()) return send({ type: "join", code }); // asks for the name
    if (code.length !== 4) {
      setError("Type the 4-letter room code your friend gave you.");
      return $("codeInput").focus();
    }
    send({ type: "join", code });
  });
  $("codeInput").addEventListener("input", (e) => {
    e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "");
    setError();
  });
  $("startBtn").addEventListener("click", () => conn?.send({ type: "start" }));
  $("leaveBtn").addEventListener("click", () => {
    conn?.send({ type: "leave" });
    backToLocal();
    step = "choose";
    draw();
    closeOverlay("online");
  });
  $("copyLinkBtn").addEventListener("click", async () => {
    const btn = $("copyLinkBtn");
    const link = inviteLink(lobby.code);
    try {
      await navigator.clipboard.writeText(link);
      btn.textContent = "Link copied!";
    } catch {
      btn.textContent = link; // no clipboard access: show it to copy by hand
    }
    setTimeout(() => (btn.textContent = "Copy invite link"), 2500);
  });

  /* ---------- on load ---------- */

  const linked = new URL(location.href).searchParams.get("room")?.toUpperCase();
  if (session && (!linked || linked === session.code)) {
    // A reload: go straight back to our seat.
    status = "reconnecting";
    rejoin();
  } else if (linked) {
    // Opened an invite link.
    session = null;
    $("codeInput").value = linked;
    step = "join";
    openOverlay("online", myName() ? "goBtn" : "nameInput");
  }
  draw();
}
