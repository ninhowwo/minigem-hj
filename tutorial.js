'use strict';
/* ================= TUTORIAL — sandbox mode, never touches the saved main game ================= */
const DEMO_Q = [
  ['What is the capital of England?', 'Paris', 'London', 'Rome', 'Madrid', 'B'],
  ['How many minutes are there in an hour?', '30', '100', '60', '45', 'C'],
  ['Which word is a verb?', 'run', 'table', 'happy', 'blue', 'A'],
  ['What is the plural of "child"?', 'childs', 'childes', 'childrens', 'children', 'D'],
  ['Choose the correct sentence.', 'She go to school.', 'She goes to school.', 'She going to school.', 'She gone to school.', 'B'],
  ['How many days are there in a week?', '5', '6', '7', '8', 'C'],
  ['What is the opposite of "hot"?', 'cold', 'warm', 'big', 'fast', 'A'],
  ['Which animal is called "the king of the jungle"?', 'Elephant', 'Tiger', 'Bear', 'Lion', 'D'],
  ['What is the past tense of "eat"?', 'eated', 'ate', 'eaten', 'eating', 'B'],
  ['Which planet is closest to the Sun?', 'Venus', 'Earth', 'Mercury', 'Mars', 'C'],
  ['What colour do you get when you mix blue and yellow?', 'Green', 'Purple', 'Orange', 'Brown', 'A'],
  ['"I ___ a student." Choose the missing word.', 'is', 'are', 'be', 'am', 'D'],
  ['Which word is an adjective?', 'quickly', 'beautiful', 'sing', 'under', 'B'],
  ['What is the largest ocean in the world?', 'Atlantic', 'Indian', 'Pacific', 'Arctic', 'C'],
  ['How do you spell the number 12?', 'twelve', 'twelf', 'tweleve', 'twelv', 'A'],
  ['Which month comes after April?', 'March', 'June', 'July', 'May', 'D'],
  ['What is the comparative form of "good"?', 'gooder', 'better', 'best', 'more good', 'B'],
  ['Which is a fruit?', 'Carrot', 'Potato', 'Banana', 'Onion', 'C'],
  ['"They ___ playing football now."', 'are', 'is', 'am', 'be', 'A'],
  ['Which word means "very big"?', 'tiny', 'narrow', 'short', 'huge', 'D'],
  ['How many sides does a triangle have?', '4', '3', '5', '6', 'B'],
  ['What is the past tense of "go"?', 'goed', 'gone', 'went', 'going', 'C'],
  ['Which pronoun replaces "my sister"?', 'she', 'he', 'it', 'they', 'A'],
  ['Which bird cannot fly?', 'Eagle', 'Pigeon', 'Sparrow', 'Penguin', 'D'],
  ['What do plants take in to make food?', 'Oxygen', 'Carbon dioxide', 'Salt', 'Sugar', 'B'],
].map(([text, A, B, C, D, answer]) => ({ text, A, B, C, D, answer, explain: 'Tutorial sample question.' }));

let TUT = null, GEN = 0;
const TUT_NAMES = ['Kten-chan', 'Ame-chan', 'Megumin', 'Furina', 'Bocchi'];

function openTutMenu() {
  const m = $('#confirm');
  m.innerHTML = `<div class="dialog tutmenu">
    <h3>TUTORIAL</h3>
    <p>Practice mode: nothing is saved and your real questions and game are not affected.</p>
    <ol class="tutsteps">
      <li><b>Place a bet</b> on RED, BLACK or ZERO and confirm it.</li>
      <li><b>Choose a question</b> from the 25-tile board.</li>
      <li><b>Answer it.</b> Correct unlocks the Roulette. Wrong loses the stake plus a 5-Coin penalty.</li>
      <li><b>Spin the Roulette</b> and see the result.</li>
    </ol>
    <div class="tutopts">
      <button class="tutopt" data-act="tutPlay"><b>PRACTICE GAME</b><span>A full game with sample questions, step-by-step tips and the answer shown.</span></button>
      <button class="tutopt" data-act="tutFinal"><b>TRY THE FINAL SHOWDOWN</b><span>Jump straight to turn 21 to try betting 25% or ALL-IN.</span></button>
      <button class="tutopt" data-act="tutTie"><b>WHAT IF IT'S A TIE?</b><span>Watch the tiebreak spin when teams are fully tied.</span></button>
    </div>
    <div class="btns"><button class="btn" data-act="tutClose">Close</button></div>
  </div>`;
  m.classList.add('on');
}
function tutBegin(kind) {
  $('#confirm').classList.remove('on'); closeHost();
  GEN++; stopTimer(); wheelState.spinning = false; wheelState.hi = -1; wheelState.ball = null; lastOrder = null;
  TUT = kind;
  S = { phase: 'setup', teamNames: TUT_NAMES.slice(), questions: DEMO_Q.map(q => ({ ...q })), game: null, volume: S.volume };
  startGame();
  const g = G();
  if (kind === 'final') {
    const coins = [168, 95, 212, 41, 133], correct = [3, 2, 4, 2, 3];
    g.teams.forEach((t, i) => Object.assign(t, { coins: coins[i], correct: correct[i], net: coins[i] - START_COINS, played: 4 }));
    for (let i = 0; i < MAIN; i++) g.used[(i * 7) % TOTAL] = true;
    g.zeroSeen = true; g.turn = MAIN; g.finalShown = false; beginTurn();
  } else if (kind === 'tie') {
    const set = (i, c, k) => Object.assign(g.teams[i], { coins: c, correct: k, net: c - START_COINS, played: 5 });
    set(0, 186, 4); set(1, 186, 4); set(2, 186, 4); set(3, 74, 3); set(4, 74, 3);
    g.used.fill(true); g.zeroSeen = true; g.turn = TOTAL; beginTurn();
  }
  renderTutBar();
}
function tutExit() {
  GEN++; stopTimer(); wheelState.spinning = false; wheelState.hi = -1; wheelState.ball = null; lastOrder = null;
  const v = S.volume; TUT = null; S = load(); S.volume = v; save();
  $('#confirm').classList.remove('on'); closeHost(); $('#lb').innerHTML = '';
  renderAll(); renderTutBar();
}
const TUT_HINT = {
  finalIntro: 'Final Showdown: the last 5 turns, one per team. The standings are shown before it starts.',
  bet: () => isFinal(G().turn)
    ? 'Final Showdown: pick RED, BLACK or ZERO, then choose a 25% bet or ALL-IN. Press CONFIRM BET.'
    : 'Step 1 · The team picks RED, BLACK or ZERO, then presses CONFIRM BET. A confirmed bet cannot be changed.',
  pick: 'Step 2 · Pick any question tile, then press OPEN QUESTION. Each question can only be used once.',
  question: () => isFill(S.questions[G().cur.q]) ? 'Fill in the blank: the team answers, then the host presses SHOW ANSWER and marks it CORRECT or WRONG.' : `Step 3 · Select the team's answer, then press FINAL ANSWER. The correct answer here is <b>${S.questions[G().cur.q].answer}</b>. Try a wrong one to see the penalty.`,
  answered: () => G().cur.verdict === 'correct' ? 'Correct answer, so the Roulette is unlocked.' : 'Wrong answer: the team loses its stake plus a 5-Coin penalty. The turn is over.',
  roulette: 'Step 4 · Check the bet and what can be won or lost, then press SPIN.',
  spinning: 'The result is decided before the wheel starts spinning.',
  result: 'Coins are updated and the leaderboard reorders. Press NEXT TEAM.',
  tiebreak: 'What if it\'s a tie? Teams with the same Coins, correct answers and net result each spin once. The higher number ranks higher. Same number? Spin again.',
};
function renderTutBar() {
  let bar = $('#tutbar');
  document.body.classList.toggle('tut', !!TUT);
  if (!TUT) { if (bar) bar.remove(); return; }
  if (!bar) { bar = document.createElement('div'); bar.id = 'tutbar'; document.body.appendChild(bar); }
  let hint;
  if (S.phase === 'end') hint = 'This is the awards screen. Press EXIT to go back to the real game.';
  else { const h = TUT_HINT[G().step]; hint = typeof h === 'function' ? h() : h || ''; }
  const label = { play: 'PRACTICE', final: 'FINAL SHOWDOWN', tie: 'WHAT IF IT\'S A TIE?' }[TUT];
  bar.innerHTML = `<span class="tag">TUTORIAL · ${label}</span><span class="hint">${hint}</span><button class="btn" data-act="tutExit">EXIT</button>`;
}
Object.assign(ACT, {
  openTut: openTutMenu, tutClose() { $('#confirm').classList.remove('on'); },
  tutPlay: () => tutBegin('play'), tutFinal: () => tutBegin('final'), tutTie: () => tutBegin('tie'), tutExit,
});
