// Lưu clientId vào localStorage để định danh người dùng
let clientId = localStorage.getItem("clientId") || crypto.randomUUID();
localStorage.setItem("clientId", clientId);

// Biến toàn cục
let role = null;           // Vai trò: "user" hoặc "admin"
let adminToken = null;     // Token admin sau khi login
let targetUserId = null;   // ID user mà admin đang chat

// Trỏ nhanh đến các phần tử chính
const chatEl = document.getElementById('chat');
const chatAdminEl = document.getElementById('chatAdmin');

/**
 * Thêm tin nhắn hoặc thông báo vào khung chat
 * @param {HTMLElement} el - phần tử chứa tin nhắn
 * @param {string} text - nội dung hiển thị
 * @param {string} cls - class: "me", "other", "sys"
 */
function append(el, text, cls) {
  el.insertAdjacentHTML(
    "beforeend",
    cls === "sys"
      ? `<div class="sys">${text}</div>`
      : `<div style="display:flex"><div class="msg ${cls || ""}">${text}</div></div>`
  );
  el.scrollTop = el.scrollHeight; // luôn cuộn xuống cuối
}

/**
 * Tải lại lịch sử chat của User
 */
async function loadUserHistory() {
  const res = await fetch(`/user/history?client_id=${clientId}`);
  const data = await res.json();

  if (data.ok) {
    (data.history || []).forEach(m => {
      append(chatEl, `${m.sender} [${m.ts}]: ${m.message}`, m.sender === 'user' ? 'me' : 'other');
    });
  }
}

/* ================= USER ================= */

// Khi chọn "User"
document.getElementById('btnUser').onclick = async () => {
  role = 'user';
  document.getElementById('choice').style.display = 'none';
  document.getElementById('userPanel').classList.add('show');

  append(chatEl, 'Chỉ Anhtt mới nhìn thấy đoạn chat này!', 'sys');
  await loadUserHistory();

  // Nhận tin nhắn realtime bằng SSE
  const es = new EventSource(`/events?role=user&client_id=${clientId}`);
  es.addEventListener('message', e => {
    const d = JSON.parse(e.data);
    append(chatEl, `${d.sender} [${d.ts}]: ${d.message}`, d.sender === 'user' ? 'me' : 'other');
  });
};

/**
 * Gắn sự kiện nhấn Enter để gửi nhanh
 */
function bindEnter(inputId, buttonId) {
  document.getElementById(inputId).addEventListener("keydown", e => {
    if (e.key === "Enter") {
      e.preventDefault();
      document.getElementById(buttonId).click();
    }
  });
}

// Gửi tin nhắn của User
document.getElementById('sendUser').onclick = async () => {
  const msg = document.getElementById('msg').value.trim();
  if (!msg) return;

  await fetch('/message', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role: 'user', client_id: clientId, message: msg })
  });

  document.getElementById('msg').value = '';
};
bindEnter("msg", "sendUser");

/* ================= ADMIN ================= */

// Khi chọn "Admin"
document.getElementById('btnAdmin').onclick = () => {
  role = 'admin';
  document.getElementById('choice').style.display = 'none';
  document.getElementById('adminLogin').classList.add('show');
};

// Khi bấm "Login"
document.getElementById('loginBtn').onclick = async () => {
  const pw = document.getElementById('adminPw').value.trim();
  const res = await fetch('/admin-login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: pw })
  });

  const data = await res.json();
  if (!data.ok) {
    document.getElementById('loginMsg').innerText = 'Login failed';
    return;
  }

  adminToken = data.token;

  // Ẩn login panel, hiện panel admin
  document.getElementById('adminLogin').classList.remove('show');
  document.getElementById('adminPanel').classList.add('show');

  // Nhận tin realtime
  const es = new EventSource(`/events?role=admin&token=${adminToken}`);
  es.addEventListener('message', e => {
    const d = JSON.parse(e.data);
    if (d.user_id === targetUserId) {
      append(chatAdminEl, `${d.sender} [${d.ts}]: ${d.message}`, d.sender === 'admin' ? 'me' : 'other');
    }
    loadUsers(); // cập nhật danh sách user
  });

  loadUsers();
};

/**
 * Tải danh sách user (Admin)
 */
async function loadUsers() {
  if (!adminToken) return;
  const res = await fetch(`/admin/users?token=${adminToken}`);
  const data = await res.json();
  if (data.ok) populateUserList(data.users || []);
}

/**
 * Hiển thị danh sách user cho admin chọn
 */
function populateUserList(users) {
  const list = document.getElementById('userList');
  list.innerHTML = '';

  users.forEach(uid => {
    const btn = document.createElement('button');
    btn.innerText = uid;
    btn.onclick = () => openAdminChat(uid);
    list.appendChild(btn);
  });
}

/**
 * Mở khung chat với 1 user cụ thể
 */
async function openAdminChat(uid) {
  targetUserId = uid;
  document.getElementById('adminChat').style.display = 'block';
  document.getElementById('chatWith').innerText = uid;
  chatAdminEl.innerHTML = '';

  const res = await fetch(`/admin/history?token=${adminToken}&user_id=${encodeURIComponent(uid)}`);
  const data = await res.json();

  if (data.ok) {
    (data.history || []).forEach(m => {
      append(chatAdminEl, `${m.sender} [${m.ts}]: ${m.message}`, m.sender === 'admin' ? 'me' : 'other');
    });
  }
}

// Gửi tin nhắn của Admin
document.getElementById('sendAdmin').onclick = async () => {
  const msg = document.getElementById('adminMsg').value.trim();
  if (!msg || !targetUserId) return;

  await fetch('/message', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      role: 'admin',
      token: adminToken,
      user_id: targetUserId,
      message: msg
    })
  });

  document.getElementById('adminMsg').value = '';
};
bindEnter("adminMsg", "sendAdmin");
