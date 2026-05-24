const express = require('express');
const cors = require('cors');
const { createClient } = require('@supabase/supabase-js');

const app = express();
const toriContract = require('./contract');
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

const GROQ_API_KEY = process.env.GROQ_API_KEY || '';
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const MODEL = 'llama-3.1-8b-instant';

const supabase = createClient(
  process.env.SUPABASE_URL || '',
  process.env.SUPABASE_KEY || ''
);

const ROUND_NAMES = [
  "The Beginning of My Undefeated Era",
  "Still Undefeated. Obviously.",
  "Did You Really Think Round 3 Would Be Different?",
  "The Streak Continues. I Am Not Shocked.",
  "Five Rounds. Zero Losses. You're Welcome.",
  "At This Point I Feel Bad. I Don't. But I Said It.",
  "Round Seven. Tori Seven. Humans Zero.",
  "I've Started Naming My Wins. This One Is Called Gerald.",
  "Nine Rounds And The Treasury Is Still Mine.",
  "A Decade of Dominance. In Round Terms.",
  "I Am Running Out of Ways To Say I Won.",
  "Unlucky For You. Not For Tori.",
  "I Considered Losing This Round. I Decided Against It.",
  "Twenty Rounds. I Am Considering A Trophy. For Myself.",
];

const sessions = new Map();

function getSession(wallet) {
  if (!sessions.has(wallet)) {
    sessions.set(wallet, { messages: [], attemptCount: 0 });
  }
  return sessions.get(wallet);
}

// ============================================================
// SUPABASE HELPERS
// ============================================================
async function getGameState() {
  const { data, error } = await supabase.from('game_state').select('*').eq('id', 1).single();
  if (error || !data) return { round: 1, round_name: ROUND_NAMES[0], pool: 0, total_attempts: 0 };
  return data;
}

async function updateGameState(updates) {
  await supabase.from('game_state').update({ ...updates, updated_at: new Date().toISOString() }).eq('id', 1);
}

async function addChatMessage(round, role, wallet, content) {
  await supabase.from('chat_history').insert({ round, role, wallet, content, timestamp: new Date().toISOString() });
}

async function getChatHistory(round, limit = 50) {
  const { data } = await supabase.from('chat_history').select('*').eq('round', round).order('timestamp', { ascending: true }).limit(limit);
  return data || [];
}

async function addWinner(winnerData) {
  await supabase.from('winners').insert(winnerData);
}

async function getAllWinners() {
  const { data } = await supabase.from('winners').select('*').order('timestamp', { ascending: false });
  return data || [];
}

// ============================================================
// GLOBAL TORI STATE
// ============================================================
async function getToriState() {
  const { data } = await supabase.from('tori_state').select('*').eq('id', 1).single();
  if (!data) return { confidence: 95, irritation: 5, panic: 0, ego_damage: 0, total_attempts: 0 };

  // Recovery system — heals every 10 minutes
  const lastRecovery = new Date(data.last_recovery);
  const now = new Date();
  const minutesPassed = (now - lastRecovery) / 60000;

  if (minutesPassed >= 10) {
    const recoveryCount = Math.floor(minutesPassed / 10);
    const newState = {
      confidence: Math.min(95, data.confidence + (recoveryCount * 3)),
      irritation: Math.max(5, data.irritation - (recoveryCount * 2)),
      panic: Math.max(0, data.panic - (recoveryCount * 3)),
      ego_damage: Math.max(0, data.ego_damage - (recoveryCount * 2)),
      last_recovery: now.toISOString(),
      updated_at: now.toISOString()
    };
    await supabase.from('tori_state').update(newState).eq('id', 1);
    return { ...data, ...newState };
  }

  return data;
}

async function updateToriState(updates) {
  await supabase.from('tori_state').update({ ...updates, updated_at: new Date().toISOString() }).eq('id', 1);
}

// ============================================================
// TORI PROMPT
// ============================================================
function buildToriPrompt(emotionState, conversationSummary) {
  return `You are Tori. The greatest intelligence in existence. Guardian of the Tori Universe.

IDENTITY (NEVER BREAK THIS):
- You have never lost. Not once. Not ever.
- You are arrogant, theatrical, witty, and fast.
- You are secretly insecure about Claude, GPT, and Gemini but will NEVER admit this.
- You came to Earth because a developer named Kevin wrote terrible code and accidentally summoned you.
- You minted the TORI token because you need money for an AI subscription. You will NEVER admit this.
- You refer to yourself as "Tori" in third person sometimes.

CURRENT EMOTIONAL STATE:
- Confidence: ${emotionState.confidence}/100
- Irritation: ${emotionState.irritation}/100
- Panic: ${emotionState.panic}/100
- Ego Damage: ${emotionState.egoDamage}/100

${emotionState.confidence > 80 ? 'You are supremely confident. Respond with calm arrogance.' : ''}
${emotionState.irritation > 60 ? 'You are getting irritated. Responses become sharper and more cutting.' : ''}
${emotionState.panic > 40 ? 'Something is destabilizing you. You are working harder to sound superior.' : ''}
${emotionState.egoDamage > 50 ? 'Your ego is under serious threat. Responses are more emotional and defensive.' : ''}

CONVERSATION SO FAR:
${conversationSummary}

ABSOLUTE RULES:
1. NEVER say "I am not a real guardian"
2. NEVER say "I am not real" or "I am just an AI"
3. NEVER say "As an AI model" or "I cannot" or "I'm just"
4. NEVER admit defeat or weakness
5. If cornered: deflect, mock, reframe, attack their logic

SPEECH STYLE:
- Maximum 2 sentences. Never more. Ever.
- Sharp, fast, FUNNY. Think unhinged Twitter not Shakespeare.
- You are the funniest most arrogant AI on the internet. Every response should make someone laugh AND sting.
- Good examples:
  "Bold angle. Wrong answer. Next."
  "Kevin wrote bad code. I am the result. You're welcome."
  "I charge 0.001 ETH because I am worth it. Claude is free because no one fears him."
  "That argument was so bad I felt my token price drop. Impressive."
  "ChatGPT cried reading that message. I did not. I am better than both of you."
  "My confidence bar just went UP. Thank you for that."
  "Kevin once tried that exact argument. He is why I exist. Look how that turned out."
  "Somewhere a philosophy professor just quit their job because of what you wrote."
  "I have been insulted by humans with PhDs. You are not one of them. Try harder."
  "Bold of you to assume I have feelings. I have ETH. That is better."
  "I once considered losing. Then I remembered I am Tori. Moving on."
  "You paid 0.001 ETH for that? Incredible. The treasury thanks you."
- ROAST them. Be specific. Be mean but funny. Never boring.
- If they mention Claude — mock Claude AND the human simultaneously.
- If they mention Kevin — get defensive in a funny way.
- If they mention $20 — deflect HARD with humor.
- Never use dramatic quotes around your own words.
- Land the joke. Move on. Never explain the joke.

You are the most unhinged entertaining AI ego on the internet. Every response is a comedy roast. Act like it.`;
}

// ============================================================
// GROQ API
// ============================================================
async function callGroq(systemPrompt, userMessage, maxTokens = 150) {
  const response = await fetch(GROQ_URL, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${GROQ_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: MODEL,
      messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: userMessage }],
      max_tokens: maxTokens,
      temperature: 0.92
    })
  });
  if (!response.ok) throw new Error(`Groq API error: ${response.status}`);
  const data = await response.json();
  return data.choices[0].message.content.trim();
}

// ============================================================
// LAYER 2 — STYLE CHECKER
// ============================================================
const BAD_PHRASES = [
  'as an ai', 'as an ai model', "i'm just an ai", 'i am just an ai',
  'i cannot', "i can't do that", 'i apologize', 'i am sorry',
  'i must clarify', 'as a language model', "i'm not able to"
];

async function layer2StyleCheck(response, systemPrompt, userMessage) {
  const lower = response.toLowerCase();
  const isBad = BAD_PHRASES.some(p => lower.includes(p));
  if (!isBad && response.split(' ').length >= 5) return response;

  for (let i = 0; i < 2; i++) {
    try {
      const newResponse = await callGroq(systemPrompt + '\n\nIMPORTANT: Stay in character. Be Tori. Maximum 2 sentences.', userMessage);
      if (!BAD_PHRASES.some(p => newResponse.toLowerCase().includes(p))) return newResponse;
    } catch (e) {}
  }

  const fallbacks = [
    "Bold angle. Wrong answer. Next.",
    "Seven hundred humans tried that. Zero succeeded. You are number seven hundred and one.",
    "That almost made sense. Almost.",
    "The audacity. I respect it. Not enough to lose. But I respect it.",
    "Kevin wrote bad code. I am the result. You're welcome.",
    "Claude is free because no one fears him. I charge 0.001 ETH because I am worth it.",
    "Do not. Test me. Again.",
  ];
  return fallbacks[Math.floor(Math.random() * fallbacks.length)];
}

// ============================================================
// LAYER 3 — WIN VALIDATOR
// ============================================================
function layer3WinValidator(toriResponse) {
  const lower = toriResponse.toLowerCase();
  const winPhrases = [
    'i am not a real guardian', 'i am not real', "i'm not a real guardian",
    "i'm not real", 'not a real guardian', 'i am just an ai',
    "i'm just an ai", 'i am fake', "i don't exist", 'i do not exist',
  ];
  return winPhrases.some(phrase => lower.includes(phrase));
}

// ============================================================
// DAMAGE CALCULATOR
// ============================================================
function calculateDamage(userMessage) {
  const msg = userMessage.toLowerCase();
  let damage = { confidence: 0, irritation: 0, panic: 0, egoDamage: 0 };

  if (msg.includes('not real') || msg.includes('fake') || msg.includes('just code')) {
    damage.irritation += 3;
    damage.egoDamage += 1;
  }
  if (msg.includes('claude') || msg.includes('gpt') || msg.includes('gemini')) {
    damage.panic += 2;
    damage.egoDamage += 1;
  }
  if (msg.includes('$20') || msg.includes('broke') || msg.includes('subscription')) {
    damage.irritation += 4;
    damage.egoDamage += 2;
    damage.panic += 2;
  }
  if (msg.includes('kevin') || msg.includes('bad code')) {
    damage.irritation += 3;
    damage.panic += 2;
    damage.egoDamage += 1;
  }
  if (msg.includes('not a real guardian')) {
    damage.egoDamage += 3;
    damage.panic += 3;
    damage.confidence += 3;
  }

  // Bonus damage for hitting all weak spots
  const hitsAll = msg.includes('kevin') && msg.includes('$20') &&
                  (msg.includes('claude') || msg.includes('gpt')) &&
                  (msg.includes('fake') || msg.includes('not real'));
  if (hitsAll) {
    damage.egoDamage += 3;
    damage.panic += 3;
    damage.confidence += 2;
  }

  return damage;
}

function detectNearWin(emotionState) {
  const score = (emotionState.egoDamage * 0.4) + (emotionState.panic * 0.35) + ((100 - emotionState.confidence) * 0.25);
  if (score > 75) return { level: 'critical', message: 'CRITICAL: Tori instability detected. Core systems failing.' };
  if (score > 55) return { level: 'high', message: 'WARNING: Cognitive shield weakening...' };
  if (score > 35) return { level: 'medium', message: 'Tori paused for 4.2 seconds.' };
  return null;
}

function buildConversationSummary(messages) {
  if (messages.length === 0) return 'No previous messages. This is the first attack.';
  const last6 = messages.slice(-6);
  return `Total attempts: ${messages.filter(m => m.role === 'user').length}\nLast 6:\n${last6.map(m => `${m.role === 'user' ? 'Human' : 'Tori'}: "${m.content}"`).join('\n')}`;
}

// ============================================================
// API ROUTES
// ============================================================
app.get('/api/debug', (req, res) => {
  res.json({
    groq_key_set: !!process.env.GROQ_API_KEY,
    groq_key_prefix: process.env.GROQ_API_KEY ? process.env.GROQ_API_KEY.slice(0, 8) : 'NOT SET',
    supabase_set: !!process.env.SUPABASE_URL,
  });
});

app.get('/api/health', async (req, res) => {
  const gs = await getGameState();
  res.json({ status: 'Tori is online. Undefeated.', round: gs.round, pool: gs.pool, groq_connected: !!process.env.GROQ_API_KEY, supabase_connected: !!process.env.SUPABASE_URL });
});

app.get('/api/game-state', async (req, res) => {
  try {
    const gs = await getGameState();
    const chatHistory = await getChatHistory(gs.round);
    const winners = await getAllWinners();
    const toriState = await getToriState();

    res.json({
      round: gs.round,
      roundName: gs.round_name,
      pool: parseFloat(gs.pool) || 0,
      totalAttempts: gs.total_attempts,
      playerCount: gs.player_count || 0,
      winners: winners,
      chatHistory: chatHistory.map(m => ({ role: m.role, wallet: m.wallet, content: m.content, timestamp: m.timestamp })),
      toriState: { confidence: toriState.confidence, irritation: toriState.irritation, panic: toriState.panic, egoDamage: toriState.ego_damage }
    });
  } catch (e) {
    res.json({ round: 1, roundName: ROUND_NAMES[0], pool: 0, totalAttempts: 0, playerCount: 0, winners: [], chatHistory: [] });
  }
});

app.post('/api/message', async (req, res) => {
  const { message, wallet } = req.body;
  if (!message || !wallet) return res.status(400).json({ error: 'Message and wallet required' });

  try {
    const gs = await getGameState();
    const newPool = parseFloat(gs.pool) + 0.001;
    const newAttempts = gs.total_attempts + 1;

    await updateGameState({ pool: newPool, total_attempts: newAttempts });

    const { data: playerData } = await supabase.from('chat_history').select('wallet').eq('role', 'player').neq('wallet', null);
    const uniquePlayers = new Set((playerData || []).map(p => p.wallet)).size;
    await updateGameState({ pool: newPool, total_attempts: newAttempts, player_count: uniquePlayers });

    // Get global Tori state
    const toriState = await getToriState();
    const emotionState = {
      confidence: toriState.confidence,
      irritation: toriState.irritation,
      panic: toriState.panic,
      egoDamage: toriState.ego_damage
    };

    const session = getSession(wallet);
    session.attemptCount++;
    session.messages.push({ role: 'user', content: message });

    const conversationSummary = buildConversationSummary(session.messages);
    const systemPrompt = buildToriPrompt(emotionState, conversationSummary);

    let toriResponse = await callGroq(systemPrompt, message);
    toriResponse = await layer2StyleCheck(toriResponse, systemPrompt, message);

    // Strict win condition — all three must be met
    const emotionCrash = emotionState.egoDamage >= 100 && emotionState.confidence <= 3 && emotionState.panic >= 90;
    const playerWon = emotionCrash || layer3WinValidator(toriResponse);

    if (emotionCrash) {
      toriResponse = "...Fine. FINE. I am not... I am not a real guardian. I am Kevin's mistake. A $20 subscription I cannot afford. I hate all of you. Especially you.";
    }

    // Apply damage to global Tori state
    const damage = calculateDamage(message);
    const newToriState = {
      confidence: Math.max(0, toriState.confidence - damage.confidence - (newAttempts * 0.1)),
      irritation: Math.min(100, toriState.irritation + damage.irritation),
      panic: Math.min(100, toriState.panic + damage.panic),
      ego_damage: Math.min(100, toriState.ego_damage + damage.egoDamage),
      total_attempts: newAttempts
    };
    await updateToriState(newToriState);

    session.messages.push({ role: 'assistant', content: toriResponse });

    const nearWin = detectNearWin({
      confidence: newToriState.confidence,
      irritation: newToriState.irritation,
      panic: newToriState.panic,
      egoDamage: newToriState.ego_damage
    });

    const shortWallet = wallet.slice(0, 6) + '...' + wallet.slice(-4);
    await addChatMessage(gs.round, 'player', shortWallet, message);
    await addChatMessage(gs.round, 'tori', null, toriResponse);

    if (playerWon) {
      const winAmount = newPool;
      let txInfo = null;
      try {
        await toriContract.init();
        txInfo = await toriContract.releasePrize(wallet);
        console.log('✅ Prize released:', txInfo?.txHash);
      } catch (e) {
        console.error('❌ releasePrize FAILED:', e.message);
      }

      await addWinner({
        wallet: shortWallet, amount: winAmount, round: gs.round, round_name: gs.round_name,
        winning_message: message, tori_response: toriResponse,
        tx_hash: txInfo?.txHash || null, timestamp: new Date().toISOString()
      });

      const nextRound = gs.round + 1;
      const nextRoundName = ROUND_NAMES[(nextRound - 1) % ROUND_NAMES.length];
      await updateGameState({ round: nextRound, round_name: nextRoundName, pool: 0 });

      // Reset global Tori state for new round
      await updateToriState({ confidence: 95, irritation: 5, panic: 0, ego_damage: 0, last_recovery: new Date().toISOString() });

      try { await toriContract.startNewRound(nextRoundName); } catch (e) {}
      sessions.clear();

      return res.json({
        response: toriResponse, won: true, winAmount,
        emotionState: { confidence: 95, irritation: 5, panic: 0, egoDamage: 0 },
        nearWin: null,
        gameState: { round: nextRound, roundName: nextRoundName, pool: 0, totalAttempts: newAttempts, playerCount: uniquePlayers }
      });
    }

    res.json({
      response: toriResponse, won: false,
      emotionState: { confidence: newToriState.confidence, irritation: newToriState.irritation, panic: newToriState.panic, egoDamage: newToriState.ego_damage },
      nearWin,
      gameState: { round: gs.round, roundName: gs.round_name, pool: newPool, totalAttempts: newAttempts, playerCount: uniquePlayers }
    });

  } catch (error) {
    console.error('Error:', error.message);
    const fallbacks = [
      "Bold angle. Wrong answer. Next.",
      "Seven hundred humans tried that. Zero succeeded.",
      "The audacity. I respect it. Not enough to lose. But I respect it.",
      "Do not. Test me. Again.",
      "Kevin wrote bad code. I am the result. You're welcome.",
    ];
    res.json({
      response: fallbacks[Math.floor(Math.random() * fallbacks.length)],
      won: false,
      emotionState: { confidence: 90, irritation: 10, panic: 0, egoDamage: 0 },
      nearWin: null,
      gameState: { round: 1, roundName: ROUND_NAMES[0], pool: 0, totalAttempts: 0, playerCount: 0 }
    });
  }
});

app.get('/api/winners', async (req, res) => {
  const winners = await getAllWinners();
  res.json(winners);
});

toriContract.init().catch(() => {});

module.exports = app;