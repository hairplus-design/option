// Compose physical two-set keystrokes only when the browser sends Latin text.
// Native IME composition, paste and mobile text replacements pass through.
function composeOptionName(keys) {
  const lower = 'abcdefghijklmnopqrstuvwxyz';
  const jamo = 'ㅁㅠㅊㅇㄷㄹㅎㅗㅑㅓㅏㅣㅡㅜㅐㅔㅂㄱㄴㅅㅕㅍㅈㅌㅛㅋ';
  const shifted = { Q:'ㅃ', W:'ㅉ', E:'ㄸ', R:'ㄲ', T:'ㅆ', O:'ㅒ', P:'ㅖ' };
  const initials = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  const vowels = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
  const finals = ' ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ';
  const pairs = {
    ㅗㅏ:'ㅘ', ㅗㅐ:'ㅙ', ㅗㅣ:'ㅚ', ㅜㅓ:'ㅝ', ㅜㅔ:'ㅞ', ㅜㅣ:'ㅟ', ㅡㅣ:'ㅢ',
    ㄱㅅ:'ㄳ', ㄴㅈ:'ㄵ', ㄴㅎ:'ㄶ', ㄹㄱ:'ㄺ', ㄹㅁ:'ㄻ', ㄹㅂ:'ㄼ', ㄹㅅ:'ㄽ',
    ㄹㅌ:'ㄾ', ㄹㅍ:'ㄿ', ㄹㅎ:'ㅀ', ㅂㅅ:'ㅄ'
  };
  const letters = [...keys].map(k => shifted[k] || jamo[lower.indexOf(k.toLowerCase())]);
  let result = '', i = 0;
  while (i < letters.length) {
    const first = letters[i++];
    const initial = initials.indexOf(first);
    if (initial < 0 || !vowels.includes(letters[i])) {
      result += first;
      continue;
    }
    let vowel = letters[i++];
    const compound = pairs[vowel + letters[i]];
    if (compound) { vowel = compound; i++; }
    let final = 0;
    // A consonant immediately followed by a vowel starts the next syllable.
    if (finals.includes(letters[i]) && !vowels.includes(letters[i + 1])) {
      let last = letters[i++];
      const cluster = pairs[last + letters[i]];
      if (cluster && !vowels.includes(letters[i + 1])) { last = cluster; i++; }
      final = finals.indexOf(last);
    }
    result += String.fromCharCode(0xac00 + (initial * 21 + vowels.indexOf(vowel)) * 28 + final);
  }
  return result;
}

function setupOptionNameInput(input, toggle) {
  let korean = false, keys = '', start = 0, rendered = '';
  function reset() { keys = rendered = ''; }
  function setMode(enabled) {
    reset();
    korean = enabled;
    toggle.textContent = enabled ? '영문 입력으로 전환' : '한글 입력으로 전환';
  }
  toggle.onclick = () => { setMode(!korean); input.focus(); };
  input.addEventListener('keydown', event => {
    if (event.key === 'HangulMode') setMode(!korean);
    if (event.isComposing || event.keyCode === 229 || event.ctrlKey || event.metaKey ||
        ['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) reset();
  });
  for (const type of ['blur','pointerdown','compositionstart','input']) {
    input.addEventListener(type, reset);
  }
  input.addEventListener('beforeinput', event => {
    if (!korean || event.isComposing || !event.cancelable) return;
    const typing = event.inputType === 'insertText' && /^[a-zA-Z]$/.test(event.data);
    const cursor = input.selectionStart;
    if (cursor !== input.selectionEnd || cursor !== start + rendered.length) reset();
    if (!typing && !(keys && event.inputType === 'deleteContentBackward')) return;
    event.preventDefault();
    if (!keys) start = cursor;
    keys = typing ? keys + event.data : keys.slice(0, -1);
    rendered = composeOptionName(keys);
    input.setRangeText(rendered, start, input.selectionEnd, 'end');
  });
  return () => setMode(false);
}
