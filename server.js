const http = require("http");
const https = require("https");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;

// Danh sách kết nối SSE và dữ liệu chat
let adminClients = [];
let userClients = {}; // { clientId: [response1, response2, ...] }
let messages = {};    // { clientId: [ {sender, ts, message}, ... ] }

/**
 * Nếu không có admin online, gửi tin nhắn qua Telegram bot
 */
function sendToTelegramIfNoAdmin(msg) {
  if (adminClients.length > 0) return;

  const payload = JSON.stringify({ chat_id: "8202619534", text: msg });
  const opts = {
    hostname: "api.telegram.org",
    path: `/bot8373261372:AAFqkJGHkynpySa3kKa4Uews3WXrCjtRnaY/sendMessage`,
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Content-Length": Buffer.byteLength(payload)
    }
  };

  const req = https.request(opts, res => res.on("data", () => {}));
  req.on("error", e => console.error("Telegram error:", e));
  req.write(payload);
  req.end();
}

/**
 * Trả file tĩnh (HTML, CSS, JS)
 */
function serve(res, file, type = "text/html") {
  fs.readFile(path.join(__dirname, file), (err, data) => {
    if (err) return res.writeHead(404).end("Not found");
    res.writeHead(200, { "Content-Type": type }).end(data);
  });
}

/**
 * Gửi dữ liệu qua tất cả kết nối SSE trong mảng
 */
function send(clients, event, data) {
  const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  clients.forEach(c => c.write(msg));
}

/**
 * Tạo server HTTP
 */
http.createServer((req, res) => {

  /* ---------- SERVE STATIC FILES ---------- */
  if (req.url === "/" || req.url.startsWith("/index.html"))
    return serve(res, "index.html");
  if (req.url.startsWith("/style.css"))
    return serve(res, "style.css", "text/css");
  if (req.url.startsWith("/client.js"))
    return serve(res, "client.js", "application/javascript");

  /* ---------- EVENT STREAM (SSE) ---------- */
  if (req.url.startsWith("/events")) {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const role = url.searchParams.get("role");

    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      "Connection": "keep-alive"
    });

    if (role === "user") {
      const id = url.searchParams.get("client_id");
      (userClients[id] ||= []).push(res);
      req.on("close", () => {
        userClients[id] = userClients[id].filter(c => c !== res);
      });
    } else if (role === "admin") {
      const token = url.searchParams.get("token");
      if (token) {
        adminClients.push(res);
        req.on("close", () => {
          adminClients = adminClients.filter(c => c !== res);
        });
      }
    }
    return;
  }

  /* ---------- API: GỬI TIN NHẮN ---------- */
  if (req.url.startsWith("/message") && req.method === "POST") {
    let body = "";
    req.on("data", c => body += c);
    req.on("end", () => {
      const { role, client_id, user_id, message } = JSON.parse(body || "{}");
      const ts = new Date().toLocaleTimeString();

      if (role === "user") {
        (messages[client_id] ||= []).push({ sender: "user", ts, message });
        send(userClients[client_id] || [], "message", { sender: "user", ts, message });
        send(adminClients, "message", { sender: "user", ts, message, user_id: client_id });
        sendToTelegramIfNoAdmin(`User ${client_id} (${ts}): ${message}`);
      }

      if (role === "admin") {
        (messages[user_id] ||= []).push({ sender: "admin", ts, message });
        send(adminClients, "message", { sender: "admin", ts, message, user_id });
        send(userClients[user_id] || [], "message", { sender: "admin", ts, message });
      }

      res.writeHead(200, { "Content-Type": "application/json" })
         .end(JSON.stringify({ ok: true }));
    });
    return;
  }

  /* ---------- API: USER HISTORY ---------- */
  if (req.url.startsWith("/user/history")) {
    const id = new URL(req.url, `http://${req.headers.host}`).searchParams.get("client_id");
    res.writeHead(200, { "Content-Type": "application/json" })
       .end(JSON.stringify({ ok: true, history: messages[id] || [] }));
    return;
  }

  /* ---------- API: ADMIN LOGIN ---------- */
  if (req.url.startsWith("/admin-login") && req.method === "POST") {
    let body = "";
    req.on("data", c => body += c);
    req.on("end", () => {
      const { password } = JSON.parse(body || "{}");
      if (password === ADMIN_PASSWORD) {
        res.writeHead(200, { "Content-Type": "application/json" })
           .end(JSON.stringify({ ok: true, token: crypto.randomUUID() }));
      } else {
        res.writeHead(200, { "Content-Type": "application/json" })
           .end(JSON.stringify({ ok: false }));
      }
    });
    return;
  }

  /* ---------- API: ADMIN USERS LIST ---------- */
  if (req.url.startsWith("/admin/users")) {
    res.writeHead(200, { "Content-Type": "application/json" })
       .end(JSON.stringify({ ok: true, users: Object.keys(messages) }));
    return;
  }

  /* ---------- API: ADMIN HISTORY ---------- */
  if (req.url.startsWith("/admin/history")) {
    const id = new URL(req.url, `http://${req.headers.host}`).searchParams.get("user_id");
    res.writeHead(200, { "Content-Type": "application/json" })
       .end(JSON.stringify({ ok: true, history: messages[id] || [] }));
    return;
  }

  /* ---------- NOT FOUND ---------- */
  res.writeHead(404).end("Not found");

}).listen(PORT, () => console.log(`🚀 Server running at http://localhost:${PORT}`));
