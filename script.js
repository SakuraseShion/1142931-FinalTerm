// ==========================================
// 九路圍棋常數與三大工藝主題定義
// ==========================================
const BOARD_SIZE = 9;
const EMPTY = 0;
const BLACK = 1; // 玩家 (先手)
const WHITE = 2; // 電腦 AI (後手，台灣規則數目法黑貼六目半 = 白加 6.5 目)
const KOMI = 6.5;

const THEMES = [
    {
        id: 'theme-kaya',
        shortName: '主題：本榧',
        subTitle: '本榧古盤 · 台灣規則貼 6.5 目',
        blackLabel: '玩家 · 螺鈿黑石',
        whiteLabel: '電腦 · 日向蛤貝',
        turnBlack: '螺鈿',
        turnWhite: '蛤貝'
    },
    {
        id: 'theme-porcelain',
        shortName: '主題：汝窯',
        subTitle: '汝窯天青 · 台灣規則貼 6.5 目',
        blackLabel: '玩家 · 油滴天目',
        whiteLabel: '電腦 · 冰裂青瓷',
        turnBlack: '天目',
        turnWhite: '青瓷'
    },
    {
        id: 'theme-obsidian',
        shortName: '主題：金繕',
        subTitle: '黑漆金繕 · 台灣規則貼 6.5 目',
        blackLabel: '玩家 · 蒔繪黑漆',
        whiteLabel: '電腦 · 金繕古玉',
        turnBlack: '蒔繪',
        turnWhite: '金繕'
    }
];

const ORTHOGONAL = [[-1, 0], [1, 0], [0, -1], [0, 1]];

let board = [];
let moveNumbers = [];
let historyStack = [];
let deadStones = new Set();
let currentPlayer = BLACK;
let moveCount = 0;
let captures = { [BLACK]: 0, [WHITE]: 0 };
let koPoint = null;
let consecutivePasses = 0;
let lastMovePos = null;
let gameActive = true;
let scoringMode = false;
let isAiThinking = false;
let aiTimeoutId = null;
let aiLevel = 2;
let currentThemeIndex = 0;
let showAtari = true;
let showMoveNumbers = false;

let soundEnabled = true;
let bgmEnabled = true;
let bgmStarted = false;

const startScreen = document.getElementById('startScreen');
const boardFrame = document.getElementById('boardFrame');
const gridSvg = document.getElementById('gridSvg');
const territoryLayer = document.getElementById('territoryLayer');
const intersectionsLayer = document.getElementById('intersectionsLayer');
const subTitleEl = document.getElementById('subTitle');
const statusBar = document.getElementById('statusBar');
const turnBadge = document.getElementById('turnBadge');
const labelBlackEl = document.getElementById('labelBlack');
const labelWhiteEl = document.getElementById('labelWhite');
const capBlackEl = document.getElementById('capBlack');
const capWhiteEl = document.getElementById('capWhite');
const boxBlack = document.getElementById('boxBlack');
const boxWhite = document.getElementById('boxWhite');
const btnTheme = document.getElementById('btnTheme');
const btnAiLevel = document.getElementById('btnAiLevel');
const btnUndo = document.getElementById('btnUndo');
const btnPass = document.getElementById('btnPass');
const btnScore = document.getElementById('btnScore');
const btnMoveNum = document.getElementById('btnMoveNum');
const passHintEl = document.getElementById('passHint');
const passHintTextEl = document.getElementById('passHintText');
const bgmAudio = document.getElementById('bgmAudio');

if (bgmAudio) {
    bgmAudio.volume = 0.35;
}

// ==========================================
// 音效 (Web Audio) 與外部背景音樂控制
// ==========================================
let audioCtx = null;

function ensureAudioContext() {
    try {
        if (!audioCtx) {
            const AudioContextClass = window.AudioContext || window.webkitAudioContext;
            if (AudioContextClass) audioCtx = new AudioContextClass();
        }
        if (audioCtx && audioCtx.state === 'suspended') {
            audioCtx.resume();
        }
    } catch (e) {}

    if (bgmAudio && bgmEnabled && !bgmStarted) {
        bgmAudio.play().then(() => {
            bgmStarted = true;
        }).catch(() => {});
    }
}

function playTone(freq, type, duration, delay = 0, volume = 0.14) {
    if (!soundEnabled) return;
    ensureAudioContext();
    if (!audioCtx) return;

    try {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, audioCtx.currentTime + delay);

        gain.gain.setValueAtTime(volume, audioCtx.currentTime + delay);
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + delay + duration);

        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(audioCtx.currentTime + delay);
        osc.stop(audioCtx.currentTime + delay + duration);
    } catch (e) {}
}

function playStoneSound(isBlack, capturedCount) {
    playTone(isBlack ? 320 : 380, 'triangle', 0.08, 0, 0.2);
    playTone(isBlack ? 680 : 760, 'sine', 0.05, 0.01, 0.08);

    if (capturedCount > 0) {
        for (let i = 0; i < Math.min(capturedCount, 5); i++) {
            playTone(520 + i * 85, 'sine', 0.11, 0.07 + i * 0.05, 0.12);
        }
    }
}

function playErrorSound() {
    playTone(180, 'sawtooth', 0.14, 0, 0.12);
}

// ==========================================
// 繪製九路棋盤格線、星位與盤面座標 (A-J / 1-9)
// ==========================================
function buildGoBoardDOM() {
    let svgContent = '';
    const step = 100;
    const offset = 80; // viewBox 960x960，內部網格 80~880

    // 繪製 9x9 縱橫格線
    for (let i = 0; i < BOARD_SIZE; i++) {
        const pos = offset + i * step;
        const isEdge = (i === 0 || i === BOARD_SIZE - 1);
        const cls = isEdge ? 'grid-border' : 'grid-line';
        svgContent += `<line class="${cls}" x1="${offset}" y1="${pos}" x2="${offset + 8 * step}" y2="${pos}" />`;
        svgContent += `<line class="${cls}" x1="${pos}" y1="${offset}" x2="${pos}" y2="${offset + 8 * step}" />`;
    }

    // 圍棋標準字母座標 (傳統跳過 I，使用 A-H, J) 與數字 9-1
    const colLetters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'J'];
    for (let i = 0; i < BOARD_SIZE; i++) {
        const pos = offset + i * step;
        svgContent += `<text class="coord-text" x="${pos}" y="30">${colLetters[i]}</text>`;
        svgContent += `<text class="coord-text" x="${pos}" y="932">${colLetters[i]}</text>`;
        svgContent += `<text class="coord-text" x="30" y="${pos}">${9 - i}</text>`;
        svgContent += `<text class="coord-text" x="930" y="${pos}">${9 - i}</text>`;
    }

    // 九路圍棋標準 5 個星位
    const stars = [[2, 2], [2, 6], [4, 4], [6, 2], [6, 6]];
    for (const [r, c] of stars) {
        svgContent += `<circle class="star-dot" cx="${offset + c * step}" cy="${offset + r * step}" r="8.5" />`;
    }
    gridSvg.innerHTML = svgContent;

    // 建立 81 個領地層與交叉點點擊區
    territoryLayer.innerHTML = '';
    intersectionsLayer.innerHTML = '';

    for (let r = 0; r < BOARD_SIZE; r++) {
        for (let c = 0; c < BOARD_SIZE; c++) {
            const terrCell = document.createElement('div');
            terrCell.className = 'terr-cell';
            territoryLayer.appendChild(terrCell);

            const cell = document.createElement('div');
            cell.className = 'intersection';
            cell.dataset.row = r;
            cell.dataset.col = c;
            cell.addEventListener('click', () => handleIntersectionClick(r, c));
            intersectionsLayer.appendChild(cell);
        }
    }
}

function initGame() {
    if (aiTimeoutId) {
        clearTimeout(aiTimeoutId);
        aiTimeoutId = null;
    }
    board = Array.from({ length: BOARD_SIZE }, () => Array(BOARD_SIZE).fill(EMPTY));
    moveNumbers = Array.from({ length: BOARD_SIZE }, () => Array(BOARD_SIZE).fill(0));
    historyStack = [];
    deadStones.clear();
    currentPlayer = BLACK;
    moveCount = 0;
    captures = { [BLACK]: 0, [WHITE]: 0 };
    koPoint = null;
    consecutivePasses = 0;
    lastMovePos = null;
    gameActive = true;
    scoringMode = false;
    isAiThinking = false;

    document.body.classList.remove('scoring-mode');
    btnScore.textContent = '點目結算';
    btnPass.disabled = false;

    clearTerritoryDisplay();
    hidePassHint();
    renderBoard(null, []);
    updateUI();
}

function pushHistory(actor) {
    historyStack.push({
        actor,
        board: cloneBoard(board),
        moveNumbers: cloneBoard(moveNumbers),
        currentPlayer,
        moveCount,
        captures: { [BLACK]: captures[BLACK], [WHITE]: captures[WHITE] },
        koPoint: koPoint ? [...koPoint] : null,
        consecutivePasses,
        lastMovePos: lastMovePos ? [...lastMovePos] : null
    });
}

// ==========================================
// 圍棋核心規則引擎：連通棋串、氣數、提子、自殺與打劫判定
// ==========================================
function cloneBoard(b) {
    return b.map(row => [...row]);
}

function getGroupAndLiberties(b, startR, startC) {
    const color = b[startR][startC];
    if (color === EMPTY) return { stones: [], liberties: new Set() };

    const visited = new Set([`${startR},${startC}`]);
    const queue = [[startR, startC]];
    const stones = [];
    const liberties = new Set();

    while (queue.length > 0) {
        const [r, c] = queue.shift();
        stones.push([r, c]);

        for (const [dr, dc] of ORTHOGONAL) {
            const nr = r + dr;
            const nc = c + dc;
            if (nr < 0 || nr >= BOARD_SIZE || nc < 0 || nc >= BOARD_SIZE) continue;

            const key = `${nr},${nc}`;
            if (b[nr][nc] === EMPTY) {
                liberties.add(key);
            } else if (b[nr][nc] === color && !visited.has(key)) {
                visited.add(key);
                queue.push([nr, nc]);
            }
        }
    }

    return { stones, liberties };
}

function simulateMove(b, r, c, player, currentKo) {
    if (b[r][c] !== EMPTY) {
        return { valid: false, reason: '此交叉點已有棋子' };
    }
    if (currentKo && currentKo[0] === r && currentKo[1] === c) {
        return { valid: false, reason: '打劫禁著點：不能立即提回，請先尋劫' };
    }

    const nextBoard = cloneBoard(b);
    nextBoard[r][c] = player;
    const opponent = (player === BLACK) ? WHITE : BLACK;
    const capturedStones = [];
    const checkedOppGroups = new Set();

    for (const [dr, dc] of ORTHOGONAL) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr >= BOARD_SIZE || nc < 0 || nc >= BOARD_SIZE) continue;

        const key = `${nr},${nc}`;
        if (nextBoard[nr][nc] === opponent && !checkedOppGroups.has(key)) {
            const group = getGroupAndLiberties(nextBoard, nr, nc);
            group.stones.forEach(([sr, sc]) => checkedOppGroups.add(`${sr},${sc}`));

            if (group.liberties.size === 0) {
                for (const [sr, sc] of group.stones) {
                    nextBoard[sr][sc] = EMPTY;
                    capturedStones.push([sr, sc]);
                }
            }
        }
    }

    const selfGroup = getGroupAndLiberties(nextBoard, r, c);
    if (selfGroup.liberties.size === 0) {
        return { valid: false, reason: '禁著點：落子後無氣且無法提子' };
    }

    let nextKo = null;
    if (capturedStones.length === 1 && selfGroup.stones.length === 1 && selfGroup.liberties.size === 1) {
        nextKo = capturedStones[0];
    }

    return {
        valid: true,
        nextBoard,
        capturedStones,
        nextKo
    };
}

// ==========================================
// 畫面渲染：棋子、水波紋、提子消散與叫吃(Atari)警告
// ==========================================
function renderBoard(droppedPos, capturedList) {
    const atariSet = new Set();
    const checked = new Set();

    for (let r = 0; r < BOARD_SIZE; r++) {
        for (let c = 0; c < BOARD_SIZE; c++) {
            const key = `${r},${c}`;
            if (board[r][c] !== EMPTY && !checked.has(key)) {
                const grp = getGroupAndLiberties(board, r, c);
                grp.stones.forEach(([sr, sc]) => {
                    checked.add(`${sr},${sc}`);
                    if (grp.liberties.size === 1) {
                        atariSet.add(`${sr},${sc}`);
                    }
                });
            }
        }
    }

    for (const [cr, cc] of capturedList) {
        const capCell = intersectionsLayer.children[cr * BOARD_SIZE + cc];
        const oldStone = capCell.querySelector('.stone');
        if (oldStone) {
            oldStone.classList.add('captured-poof');
            setTimeout(() => {
                if (oldStone.parentNode === capCell && board[cr][cc] === EMPTY) {
                    oldStone.remove();
                }
            }, 270);
        }
    }

    const capturedSet = new Set(capturedList.map(([r, c]) => `${r},${c}`));

    for (let r = 0; r < BOARD_SIZE; r++) {
        for (let c = 0; c < BOARD_SIZE; c++) {
            const cell = intersectionsLayer.children[r * BOARD_SIZE + c];
            const piece = board[r][c];
            const key = `${r},${c}`;

            const oldKo = cell.querySelector('.ko-mark');
            if (oldKo) oldKo.remove();

            if (piece === EMPTY) {
                cell.classList.remove('occupied');
                if (!capturedSet.has(key)) {
                    const existing = cell.querySelector('.stone');
                    if (existing) existing.remove();
                }

                if (gameActive && koPoint && koPoint[0] === r && koPoint[1] === c) {
                    const koEl = document.createElement('div');
                    koEl.className = 'ko-mark';
                    cell.appendChild(koEl);
                }
            } else {
                cell.classList.add('occupied');
                let stone = cell.querySelector('.stone');
                if (!stone) {
                    stone = document.createElement('div');
                    cell.appendChild(stone);
                }
                stone.className = `stone ${piece === BLACK ? 'stone-black' : 'stone-white'}`;

                if (!scoringMode && gameActive && atariSet.has(key)) {
                    stone.classList.add('in-atari');
                }

                if (deadStones.has(key)) {
                    stone.classList.add('dead-stone');
                }

                if (lastMovePos && lastMovePos[0] === r && lastMovePos[1] === c) {
                    stone.classList.add('last-move');
                }

                let numEl = stone.querySelector('.stone-move-num');
                if (!numEl) {
                    numEl = document.createElement('span');
                    numEl.className = 'stone-move-num';
                    stone.appendChild(numEl);
                }
                numEl.textContent = moveNumbers[r][c] > 0 ? String(moveNumbers[r][c]) : '';

                if (droppedPos && droppedPos[0] === r && droppedPos[1] === c) {
                    stone.classList.add('just-placed');

                    const ripple = document.createElement('div');
                    ripple.className = 'ripple-ring';
                    cell.appendChild(ripple);
                    setTimeout(() => ripple.remove(), 480);
                }
            }
        }
    }
}

// ==========================================
// 玩家落子、死子標記與虛手 (Pass) 互動
// ==========================================
function handleIntersectionClick(r, c) {
    ensureAudioContext();

    // 點目確認模式：點擊棋子切換該棋串的死子／活子狀態
    if (scoringMode) {
        if (board[r][c] === EMPTY) return;
        toggleDeadGroup(r, c);
        return;
    }

    if (!gameActive || isAiThinking || currentPlayer !== BLACK) return;

    const sim = simulateMove(board, r, c, BLACK, koPoint);
    if (!sim.valid) {
        statusBar.textContent = sim.reason;
        playErrorSound();
        boardFrame.classList.remove('shake-error');
        void boardFrame.offsetWidth;
        boardFrame.classList.add('shake-error');
        return;
    }

    commitMove(r, c, BLACK, sim);
    triggerAiTurn();
}

function commitMove(r, c, player, simResult) {
    pushHistory(player);
    board = simResult.nextBoard;
    koPoint = simResult.nextKo;
    captures[player] += simResult.capturedStones.length;
    lastMovePos = [r, c];
    moveCount++;
    consecutivePasses = 0;

    for (const [sr, sc] of simResult.capturedStones) {
        moveNumbers[sr][sc] = 0;
    }
    moveNumbers[r][c] = moveCount;

    playStoneSound(player === BLACK, simResult.capturedStones.length);
    renderBoard([r, c], simResult.capturedStones);
    currentPlayer = (player === BLACK) ? WHITE : BLACK;
    updateUI();
}

btnPass.addEventListener('click', () => {
    ensureAudioContext();
    if (!gameActive || scoringMode || isAiThinking || currentPlayer !== BLACK) return;

    pushHistory(BLACK);
    consecutivePasses++;
    koPoint = null;
    playTone(400, 'sine', 0.12);

    if (consecutivePasses >= 2) {
        enterScoringMode('雙方連續虛手');
        return;
    }

    currentPlayer = WHITE;
    updateUI(true);
    statusBar.textContent = '玩家虛手 (Pass)，輪到電腦回應...';
    triggerAiTurn();
});

// ==========================================
// 悔棋 (Undo)：一次退回上一回合（含電腦與玩家各一手）
// ==========================================
function handleUndo() {
    ensureAudioContext();
    if (historyStack.length === 0) return;

    if (aiTimeoutId) {
        clearTimeout(aiTimeoutId);
        aiTimeoutId = null;
    }
    isAiThinking = false;

    if (scoringMode || !gameActive) {
        scoringMode = false;
        gameActive = true;
        deadStones.clear();
        document.body.classList.remove('scoring-mode');
        clearTerritoryDisplay();
        btnScore.textContent = '點目結算';
        btnPass.disabled = false;
    }

    // 退回最近一手；若最近一手是電腦下的，且前一手是玩家下的，則一併退回完整一回合
    let snap = historyStack.pop();
    if (snap.actor === WHITE && historyStack.length > 0 && historyStack[historyStack.length - 1].actor === BLACK) {
        snap = historyStack.pop();
    }

    board = snap.board;
    moveNumbers = snap.moveNumbers;
    currentPlayer = snap.currentPlayer;
    moveCount = snap.moveCount;
    captures = snap.captures;
    koPoint = snap.koPoint;
    consecutivePasses = snap.consecutivePasses;
    lastMovePos = snap.lastMovePos;

    playTone(440, 'sine', 0.08);
    renderBoard(null, []);
    updateUI(true);
    statusBar.textContent = '已悔棋，請重新落子';
}

btnUndo.addEventListener('click', handleUndo);

// ==========================================
// 智慧電腦 AI（評估氣數、提子、星位與防止填真眼）
// ==========================================
function triggerAiTurn() {
    isAiThinking = true;
    updateUI();

    aiTimeoutId = setTimeout(() => {
        aiTimeoutId = null;
        if (!gameActive || scoringMode) return;

        const aiMove = chooseBestAiMove();
        isAiThinking = false;

        if (!aiMove) {
            pushHistory(WHITE);
            consecutivePasses++;
            koPoint = null;
            playTone(360, 'sine', 0.12);

            if (consecutivePasses >= 2) {
                enterScoringMode('雙方皆已虛手');
                return;
            }

            currentPlayer = BLACK;
            renderBoard(null, []);
            updateUI(true);
            statusBar.textContent = '電腦選擇虛手 (Pass)，若無處可下可點目結算';
            return;
        }

        commitMove(aiMove.r, aiMove.c, WHITE, aiMove.sim);
    }, 420);
}

function isTrueEye(b, r, c, color) {
    for (const [dr, dc] of ORTHOGONAL) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr >= 0 && nr < BOARD_SIZE && nc >= 0 && nc < BOARD_SIZE) {
            if (b[nr][nc] !== color) return false;
        }
    }
    const diags = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
    let friendlyDiags = 0;
    let totalDiags = 0;
    for (const [dr, dc] of diags) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr >= 0 && nr < BOARD_SIZE && nc >= 0 && nc < BOARD_SIZE) {
            totalDiags++;
            if (b[nr][nc] === color) friendlyDiags++;
        }
    }
    if (totalDiags === 4) return friendlyDiags >= 3;
    return friendlyDiags === totalDiags;
}

function chooseBestAiMove() {
    const candidates = [];

    for (let r = 0; r < BOARD_SIZE; r++) {
        for (let c = 0; c < BOARD_SIZE; c++) {
            if (board[r][c] !== EMPTY) continue;
            if (isTrueEye(board, r, c, WHITE)) continue;

            const sim = simulateMove(board, r, c, WHITE, koPoint);
            if (!sim.valid) continue;

            const score = evaluateAiCandidate(r, c, sim);
            candidates.push({ r, c, sim, score });
        }
    }

    if (candidates.length === 0) return null;

    candidates.sort((a, b) => b.score - a.score);
    const poolSize = (aiLevel === 2) ? Math.min(2, candidates.length) : Math.min(4, candidates.length);
    return candidates[Math.floor(Math.random() * poolSize)];
}

function evaluateAiCandidate(r, c, sim) {
    let score = 0;
    const nextB = sim.nextBoard;

    score += sim.capturedStones.length * 45;

    const selfGrp = getGroupAndLiberties(nextB, r, c);
    if (selfGrp.liberties.size === 1) {
        score -= 38;
    } else if (selfGrp.liberties.size === 2) {
        score += 6;
    } else {
        score += Math.min(selfGrp.liberties.size, 5) * 4;
    }

    for (const [dr, dc] of ORTHOGONAL) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr >= 0 && nr < BOARD_SIZE && nc >= 0 && nc < BOARD_SIZE) {
            if (nextB[nr][nc] === BLACK) {
                const oppGrp = getGroupAndLiberties(nextB, nr, nc);
                if (oppGrp.liberties.size === 1) score += 26;
                else if (oppGrp.liberties.size === 2) score += 10;
            }
        }
    }

    for (const [dr, dc] of ORTHOGONAL) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr >= 0 && nr < BOARD_SIZE && nc >= 0 && nc < BOARD_SIZE) {
            if (board[nr][nc] === WHITE) {
                const oldGrp = getGroupAndLiberties(board, nr, nc);
                if (oldGrp.liberties.size === 1 && selfGrp.liberties.size >= 2) {
                    score += oldGrp.stones.length * 22;
                }
            }
        }
    }

    if (r === 4 && c === 4) score += 16;
    else if ((r === 2 || r === 6) && (c === 2 || c === 6)) score += 14;
    else if (r >= 2 && r <= 6 && c >= 2 && c <= 6) score += 7;
    else if (r === 0 || r === 8 || c === 0 || c === 8) score -= 5;

    return score + Math.random() * 3;
}

// ==========================================
// 台灣圍棋數目法點目確認模式（手動標記死子 + Flood Fill）
// ==========================================
function clearTerritoryDisplay() {
    for (let i = 0; i < territoryLayer.children.length; i++) {
        territoryLayer.children[i].innerHTML = '';
    }
}

function enterScoringMode(reasonPrefix) {
    if (aiTimeoutId) {
        clearTimeout(aiTimeoutId);
        aiTimeoutId = null;
    }
    scoringMode = true;
    gameActive = false;
    isAiThinking = false;
    koPoint = null;
    deadStones.clear();

    document.body.classList.add('scoring-mode');
    boxBlack.classList.remove('active-turn');
    boxWhite.classList.remove('active-turn');
    turnBadge.textContent = '點目確認中';
    btnScore.textContent = '完成結算';
    btnPass.disabled = true;
    btnUndo.disabled = (historyStack.length === 0);

    playTone(520, 'sine', 0.1);
    hidePassHint();
    renderBoard(null, []);
    recalculateAndDisplayScore(false, reasonPrefix);
}

function toggleDeadGroup(r, c) {
    const group = getGroupAndLiberties(board, r, c);
    if (group.stones.length === 0) return;

    const targetKey = `${r},${c}`;
    const markAsDead = !deadStones.has(targetKey);
    for (const [sr, sc] of group.stones) {
        const key = `${sr},${sc}`;
        if (markAsDead) deadStones.add(key);
        else deadStones.delete(key);
    }

    playTone(markAsDead ? 340 : 480, 'sine', 0.07);
    renderBoard(null, []);
    recalculateAndDisplayScore(false);
}

function calculateTaiwanScore() {
    const effectiveBoard = cloneBoard(board);
    let deadWhiteCount = 0;
    let deadBlackCount = 0;

    for (let r = 0; r < BOARD_SIZE; r++) {
        for (let c = 0; c < BOARD_SIZE; c++) {
            const key = `${r},${c}`;
            if (deadStones.has(key)) {
                if (board[r][c] === WHITE) deadWhiteCount++;
                else if (board[r][c] === BLACK) deadBlackCount++;
                effectiveBoard[r][c] = EMPTY;
            }
        }
    }

    clearTerritoryDisplay();

    let blackTerritory = 0;
    let whiteTerritory = 0;
    const visitedEmpty = new Set();

    for (let r = 0; r < BOARD_SIZE; r++) {
        for (let c = 0; c < BOARD_SIZE; c++) {
            if (effectiveBoard[r][c] !== EMPTY || visitedEmpty.has(`${r},${c}`)) continue;

            const region = [];
            const queue = [[r, c]];
            visitedEmpty.add(`${r},${c}`);
            let touchesBlack = false;
            let touchesWhite = false;

            while (queue.length > 0) {
                const [cr, cc] = queue.shift();
                region.push([cr, cc]);

                for (const [dr, dc] of ORTHOGONAL) {
                    const nr = cr + dr;
                    const nc = cc + dc;
                    if (nr < 0 || nr >= BOARD_SIZE || nc < 0 || nc >= BOARD_SIZE) continue;

                    if (effectiveBoard[nr][nc] === BLACK) touchesBlack = true;
                    else if (effectiveBoard[nr][nc] === WHITE) touchesWhite = true;
                    else if (!visitedEmpty.has(`${nr},${nc}`)) {
                        visitedEmpty.add(`${nr},${nc}`);
                        queue.push([nr, nc]);
                    }
                }
            }

            if (touchesBlack && !touchesWhite) {
                blackTerritory += region.length;
                for (const [tr, tc] of region) {
                    const tCell = territoryLayer.children[tr * BOARD_SIZE + tc];
                    tCell.innerHTML = '<div class="terr-mark terr-black"></div>';
                }
            } else if (touchesWhite && !touchesBlack) {
                whiteTerritory += region.length;
                for (const [tr, tc] of region) {
                    const tCell = territoryLayer.children[tr * BOARD_SIZE + tc];
                    tCell.innerHTML = '<div class="terr-mark terr-white"></div>';
                }
            }
        }
    }

    const blackPrisoners = captures[BLACK] + deadWhiteCount;
    const whitePrisoners = captures[WHITE] + deadBlackCount;
    const blackTotal = blackTerritory + blackPrisoners;
    const whiteTotal = whiteTerritory + whitePrisoners + KOMI;
    const diff = Math.abs(blackTotal - whiteTotal);

    return {
        blackTerritory,
        whiteTerritory,
        blackPrisoners,
        whitePrisoners,
        blackTotal,
        whiteTotal,
        diff,
        blackWins: blackTotal > whiteTotal
    };
}

function recalculateAndDisplayScore(isFinal, reasonPrefix = '') {
    const res = calculateTaiwanScore();
    capBlackEl.textContent = `提子 ${res.blackPrisoners}`;
    capWhiteEl.textContent = `提子 ${res.whitePrisoners}`;

    const winnerText = res.blackWins ? `黑勝 ${res.diff} 目` : `白勝 ${res.diff} 目`;
    const headerLine = isFinal
        ? `終局結算 · ${winnerText}`
        : `${reasonPrefix ? reasonPrefix + ' · ' : ''}點目確認（點擊棋子切換死活）· ${winnerText}`;

    statusBar.textContent =
        `${headerLine}\n` +
        `黑：實地 ${res.blackTerritory} + 提子 ${res.blackPrisoners} = ${res.blackTotal} 目\n` +
        `白：實地 ${res.whiteTerritory} + 提子 ${res.whitePrisoners} + 貼 ${KOMI} = ${res.whiteTotal} 目`;

    if (isFinal) {
        if (res.blackWins) {
            playTone(523.25, 'sine', 0.14, 0);
            playTone(659.25, 'sine', 0.14, 0.12);
            playTone(783.99, 'sine', 0.28, 0.24);
        } else {
            playTone(392.00, 'triangle', 0.16, 0);
            playTone(329.63, 'triangle', 0.26, 0.15);
        }
    }
}

function confirmFinalScore() {
    scoringMode = false;
    gameActive = false;
    document.body.classList.remove('scoring-mode');
    hidePassHint();
    turnBadge.textContent = '終局結算';
    btnScore.textContent = '點目結算';
    recalculateAndDisplayScore(true);
}

// ==========================================
// 智慧虛手提示（協助判斷雙方疆界是否已大致底定）
// ==========================================
function hidePassHint() {
    if (passHintEl) passHintEl.hidden = true;
    if (btnPass) btnPass.classList.remove('pass-suggested');
}

function showPassHint(message) {
    if (!passHintEl || !passHintTextEl) return;
    passHintTextEl.textContent = message;
    passHintEl.hidden = false;
    if (btnPass) btnPass.classList.add('pass-suggested');
}

function analyzePassReadiness() {
    if (!gameActive || scoringMode || isAiThinking || currentPlayer !== BLACK) {
        return { shouldSuggest: false, message: '' };
    }

    // 電腦上一手已虛手：明確提醒新手可虛手進入點目
    if (consecutivePasses === 1) {
        return {
            shouldSuggest: true,
            message: '對方已虛手。若您覺得雙方疆界差不多定了，直接按「虛手」即可進入點目。'
        };
    }

    // 開局前段不主動干擾對弈
    if (moveCount < 18) {
        return { shouldSuggest: false, message: '' };
    }

    // 統計空點歸屬（已單方圍住 vs 雙方共有/未定）與是否仍有叫吃中的棋串
    let emptyCount = 0;
    let settledCount = 0;
    let neutralCount = 0;
    const visitedEmpty = new Set();

    for (let r = 0; r < BOARD_SIZE; r++) {
        for (let c = 0; c < BOARD_SIZE; c++) {
            if (board[r][c] !== EMPTY) continue;
            emptyCount++;
            const key = `${r},${c}`;
            if (visitedEmpty.has(key)) continue;

            const queue = [[r, c]];
            visitedEmpty.add(key);
            let regionSize = 0;
            let touchesBlack = false;
            let touchesWhite = false;

            while (queue.length > 0) {
                const [cr, cc] = queue.shift();
                regionSize++;
                for (const [dr, dc] of ORTHOGONAL) {
                    const nr = cr + dr;
                    const nc = cc + dc;
                    if (nr < 0 || nr >= BOARD_SIZE || nc < 0 || nc >= BOARD_SIZE) continue;
                    if (board[nr][nc] === BLACK) touchesBlack = true;
                    else if (board[nr][nc] === WHITE) touchesWhite = true;
                    else if (!visitedEmpty.has(`${nr},${nc}`)) {
                        visitedEmpty.add(`${nr},${nc}`);
                        queue.push([nr, nc]);
                    }
                }
            }

            if (touchesBlack !== touchesWhite) {
                settledCount += regionSize;
            } else {
                neutralCount += regionSize;
            }
        }
    }

    // 檢查玩家是否還有非真眼且合法的落點
    let playableMoves = 0;
    for (let r = 0; r < BOARD_SIZE; r++) {
        for (let c = 0; c < BOARD_SIZE; c++) {
            if (board[r][c] !== EMPTY) continue;
            if (isTrueEye(board, r, c, BLACK)) continue;
            if (simulateMove(board, r, c, BLACK, koPoint).valid) playableMoves++;
        }
    }

    if (playableMoves === 0) {
        return {
            shouldSuggest: true,
            message: '盤面已無合適落點，雙方差不多可以按「虛手」或直接「點目結算」。'
        };
    }

    let hasAtari = false;
    const checked = new Set();
    for (let r = 0; r < BOARD_SIZE; r++) {
        for (let c = 0; c < BOARD_SIZE; c++) {
            const key = `${r},${c}`;
            if (board[r][c] !== EMPTY && !checked.has(key)) {
                const grp = getGroupAndLiberties(board, r, c);
                grp.stones.forEach(([sr, sc]) => checked.add(`${sr},${sc}`));
                if (grp.liberties.size === 1) hasAtari = true;
            }
        }
    }

    const settledRatio = emptyCount > 0 ? (settledCount / emptyCount) : 1;

    if (moveCount >= 24 && !hasAtari && settledRatio >= 0.75 && neutralCount <= 4) {
        return {
            shouldSuggest: true,
            message: '雙方疆界大致已定，若沒有想爭奪的地方，可以試著按「虛手」準備點目。'
        };
    }

    if (moveCount >= 46 && emptyCount <= 28 && neutralCount <= 5) {
        return {
            shouldSuggest: true,
            message: '已進入收官尾聲，若雙方差不多了可按「虛手」進入點目結算。'
        };
    }

    return { shouldSuggest: false, message: '' };
}

function updatePassHint() {
    const hint = analyzePassReadiness();
    if (hint.shouldSuggest) showPassHint(hint.message);
    else hidePassHint();
}

// ==========================================
// 介面狀態更新與控制鈕綁定
// ==========================================
function updateUI(keepStatusText = false) {
    capBlackEl.textContent = `提子 ${captures[BLACK]}`;
    capWhiteEl.textContent = `提子 ${captures[WHITE]}`;
    btnUndo.disabled = (historyStack.length === 0);

    if (!gameActive) {
        hidePassHint();
        return;
    }

    const theme = THEMES[currentThemeIndex];
    if (currentPlayer === BLACK) {
        boxBlack.classList.add('active-turn');
        boxWhite.classList.remove('active-turn');
        turnBadge.textContent = `第 ${moveCount + 1} 手 · ${theme.turnBlack}`;
        if (!keepStatusText) {
            statusBar.textContent = '請點擊盤面交叉點落子';
        }
    } else {
        boxBlack.classList.remove('active-turn');
        boxWhite.classList.add('active-turn');
        turnBadge.textContent = `第 ${moveCount + 1} 手 · ${theme.turnWhite}`;
        if (!keepStatusText) {
            statusBar.textContent = '電腦計算落子中...';
        }
    }

    updatePassHint();
}

function applyTheme(index) {
    currentThemeIndex = index;
    const theme = THEMES[currentThemeIndex];

    document.body.classList.remove('theme-kaya', 'theme-porcelain', 'theme-obsidian');
    document.body.classList.add(theme.id);
    document.body.classList.toggle('show-atari', showAtari);
    document.body.classList.toggle('show-move-numbers', showMoveNumbers);

    btnTheme.textContent = theme.shortName;
    subTitleEl.textContent = theme.subTitle;
    labelBlackEl.textContent = theme.blackLabel;
    labelWhiteEl.textContent = theme.whiteLabel;

    document.querySelectorAll('.theme-option').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.theme === theme.id);
    });

    if (gameActive) {
        const turnName = (currentPlayer === BLACK) ? theme.turnBlack : theme.turnWhite;
        turnBadge.textContent = `第 ${moveCount + 1} 手 · ${turnName}`;
    }
}

document.querySelectorAll('.theme-option').forEach(btn => {
    btn.addEventListener('click', () => {
        const idx = THEMES.findIndex(t => t.id === btn.dataset.theme);
        if (idx !== -1) {
            applyTheme(idx);
            playTone(520, 'sine', 0.08);
        }
    });
});

document.querySelectorAll('.diff-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.diff-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        aiLevel = parseInt(btn.dataset.level);
        btnAiLevel.textContent = (aiLevel === 2) ? '棋力：進階' : '棋力：入門';
        playTone(560, 'sine', 0.08);
    });
});

document.getElementById('btnStartGame').addEventListener('click', () => {
    ensureAudioContext();
    playTone(660, 'sine', 0.12);
    startScreen.classList.add('hidden');
    initGame();
});

document.getElementById('btnHome').addEventListener('click', () => {
    ensureAudioContext();
    playTone(480, 'sine', 0.08);
    startScreen.classList.remove('hidden');
});

document.getElementById('btnRestart').addEventListener('click', () => {
    ensureAudioContext();
    playTone(620, 'sine', 0.1);
    initGame();
    statusBar.textContent = '已開啟九路新局，黑方先手';
});

btnScore.addEventListener('click', () => {
    ensureAudioContext();
    if (scoringMode) {
        confirmFinalScore();
        return;
    }
    if (!gameActive) {
        statusBar.textContent = '本局已完成結算，請按「重開」開啟新局或「悔棋」繼續';
        return;
    }
    enterScoringMode();
});

btnMoveNum.addEventListener('click', () => {
    ensureAudioContext();
    showMoveNumbers = !showMoveNumbers;
    document.body.classList.toggle('show-move-numbers', showMoveNumbers);
    btnMoveNum.textContent = showMoveNumbers ? '手數：開' : '手數：關';
    playTone(510, 'sine', 0.08);
});

btnAiLevel.addEventListener('click', () => {
    ensureAudioContext();
    aiLevel = (aiLevel === 2) ? 1 : 2;
    btnAiLevel.textContent = (aiLevel === 2) ? '棋力：進階' : '棋力：入門';
    document.querySelectorAll('.diff-btn').forEach(b => {
        b.classList.toggle('active', parseInt(b.dataset.level) === aiLevel);
    });
    playTone(540, 'sine', 0.08);
});

btnTheme.addEventListener('click', () => {
    ensureAudioContext();
    const nextIdx = (currentThemeIndex + 1) % THEMES.length;
    applyTheme(nextIdx);
    playTone(520, 'sine', 0.08);
});

document.getElementById('btnAtariHint').addEventListener('click', (e) => {
    ensureAudioContext();
    showAtari = !showAtari;
    document.body.classList.toggle('show-atari', showAtari);
    e.target.textContent = showAtari ? '叫吃：開' : '叫吃：關';
    playTone(500, 'sine', 0.08);
});

document.getElementById('btnBgm').addEventListener('click', (e) => {
    bgmEnabled = !bgmEnabled;
    e.target.textContent = bgmEnabled ? '音樂：開' : '音樂：關';

    if (bgmAudio) {
        if (bgmEnabled) {
            bgmAudio.play().then(() => { bgmStarted = true; }).catch(() => {});
        } else {
            bgmAudio.pause();
        }
    }
});

document.getElementById('btnSound').addEventListener('click', (e) => {
    ensureAudioContext();
    soundEnabled = !soundEnabled;
    e.target.textContent = soundEnabled ? '音效：開' : '音效：關';
});

applyTheme(0);
buildGoBoardDOM();
initGame();
