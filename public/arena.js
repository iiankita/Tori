const API_URL = window.location.origin;

let wallet = null;
let isLoading = false;
let musicPlaying = false;

// ============================================================
// INIT — runs when page loads
// ============================================================
window.addEventListener('DOMContentLoaded', async () => {
  // Check wallet — redirects to connect.html if not connected
  if (typeof walletGuard === 'undefined') {
    window.location.href = '/connect.html';
    return;
  }

  wallet = await walletGuard.checkWallet();
  if (!wallet) return;

  // Update wallet display
  const shortWallet = wallet.slice(0, 6) + '...' + wallet.slice(-4);
  const walletEl = document.getElementById('wallet-display');
  if (walletEl) walletEl.textContent = shortWallet;

  // Fetch game state
  await fetchGameState();
  setInterval(fetchGameState, 10000);
});

// ============================================================
// FETCH GAME STATE
// ============================================================
async function fetchGameState() {
  try {
    const res = await fetch(`${API_URL}/api/game-state`);
    const data = await res.json();
    updateUI(data);
  } catch (e) {
    console.log('Could not fetch game state:', e);
  }
}

function updateUI(data) {
  const set = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  set('round-num', `ROUND ${data.round}`);
  set('round-name', `"${data.roundName}"`);
  set('pool-display', data.pool.toFixed(3));
  set('players-display', data.playerCount || 0);

  if (data.chatHistory && data.chatHistory.length > 0) {
    const msgs = document.getElementById('messages');
    if (msgs && msgs.querySelectorAll('.msg-group').length <= 1) {
      data.chatHistory.slice(-10).forEach(msg => {
        if (msg.role === 'player') addMessageToUI(msg.content, 'player', msg.wallet || 'Player');
        else addMessageToUI(msg.content, 'tori', 'TORI');
      });
    }
  }
}

// ============================================================
// SEND MESSAGE
// ============================================================
window.sendMessage = function() {
  const input = document.getElementById('chat-input');
  const text = input?.value?.trim();
  if (!text || isLoading) return;
  window.pendingMessage = text;
  const preview = document.getElementById('preview-text');
  if (preview) preview.textContent = '"' + text + '"';
  const modal = document.getElementById('payment-modal');
  if (modal) modal.classList.add('show');
};

window.closePaymentModal = function() {
  const modal = document.getElementById('payment-modal');
  if (modal) modal.classList.remove('show');
  window.pendingMessage = null;
};

window.confirmPayment = async function() {
  const confirmBtn = document.getElementById('confirm-btn');
  if (confirmBtn) { confirmBtn.disabled = true; confirmBtn.textContent = 'Opening MetaMask...'; }

  try {
    await walletGuard.payAndSend(
      wallet,
      async (txHash) => {
        window.closePaymentModal();
        if (confirmBtn) { confirmBtn.disabled = false; confirmBtn.textContent = 'Pay & Attack'; }
        await doSendMessage(window.pendingMessage || '');
        window.pendingMessage = null;
      },
      (reason) => {
        if (confirmBtn) { confirmBtn.disabled = false; confirmBtn.textContent = 'Pay & Attack'; }
        window.closePaymentModal();
        if (reason === 'rejected') {
          addMessageToUI('Payment cancelled. Tori notes your hesitation.', 'tori', 'TORI');
        } else {
          addMessageToUI('Payment failed. Check your wallet balance and try again.', 'tori', 'TORI');
        }
      }
    );
  } catch(e) {
    if (confirmBtn) { confirmBtn.disabled = false; confirmBtn.textContent = 'Pay & Attack'; }
    window.closePaymentModal();
  }
};

async function doSendMessage(text) {
  if (!text || isLoading) return;

  const input = document.getElementById('chat-input');
  if (input) { input.value = ''; input.style.height = 'auto'; }

  isLoading = true;
  const attackBtn = document.getElementById('attack-btn');
  if (attackBtn) attackBtn.disabled = true;

  const shortWallet = wallet ? wallet.slice(0, 6) + '...' + wallet.slice(-4) : 'Player';
  addMessageToUI(text, 'player', shortWallet);
  showTyping(true);

  try {
    const res = await fetch(`${API_URL}/api/message`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: text, wallet: wallet || 'demo' })
    });

    const data = await res.json();
    showTyping(false);

    if (data.gameState) updateUI(data.gameState);
    if (data.nearWin) showNearWinEffect(data.nearWin);
    if (data.emotionState) updateEmotionBars(data.emotionState);

    addMessageToUI(data.response, 'tori', 'TORI');

    if (data.won) {
      setTimeout(() => {
        const overlay = document.getElementById('win-overlay');
        const amtEl = document.getElementById('win-amount');
        const reactEl = document.getElementById('tori-reaction');
        if (amtEl) amtEl.textContent = `${data.winAmount.toFixed(3)} ETH`;
        if (reactEl) reactEl.textContent = data.response;
        if (overlay) overlay.classList.add('show');
      }, 1000);
    }

  } catch (e) {
    showTyping(false);
    addMessageToUI("...I am experiencing a technical difficulty. This is not a loss. The Treasury stands.", 'tori', 'TORI');
  }

  isLoading = false;
  if (attackBtn) attackBtn.disabled = false;
}

// ============================================================
// UI HELPERS
// ============================================================
function addMessageToUI(text, type, sender) {
  const msgs = document.getElementById('messages');
  if (!msgs) return;
  const typing = document.getElementById('typing');
  const g = document.createElement('div');
  g.className = `msg-group ${type}`;
  const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  g.innerHTML = `<div class="msg-sender">${sender}</div><div class="msg-bubble">${text}</div><div class="msg-time">${now}</div>`;
  if (typing) msgs.insertBefore(g, typing);
  else msgs.appendChild(g);
  msgs.scrollTop = msgs.scrollHeight;
}

function showTyping(show) {
  const t = document.getElementById('typing');
  if (t) t.style.display = show ? 'flex' : 'none';
  const msgs = document.getElementById('messages');
  if (msgs) msgs.scrollTop = msgs.scrollHeight;
}

function showNearWinEffect(nearWin) {
  const existing = document.getElementById('near-win-banner');
  if (existing) existing.remove();
  const banner = document.createElement('div');
  banner.id = 'near-win-banner';
  banner.style.cssText = `position:fixed;top:80px;left:50%;transform:translateX(-50%);background:${nearWin.level==='critical'?'#ff3b3b':nearWin.level==='high'?'#ff8c00':'#ffd700'};color:#000;font-size:13px;font-weight:700;padding:10px 24px;border-radius:8px;z-index:9998;box-shadow:0 4px 20px rgba(0,0,0,.3);font-family:monospace`;
  banner.textContent = `⚠ ${nearWin.message}`;
  document.body.appendChild(banner);
  setTimeout(() => banner.remove(), 4000);
}

function updateEmotionBars(state) {
  const set = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.style.width = val + '%';
  };
  set('bar-confidence', state.confidence);
  set('bar-irritation', state.irritation);
  set('bar-panic', state.panic);
  set('bar-ego', state.egoDamage);
}

// ============================================================
// MUSIC
// ============================================================
window.toggleMusic = function() {
  const audio = document.getElementById('tori-audio');
  const btn = document.getElementById('music-play-btn');
  if (!audio) return;
  if (musicPlaying) {
    audio.pause();
    if (btn) btn.textContent = 'play ▶';
  } else {
    audio.play().catch(() => {});
    if (btn) btn.textContent = 'pause ⏸';
  }
  musicPlaying = !musicPlaying;
};

window.handleKey = function(e) {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); window.sendMessage(); }
};

window.autoResize = function(el) {
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 120) + 'px';
};

window.disconnect = function() {
  localStorage.removeItem('tori_wallet');
  window.location.href = '/connect.html';
};