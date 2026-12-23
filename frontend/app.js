const API = "/api/v1";
let token = localStorage.getItem("aegischat_token") || null;
let currentConvId = null;
let mode = "login";
let isSending = false;
let allConversations = [];
let pendingFiles = [];

const $ = (id) => document.getElementById(id);
const authScreen = $("auth-screen");
const chatScreen = $("chat-screen");
const authForm = $("auth-form");
const authError = $("auth-error");
const tabLogin = $("tab-login");
const tabRegister = $("tab-register");
const authSubmit = $("auth-submit");
const messageForm = $("message-form");
const messageInput = $("message-input");
const messagesBox = $("messages");
const emptyState = $("empty-state");
const conversationList = $("conversation-list");
const newChatBtn = $("new-chat-btn");
const logoutBtn = $("logout-btn");
const chatTitle = $("chat-title");
const userEmail = $("user-email");
const sidebar = $("sidebar");
const sidebarBackdrop = $("sidebar-backdrop");
const menuBtn = $("menu-btn");
const sendBtn = $("send-btn");
const conversationSearch = $("conversation-search");
const messageCount = $("message-count");
const fileInput = $("file-input");
const attachBtn = $("attach-btn");
const attachmentPreview = $("attachment-preview");
const micBtn = $("mic-btn");
const speakBtn = $("speak-btn");

// ---------- AUTH UI ----------
function setMode(m) {
  mode = m;
  tabLogin.classList.toggle("active", m === "login");
  tabRegister.classList.toggle("active", m === "register");
  authSubmit.textContent = m === "login" ? "Login" : "Create Account";
  authError.classList.add("hidden");
}
tabLogin.onclick = () => setMode("login");
tabRegister.onclick = () => setMode("register");

authForm.onsubmit = async (e) => {
  e.preventDefault();
  authError.classList.add("hidden");
  const email = $("email").value.trim();
  const password = $("password").value;

  try {
    if (mode === "register") {
      const r = await fetch(`${API}/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        throw new Error(d.detail || "Registration failed");
      }
    }
    const r = await fetch(`${API}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const data = await r.json();
    if (!r.ok) throw new Error(data.detail || "Login failed");
    token = data.access_token;
    localStorage.setItem("aegischat_token", token);
    await enterChat();
  } catch (err) {
    authError.textContent = err.message;
    authError.classList.remove("hidden");
  }
};

// ---------- API ----------
async function api(path, opts = {}) {
  const isFormData = opts.body instanceof FormData;
  const res = await fetch(`${API}${path}`, {
    ...opts,
    headers: {
      ...(!isFormData ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(opts.headers || {}),
    },
  });
  if (res.status === 401) {
    logout();
    throw new Error("Session expired. Please login again.");
  }
  return res;
}

// ---------- CHAT ENTRY ----------
async function enterChat() {
  const me = await (await api("/auth/me")).json();
  userEmail.textContent = me.email;
  authScreen.classList.add("hidden");
  chatScreen.classList.remove("hidden");
  currentConvId = null;
  chatTitle.textContent = "New Chat";
  messagesBox.innerHTML = "";
  showEmptyState();
  await loadConversations();
}

function logout() {
  token = null;
  currentConvId = null;
  localStorage.removeItem("aegischat_token");
  chatScreen.classList.add("hidden");
  authScreen.classList.remove("hidden");
  messagesBox.innerHTML = "";
}
logoutBtn.onclick = logout;

// ---------- CONVERSATIONS ----------
async function loadConversations() {
  const res = await api("/chat/conversations");
  allConversations = (await res.json()).sort(
    (a, b) => new Date(b.created_at) - new Date(a.created_at)
  );
  renderConversations();
}

function renderConversations() {
  const query = (conversationSearch?.value || "").trim().toLowerCase();
  const convs = allConversations.filter((c) => (c.title || "Untitled").toLowerCase().includes(query));
  conversationList.innerHTML = "";

  if (!convs.length) {
    conversationList.innerHTML =
      `<p class="text-xs text-slate-600 text-center px-3 py-6">${query ? "No matching conversations" : "Your conversations will appear here"}</p>`;
    return;
  }

  convs.forEach((c) => {
    const item = document.createElement("div");
    item.className = `conversation-item${c.id === currentConvId ? " conv-active" : ""}`;

    const openBtn = document.createElement("button");
    openBtn.type = "button";
    openBtn.className = "conversation-open";
    openBtn.innerHTML =
      `<svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4 text-slate-500 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>` +
      `<span class="truncate">${escapeHtml(c.title || "Untitled")}</span>`;
    openBtn.onclick = () => {
      openConversation(c.id, c.title);
      closeSidebarMobile();
    };

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "conversation-delete";
    deleteBtn.title = "Delete conversation";
    deleteBtn.setAttribute("aria-label", `Delete conversation: ${c.title || "Untitled"}`);
    deleteBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v6m6-6v6"/></svg>`;
    deleteBtn.onclick = (event) => {
      event.stopPropagation();
      deleteConversation(c.id, c.title || "Untitled");
    };

    item.append(openBtn, deleteBtn);
    conversationList.appendChild(item);
  });
}

async function deleteConversation(id, title) {
  if (!window.confirm(`Delete "${title}" and its messages? This cannot be undone.`)) return;

  try {
    const res = await api(`/chat/conversations/${id}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.detail || "Could not delete conversation.");
    }
    allConversations = allConversations.filter((conversation) => conversation.id !== id);
    if (currentConvId === id) {
      currentConvId = null;
      chatTitle.textContent = "New Chat";
      messagesBox.innerHTML = "";
      showEmptyState();
    }
    renderConversations();
  } catch (err) {
    window.alert(err.message);
  }
}

conversationSearch?.addEventListener("input", renderConversations);
document.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    conversationSearch?.focus();
  }
  if (event.key === "Escape" && document.activeElement === conversationSearch) {
    conversationSearch.value = "";
    renderConversations();
    conversationSearch.blur();
  }
});

newChatBtn.onclick = async () => {
  const res = await api("/chat/conversations", {
    method: "POST",
    body: JSON.stringify({ title: "New Chat" }),
  });
  const conv = await res.json();
  await loadConversations();
  await openConversation(conv.id, conv.title);
  messageInput.focus();
  closeSidebarMobile();
};

async function openConversation(id, title) {
  currentConvId = id;
  chatTitle.textContent = title || "Chat";
  messagesBox.innerHTML = "";
  const res = await api(`/chat/conversations/${id}/messages`);
  const msgs = await res.json();
  if (!msgs.length) {
    showEmptyState();
  } else {
    hideEmptyState();
    msgs.forEach((m) => addMessage(m.role, m.content, m.created_at, m.attachments || []));
  }
  await loadConversations();
}

// ---------- HELPERS ----------
function showEmptyState() {
  messagesBox.classList.add("hidden");
  emptyState.classList.remove("hidden");
  emptyState.classList.add("flex");
}
function hideEmptyState() {
  emptyState.classList.add("hidden");
  emptyState.classList.remove("flex");
  messagesBox.classList.remove("hidden");
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (m) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[m]));
}

function formatTime(iso) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

// ---------- MESSAGE RENDERING ----------
function addMessage(role, content, createdAt, attachments = []) {
  hideEmptyState();
  const isUser = role === "user";
  const wrap = document.createElement("div");
  wrap.className = `msg-anim flex gap-3 ${isUser ? "justify-end" : "justify-start"}`;

  if (!isUser) {
    const avatar = document.createElement("div");
    avatar.className = "msg-avatar";
    avatar.innerHTML =
      `<svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">` +
      `<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`;
    wrap.appendChild(avatar);
  }

  const col = document.createElement("div");
  col.className = `flex flex-col ${isUser ? "items-end" : "items-start"} max-w-[80%]`;

  const bubble = document.createElement("div");
  bubble.className = isUser
    ? "msg-user px-4 py-2.5 rounded-2xl rounded-br-md text-sm whitespace-pre-wrap break-words"
    : "msg-ai px-4 py-2.5 rounded-2xl rounded-bl-md text-sm whitespace-pre-wrap break-words";
  bubble.textContent = content;
  col.appendChild(bubble);

  if (attachments.length) {
    const attachmentRow = document.createElement("div");
    attachmentRow.className = "message-attachments";
    attachments.forEach((file) => {
      if (file.content_type?.startsWith("image/")) {
        const image = document.createElement("img");
        image.className = "message-attachment-image";
        image.alt = file.filename || "Attached image";
        image.src = file.preview_url || (file.image_base64
          ? `data:${file.content_type};base64,${file.image_base64}`
          : "");
        attachmentRow.appendChild(image);
      } else {
        const chip = document.createElement("span");
        chip.className = "message-file-chip";
        chip.textContent = `▤ ${file.filename || "Attached document"}`;
        attachmentRow.appendChild(chip);
      }
    });
    col.appendChild(attachmentRow);
  }

  const meta = document.createElement("div");
  meta.className = "flex items-center gap-2 mt-1 px-1";
  meta.innerHTML = `<span class="text-[10px] text-slate-600">${formatTime(createdAt)}</span>`;

  if (!isUser) {
    const copyBtn = document.createElement("button");
    copyBtn.className = "text-[10px] text-slate-600 hover:text-cyan-400 transition";
    copyBtn.textContent = "Copy";
    copyBtn.onclick = () => {
      navigator.clipboard.writeText(bubble.textContent);
      copyBtn.textContent = "Copied!";
      setTimeout(() => (copyBtn.textContent = "Copy"), 1200);
    };
    meta.appendChild(copyBtn);
  }
  col.appendChild(meta);

  wrap.appendChild(col);
  messagesBox.appendChild(wrap);
  messagesBox.scrollTop = messagesBox.scrollHeight;
  return bubble;
}

function renderAttachmentPreview() {
  attachmentPreview.replaceChildren();
  attachmentPreview.classList.toggle("hidden", pendingFiles.length === 0);
  pendingFiles.forEach((file, index) => {
    const chip = document.createElement("div");
    chip.className = "attachment-chip";
    if (file.file.type.startsWith("image/")) {
      const image = document.createElement("img");
      image.src = file.previewUrl;
      image.alt = "";
      chip.appendChild(image);
    }
    const name = document.createElement("span");
    name.className = "attachment-chip-name";
    name.textContent = file.file.name;
    chip.appendChild(name);
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "attachment-remove";
    remove.setAttribute("aria-label", `Remove ${file.file.name}`);
    remove.textContent = "×";
    remove.onclick = () => {
      URL.revokeObjectURL(file.previewUrl);
      pendingFiles.splice(index, 1);
      renderAttachmentPreview();
    };
    chip.appendChild(remove);
    attachmentPreview.appendChild(chip);
  });
}

attachBtn.onclick = () => fileInput.click();
fileInput.addEventListener("change", () => {
  const incoming = Array.from(fileInput.files || []);
  const remaining = Math.max(0, 5 - pendingFiles.length);
  incoming.slice(0, remaining).forEach((file) => {
    pendingFiles.push({ file, previewUrl: URL.createObjectURL(file) });
  });
  if (incoming.length > remaining) {
    addMessage("assistant", "You can attach up to 5 files to one message.", new Date().toISOString());
  }
  fileInput.value = "";
  renderAttachmentPreview();
});

function addTypingIndicator() {
  const wrap = document.createElement("div");
  wrap.id = "typing-indicator";
  wrap.className = "flex justify-start gap-3 msg-anim";
  wrap.innerHTML =
    `<div class="msg-avatar">` +
    `<svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">` +
    `<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>` +
    `</div>` +
    `<div class="msg-ai px-4 py-3 rounded-2xl rounded-bl-md flex gap-1.5 items-center">` +
    `<span class="typing-dot"></span><span class="typing-dot"></span><span class="typing-dot"></span>` +
    `</div>`;
  messagesBox.appendChild(wrap);
  messagesBox.scrollTop = messagesBox.scrollHeight;
}

function removeTypingIndicator() {
  const el = $("typing-indicator");
  if (el) el.remove();
}

// ---------- SEND MESSAGE ----------
messageForm.onsubmit = async (e) => {
  e.preventDefault();
  if (isSending) return;

  const text = messageInput.value.trim();
  if (!text && pendingFiles.length === 0) return;
  const promptText = text || "Please review the attached file(s).";
  const displayedAttachments = pendingFiles.map(({ file, previewUrl }) => ({
    filename: file.name,
    content_type: file.type || "application/octet-stream",
    preview_url: previewUrl,
  }));

  isSending = true;
  sendBtn.disabled = true;
  messageInput.value = "";
  messageInput.style.height = "auto";
  if (messageCount) messageCount.textContent = "0 characters";
  addMessage("user", promptText, new Date().toISOString(), displayedAttachments);

  try {
    if (!currentConvId) {
      const convRes = await api("/chat/conversations", {
        method: "POST",
        body: JSON.stringify({ title: promptText.slice(0, 40) || "New Chat" }),
      });
      const conv = await convRes.json();
      currentConvId = conv.id;
      chatTitle.textContent = conv.title;
      await loadConversations();
    }

    const formData = new FormData();
    formData.append("content", promptText);
    pendingFiles.forEach(({ file }) => formData.append("files", file, file.name));
    const msgRes = await api(`/chat/conversations/${currentConvId}/messages`, {
      method: "POST",
      body: formData,
    });
    if (!msgRes.ok) {
      const d = await msgRes.json().catch(() => ({}));
      throw new Error(d.detail || "Failed to send message");
    }
    const savedMessage = await msgRes.json();
    pendingFiles = [];
    renderAttachmentPreview();

    const aiRes = await api(`/chat/conversations/${currentConvId}/stream`, {
      method: "POST",
      body: JSON.stringify({ message_id: savedMessage.id }),
    });
    if (!aiRes.ok) {
      const d = await aiRes.json().catch(() => ({}));
      throw new Error(d.detail || "Could not get a reply. Please try again.");
    }
    if (!aiRes.body) throw new Error("Streaming is unavailable in this browser.");

    const replyBubble = addMessage("assistant", "", new Date().toISOString());
    replyBubble.classList.add("stream-cursor");
    const reader = aiRes.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let reply = "";
    let streamDone = false;
    while (!streamDone) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
      const events = buffer.split("\n\n");
      buffer = events.pop() || "";
      for (const eventText of events) {
        const data = eventText.split("\n").find((line) => line.startsWith("data: "))?.slice(6);
        if (!data) continue;
        if (data === "[DONE]") { streamDone = true; break; }
        if (data.startsWith("[ERROR]")) throw new Error(data.slice(7).trim());
        let nextText;
        try { nextText = JSON.parse(data); } catch { nextText = data; }
        reply += nextText;
        replyBubble.textContent = reply;
        messagesBox.scrollTop = messagesBox.scrollHeight;
      }
      if (done) streamDone = true;
    }
    replyBubble.classList.remove("stream-cursor");
    speakText(reply);
  } catch (err) {
    messagesBox.querySelector(".stream-cursor")?.classList.remove("stream-cursor");
    addMessage("assistant", "⚠️ " + err.message, new Date().toISOString());
  } finally {
    isSending = false;
    sendBtn.disabled = false;
    messageInput.focus();
  }
};

// ---------- INPUT BEHAVIOR ----------
messageInput.addEventListener("input", () => {
  messageInput.style.height = "auto";
  messageInput.style.height = Math.min(messageInput.scrollHeight, 160) + "px";
  if (messageCount) {
    const count = messageInput.value.length;
    messageCount.textContent = `${count.toLocaleString()} ${count === 1 ? "character" : "characters"}`;
  }
});

messageInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    messageForm.requestSubmit();
  }
});

document.querySelectorAll(".suggestion").forEach((btn) => {
  btn.onclick = () => {
    messageInput.value = btn.textContent.trim().replace(/^[^\s]+\s/, "");
    messageInput.focus();
    messageInput.dispatchEvent(new Event("input"));
  };
});

// ---------- MOBILE SIDEBAR ----------
function openSidebarMobile() {
  sidebar.classList.remove("-translate-x-full");
  sidebarBackdrop.classList.remove("hidden");
}
function closeSidebarMobile() {
  sidebar.classList.add("-translate-x-full");
  sidebarBackdrop.classList.add("hidden");
}
menuBtn.onclick = openSidebarMobile;
sidebarBackdrop.onclick = closeSidebarMobile;

// ---------- VOICE CONTROL ----------
let recognition = null;
let isListening = false;
let speakReplies = localStorage.getItem("aegischat_speak") === "1";

const SpeechRecognition =
  window.SpeechRecognition || window.webkitSpeechRecognition;

if (SpeechRecognition) {
  recognition = new SpeechRecognition();
  recognition.lang = "en-US";
  recognition.interimResults = true;
  recognition.continuous = false;

  recognition.onstart = () => {
    isListening = true;
    micBtn.classList.add("listening");
  };
  recognition.onend = () => {
    isListening = false;
    micBtn.classList.remove("listening");
  };
  recognition.onerror = (e) => {
    isListening = false;
    micBtn.classList.remove("listening");
    if (e.error === "not-allowed") {
      addMessage(
        "assistant",
        "⚠️ Microphone permission denied. Allow mic access in browser settings.",
        new Date().toISOString()
      );
    }
  };
  recognition.onresult = (event) => {
    let interim = "";
    let final = "";
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const t = event.results[i][0].transcript;
      if (event.results[i].isFinal) final += t;
      else interim += t;
    }
    const base = messageInput.dataset.base || "";
    messageInput.value = (base + final + interim).trim();
    messageInput.style.height = "auto";
    messageInput.style.height =
      Math.min(messageInput.scrollHeight, 160) + "px";
    if (final) {
      messageInput.dataset.base = (base + final + " ").trim();
    }
  };
} else {
  if (micBtn) {
    micBtn.title = "Voice input not supported in this browser";
    micBtn.style.opacity = "0.4";
  }
}

if (micBtn) {
  micBtn.onclick = () => {
    if (!recognition) return;
    if (isListening) {
      recognition.stop();
    } else {
      messageInput.dataset.base = messageInput.value
        ? messageInput.value.trim() + " "
        : "";
      recognition.start();
    }
  };
}

function updateSpeakBtn() {
  if (!speakBtn) return;
  speakBtn.classList.toggle("active", speakReplies);
  speakBtn.title = speakReplies ? "Voice replies ON" : "Voice replies OFF";
  speakBtn.setAttribute("aria-pressed", String(speakReplies));
}
if (speakBtn) {
  speakBtn.onclick = () => {
    speakReplies = !speakReplies;
    localStorage.setItem("aegischat_speak", speakReplies ? "1" : "0");
    if (!speakReplies && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    updateSpeakBtn();
  };
}
updateSpeakBtn();

function speakText(text) {
  if (!speakReplies || !window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = "en-US";
  utter.rate = 1.05;
  utter.pitch = 1;
  const voices = window.speechSynthesis.getVoices();
  const preferred =
    voices.find(
      (v) =>
        /en-US|en-GB/.test(v.lang) &&
        /Google|Microsoft|Samantha|Daniel/i.test(v.name)
    ) || voices.find((v) => v.lang.startsWith("en"));
  if (preferred) utter.voice = preferred;
  window.speechSynthesis.speak(utter);
}

// ---------- INIT ----------
(async () => {
  setMode("login");
  if (token) {
    try {
      await enterChat();
    } catch {
      logout();
    }
  }
})();
