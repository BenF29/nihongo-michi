// Lógica de diccionario y texto japonés. Sin DOM: también la usa tools/validate.mjs.
//
// Formato de texto: tokens separados por espacios. Cada token:
//   superficie[|lectura][=lema][:etiqueta]
//   - superficie: lo que se muestra (たべます, 食べました, 三百…)
//   - |lectura: lectura en kana si no se puede deducir (三百|さんびゃく)
//   - =lema: id/escritura/lectura de la entrada del diccionario (たべます=食べる)
//   - :etiqueta: explicación de la forma (じゃありません=です:negativo)
// Tokens de puntuación (。、？！「」…) y ＿ (espacio para rellenar) no son palabras.

import { VOCAB } from './data/vocab.js';
import { VOCAB_EXTRA } from './data/vocab_extra.js';
import { FORM_TAUGHT } from './data/curriculum.js';
import { KANJI_ALT } from './data/kanji_alt.js';

export const ENTRIES = {};          // id -> entrada
const BY_W = {}, BY_R = {};

export function addEntries(list, source) {
  for (const [w, r, es, pos, note, id0] of list) {
    const id = id0 || w;
    if (ENTRIES[id]) { ENTRIES[id].dup = true; continue; }
    const e = { id, w, r, es, pos, note: note || '', source };
    ENTRIES[id] = e;
    if (!BY_W[w]) BY_W[w] = e;
    if (!BY_R[r]) BY_R[r] = e;
  }
}
addEntries(VOCAB, 'core');
addEntries(VOCAB_EXTRA, 'extra');

export function lookup(key) {
  return ENTRIES[key] || BY_W[key] || BY_R[key] || null;
}

const PUNCT = /^[。、？！?!「」『』（）()…・〜ー～,.:;“”\-—]+$/;
export const isPunct = s => PUNCT.test(s);
export const BLANK = '＿';

export function parseToken(raw) {
  if (raw === BLANK) return { raw, surface: BLANK, blank: true };
  if (isPunct(raw)) return { raw, surface: raw, punct: true };
  let rest = raw, label = '', lemma = '', reading = '';
  const ci = rest.indexOf(':');
  if (ci > 0) { label = rest.slice(ci + 1); rest = rest.slice(0, ci); }
  const ei = rest.indexOf('=');
  if (ei > 0) { lemma = rest.slice(ei + 1); rest = rest.slice(0, ei); }
  const pi = rest.indexOf('|');
  if (pi > 0) { reading = rest.slice(pi + 1); rest = rest.slice(0, pi); }
  const surface = rest;
  const entry = lookup(lemma || surface);
  const tok = { raw, surface, reading, lemma, label, entry };
  if (entry && !tok.reading) tok.reading = surfaceReading(surface, entry);
  if (entry && !tok.label && surface !== entry.w && surface !== entry.r) tok.label = inflectionLabel(surface, entry);
  return tok;
}

export const tokenize = (text) => text.trim().split(/\s+/).filter(Boolean).map(parseToken);

// ───── Escritura ─────
export const hasKanji = s => /[一-龯々]/.test(s);
export const isKana = s => /^[぀-ヿー]+$/.test(s);
export const kanjiIn = s => [...s].filter(c => hasKanji(c));
export const toHira = s => s.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
export const toKata = s => s.replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60));

// Lectura de una superficie conjugada a partir de su entrada
export function surfaceReading(surface, e) {
  if (!hasKanji(surface)) return surface;
  if (surface === e.w) return e.r;
  if (e.w === '来る' && surface[0] === '来') {   // irregular: く(る), き(ます/て), こ(ない)
    const rest = surface.slice(1);
    return (/^(る|れ)/.test(rest) ? 'く' : /^(な|よう|られ|させ)/.test(rest) ? 'こ' : 'き') + rest;
  }
  // prefijo común entre superficie y escritura del lema (食べ de 食べました / 食べる)
  let i = 0;
  while (i < surface.length && i < e.w.length && surface[i] === e.w[i]) i++;
  const tailW = e.w.slice(i);              // る
  if (!e.r.endsWith(tailW)) return '';
  const stemR = e.r.slice(0, e.r.length - tailW.length);  // たべ
  const rest = surface.slice(i);           // ました
  if (hasKanji(rest)) return '';
  return stemR + rest;
}

// Inversa de surfaceReading: una forma en kana escrita con la grafía `w` del lema (おもしろくない + 面白い → 面白くない)
export function kanjiSurface(kana, e, w) {
  let i = 0;
  while (i < kana.length && i < e.r.length && kana[i] === e.r[i]) i++;
  const tail = e.r.slice(i);               // い: la parte del lema que cambió al conjugar
  if (!i || !w.endsWith(tail)) return '';  // irregular (よくない de いい): no se puede deducir
  return w.slice(0, w.length - tail.length) + kana.slice(i);
}

// Alinea furigana: devuelve [[texto, rt|null], ...]
export function rubyParts(surface, reading) {
  if (!hasKanji(surface) || !reading) return [[surface, null]];
  const segs = surface.match(/[一-龯々]+|[^一-龯々]+/g);
  const re = new RegExp('^' + segs.map(s => hasKanji(s) ? '(.+?)' : '(' + toHira(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')').join('') + '$');
  const m = toHira(reading).match(re);
  if (!m) return [[surface, reading]];
  return segs.map((s, i) => hasKanji(s) ? [s, m[i + 1]] : [s, null]);
}

// Forma ます de un verbo: grupo 2 (v1) quita る; grupo 1 (v5) cambia la última sílaba de u a i
const I_ROW = { う: 'い', く: 'き', ぐ: 'ぎ', す: 'し', つ: 'ち', ぬ: 'に', ぶ: 'び', む: 'み', る: 'り' };
export function masuForm(e) {
  if (e.pos === 'v1') return e.w.slice(0, -1) + 'ます';
  if (e.pos === 'v5' && I_ROW[e.w.at(-1)]) return e.w.slice(0, -1) + I_ROW[e.w.at(-1)] + 'ます';
  if (e.pos === 'v3') return e.w.endsWith('する') ? e.w.slice(0, -2) + 'します' : e.w.endsWith('来る') ? e.w.slice(0, -1) + 'ます' : e.w.endsWith('くる') ? e.w.slice(0, -2) + 'きます' : '';
  return '';
}

// Lección que enseña cómo se forma la conjugación de este token (null si es forma base o no está registrada)
export function formTaughtIn(tok) {
  const e = tok.entry;
  if (!e || tok.surface === e.w || tok.surface === e.r) return null;
  const group = /^v[135]$/.test(e.pos) ? 'verb' : e.pos;
  return FORM_TAUGHT[group]?.[inflectionLabel(tok.surface, e)] || null;
}

// Etiqueta heurística de la forma conjugada
export function inflectionLabel(surface, e) {
  const s = surface, p = e.pos;
  if (!/^(v1|v5|v3|adj-i|adj-na|cop)$/.test(p)) return '';
  if (p === 'v1' || p === 'v5' || p === 'v3') {
    const rules = [
      // 〜ています antes que 〜ます: si no, 見ています quedaría como «forma cortés»
      ['ていました', 'estaba …-ando'], ['でいました', 'estaba …-ando'],
      ['ています', 'forma て + います (en curso / estado)'], ['でいます', 'forma て + います (en curso / estado)'],
      ['ませんでした', 'pasado negativo cortés'], ['ました', 'pasado cortés'], ['ません', 'negativo cortés'],
      ['ましょうか', '¿…? (ofrecer o proponer: ましょうか)'],
      ['ましょう', '¡hagámoslo! (ましょう)'], ['ませんか', 'invitación (¿por qué no…?)'], ['ます', 'forma cortés (ます)'],
      ['なければなりません', 'tener que… (なければなりません)'], ['なければ', 'tener que… (なければ)'],
      ['なくても', 'no hace falta… (なくても)'], ['ないで', 'sin… / no… (ないで)'],
      ['ながら', 'mientras… (ながら)'], ['たり', 'cosas como… (たり)'], ['だり', 'cosas como… (たり)'],
      ['たかった', 'quería… (たかった)'], ['たくない', 'no quiero… (たくない)'], ['たい', 'quiero… (たい)'],
      ['ている', 'forma て + いる (en curso / estado)'], ['でいる', 'forma て + いる (en curso / estado)'],
      ['てください', 'forma て + ください (por favor)'], ['でください', 'forma て + ください (por favor)'],
      ['なかった', 'pasado negativo (informal)'], ['ない', 'negativo (informal)'],
      ['てから', 'forma て + から (después de…)'], ['でから', 'forma て + から (después de…)'],
      ['てあげる', 'hacer algo por otro (てあげる)'], ['てもらう', 'recibir un favor (てもらう)'], ['てくれる', 'alguien hace algo por mí (てくれる)'],
      ['て', 'forma て'], ['で', 'forma て'], ['た', 'pasado (informal)'], ['だ', 'pasado (informal)'],
      ['よう', 'volitivo informal (hagamos…)'], ['ろう', 'volitivo informal (hagamos…)'],
    ];
    for (const [end, lab] of rules) if (s.endsWith(end)) return lab;
    return 'forma conjugada';
  }
  if (p === 'cop') {
    const rules = [['でしょう', 'probablemente (でしょう)'], ['だろう', 'probablemente (だろう)'], ['じゃなかった', 'pasado negativo (informal)'],
      ['じゃありませんでした', 'pasado negativo cortés'], ['でした', 'pasado cortés'], ['だった', 'pasado (informal)'], ['で', 'forma て (y…)']];
    for (const [end, lab] of rules) if (s.endsWith(end)) return lab;
  }
  if (p === 'adj-i') {
    if (s.endsWith('くなかった')) return 'pasado negativo';
    if (s.endsWith('くない')) return 'negativo';
    if (s.endsWith('かった')) return 'pasado';
    if (s.endsWith('くて')) return 'forma て (y…)';
    if (s.endsWith('く')) return 'forma 〜く (adverbio; + なる = volverse…)';
  }
  if (p === 'adj-na' && s.endsWith('に')) return 'forma 〜に (adverbio; + なる = volverse…)';
  if (p === 'adj-na' && s.endsWith('で')) return 'forma て (y…)';
  if (p === 'adj-na' && s.endsWith('だった')) return 'pasado (informal)';
  return 'forma conjugada';
}

// ───── Romaji (Hepburn) ─────
const R1 = {
  あ:'a',い:'i',う:'u',え:'e',お:'o',か:'ka',き:'ki',く:'ku',け:'ke',こ:'ko',さ:'sa',し:'shi',す:'su',せ:'se',そ:'so',
  た:'ta',ち:'chi',つ:'tsu',て:'te',と:'to',な:'na',に:'ni',ぬ:'nu',ね:'ne',の:'no',は:'ha',ひ:'hi',ふ:'fu',へ:'he',ほ:'ho',
  ま:'ma',み:'mi',む:'mu',め:'me',も:'mo',や:'ya',ゆ:'yu',よ:'yo',ら:'ra',り:'ri',る:'ru',れ:'re',ろ:'ro',わ:'wa',を:'o',ん:'n',
  が:'ga',ぎ:'gi',ぐ:'gu',げ:'ge',ご:'go',ざ:'za',じ:'ji',ず:'zu',ぜ:'ze',ぞ:'zo',だ:'da',ぢ:'ji',づ:'zu',で:'de',ど:'do',
  ば:'ba',び:'bi',ぶ:'bu',べ:'be',ぼ:'bo',ぱ:'pa',ぴ:'pi',ぷ:'pu',ぺ:'pe',ぽ:'po',ぁ:'a',ぃ:'i',ぅ:'u',ぇ:'e',ぉ:'o',ゔ:'vu',
};
const R2 = {
  きゃ:'kya',きゅ:'kyu',きょ:'kyo',しゃ:'sha',しゅ:'shu',しょ:'sho',ちゃ:'cha',ちゅ:'chu',ちょ:'cho',にゃ:'nya',にゅ:'nyu',にょ:'nyo',
  ひゃ:'hya',ひゅ:'hyu',ひょ:'hyo',みゃ:'mya',みゅ:'myu',みょ:'myo',りゃ:'rya',りゅ:'ryu',りょ:'ryo',ぎゃ:'gya',ぎゅ:'gyu',ぎょ:'gyo',
  じゃ:'ja',じゅ:'ju',じょ:'jo',びゃ:'bya',びゅ:'byu',びょ:'byo',ぴゃ:'pya',ぴゅ:'pyu',ぴょ:'pyo',
  てぃ:'ti',でぃ:'di',ふぁ:'fa',ふぃ:'fi',ふぇ:'fe',ふぉ:'fo',じぇ:'je',ちぇ:'che',うぃ:'wi',うぇ:'we',しぇ:'she',でゅ:'dyu',
};
export function toRomaji(kana, { particle } = {}) {
  if (particle) { if (kana === 'は') return 'wa'; if (kana === 'へ') return 'e'; if (kana === 'を') return 'o'; }
  if (kana === 'こんにちは' || kana === 'こんばんは') return kana === 'こんにちは' ? 'konnichiwa' : 'konbanwa';
  const s = toHira(kana);
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const two = s.slice(i, i + 2);
    if (R2[two]) { out += R2[two]; i++; continue; }
    const c = s[i];
    if (c === 'っ') {
      const nx = R2[s.slice(i + 1, i + 3)] || R1[s[i + 1]] || '';
      out += nx.startsWith('ch') ? 't' : (nx[0] || '');
      continue;
    }
    if (c === 'ー') { out += out.slice(-1); continue; }
    if (c === 'ん') { out += /^[aiueoy]/.test(R1[s[i + 1]] || '') ? "n'" : 'n'; continue; }
    out += R1[c] ?? c;
  }
  return out;
}

// Variantes aceptables al escribir romaji (shi/si, tsu/tu, ou/oo/ō…)
export function normRomaji(s) {
  return s.toLowerCase().trim()
    .replace(/[āâ]/g, 'aa').replace(/[īî]/g, 'ii').replace(/[ūû]/g, 'uu').replace(/[ēê]/g, 'ee').replace(/[ōô]/g, 'ou')
    .replace(/['’\s-]/g, '')
    .replace(/si/g, 'shi').replace(/hhi/g, 'hi').replace(/ti/g, 'chi').replace(/cchi/g, 'tchi').replace(/tu/g, 'tsu').replace(/tssu/g, 'tsu')
    .replace(/(?<![sc])hu/g, 'fu').replace(/zi/g, 'ji').replace(/jy/g, 'j').replace(/sy/g, 'sh').replace(/ty/g, 'ch').replace(/cy/g, 'ch')
    .replace(/nn/g, 'n').replace(/wo/g, 'o').replace(/oo/g, 'ou');
}

// Lectura completa (en hiragana) de un texto tokenizado, para comparar respuestas
export const textReading = toks => toks.filter(t => !t.punct).map(t => t.reading || t.surface).join('');

// ───── Texto a pronunciar ─────
// Lo que se envía al sintetizador. Se usa igual en la app y en tools/gen-audio.mjs,
// así cada texto corresponde a un archivo de audio pregenerado.
const PRT_SAY = { 'は': 'わ', 'へ': 'え', 'を': 'お' };
export function tokSay(t, alone = false) {
  if (t.blank) return '';
  if (t.punct) return t.surface;
  if (alone && t.entry?.pos === 'prt' && PRT_SAY[t.surface]) return PRT_SAY[t.surface];
  if (t.raw?.includes('|')) return t.reading;
  // un kanji suelto tiene lecturas ambiguas (人: ひと/にん): mejor la lectura en kana
  if (t.reading && t.surface.length === 1 && hasKanji(t.surface)) return t.reading;
  // palabras con id en kana (面白い, id おもしろい): antes se escribían en kana y sus audios se grabaron desde el kana
  if (t.reading && t.entry?.id === t.entry?.r && hasKanji(t.surface)) return t.reading;
  return t.surface;
}
export function spoken(text) {
  const ts = tokenize(text);
  const alone = ts.filter(t => !t.punct && !t.blank).length === 1;
  return ts.map(t => tokSay(t, alone)).join('').replace(/^[。、！？]+/, '');
}
export const sayWord = e => spoken(`${e.w}=${e.id}`);

// Hash estable (cyrb53) para nombrar los archivos de audio
export function audioKey(text, voice = 'f') {
  const str = voice + '|' + text;
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
// Personajes con voz masculina en los diálogos
export const MALE = new Set(['男の人', 'ケン', 'はると', 'ルイス', '田中', 'お父さん', '父', '兄', '弟', '店員', 'おじいさん']);
export const voiceOf = who => MALE.has(who) ? 'm' : 'f';
// Las palabras sueltas usan siempre la voz principal; las oraciones se reparten entre las dos
// voces (escuchar a varios hablantes entrena mejor el oído). Cada lectura tiene un solo narrador.
const parity = str => parseInt(audioKey(str, 'v').slice(-1), 36) % 2 ? 'm' : 'f';
export const isSentence = say => /[。？！、]/.test(say) || say.length >= 10;
export const autoVoice = say => isSentence(say) ? parity(say) : 'f';
export const readingVoice = id => parity(id);

// Conversión básica romaji → hiragana (para responder sin teclado japonés)
const RK = { kya:'きゃ',kyu:'きゅ',kyo:'きょ',sha:'しゃ',shu:'しゅ',sho:'しょ',cha:'ちゃ',chu:'ちゅ',cho:'ちょ',nya:'にゃ',nyu:'にゅ',nyo:'にょ',hya:'ひゃ',hyu:'ひゅ',hyo:'ひょ',mya:'みゃ',myu:'みゅ',myo:'みょ',rya:'りゃ',ryu:'りゅ',ryo:'りょ',gya:'ぎゃ',gyu:'ぎゅ',gyo:'ぎょ',ja:'じゃ',ju:'じゅ',jo:'じょ',bya:'びゃ',byu:'びゅ',byo:'びょ',pya:'ぴゃ',pyu:'ぴゅ',pyo:'ぴょ',shi:'し',chi:'ち',tsu:'つ',
  ka:'か',ki:'き',ku:'く',ke:'け',ko:'こ',sa:'さ',si:'し',su:'す',se:'せ',so:'そ',ta:'た',ti:'ち',tu:'つ',te:'て',to:'と',na:'な',ni:'に',nu:'ぬ',ne:'ね',no:'の',ha:'は',hi:'ひ',fu:'ふ',hu:'ふ',he:'へ',ho:'ほ',ma:'ま',mi:'み',mu:'む',me:'め',mo:'も',ya:'や',yu:'ゆ',yo:'よ',ra:'ら',ri:'り',ru:'る',re:'れ',ro:'ろ',wa:'わ',wo:'を',ga:'が',gi:'ぎ',gu:'ぐ',ge:'げ',go:'ご',za:'ざ',ji:'じ',zi:'じ',zu:'ず',ze:'ぜ',zo:'ぞ',da:'だ',de:'で',do:'ど',ba:'ば',bi:'び',bu:'ぶ',be:'べ',bo:'ぼ',pa:'ぱ',pi:'ぴ',pu:'ぷ',pe:'ぺ',po:'ぽ',a:'あ',i:'い',u:'う',e:'え',o:'お' };
export function romajiToHira(s) {
  s = s.toLowerCase();
  let out = '';
  for (let i = 0; i < s.length;) {
    if (s[i] === s[i + 1] && /[bcdfghjkmprstwz]/.test(s[i])) { out += 'っ'; i++; continue; }
    if (s[i] === 'n' && (s[i + 1] === "'" || !/[aiueoy]/.test(s[i + 1] || ''))) { out += 'ん'; i += s[i + 1] === "'" ? 2 : 1; continue; }
    let m = false;
    for (const L of [3, 2, 1]) { const k = s.slice(i, i + L); if (RK[k]) { out += RK[k]; i += L; m = true; break; } }
    if (!m) { if (s[i] === '-') out += 'ー'; else out += s[i]; i++; }
  }
  return out;
}

// ───── Corrección de respuestas escritas en japonés ─────
// Acepta kana, kanji o romaji (se convierte a hiragana), las grafías equivalentes de una vocal larga
// (こうひい / こーひー / koohii), は/わ, へ/え, を/お en partículas, y espacios y puntuación.
// La duración sí cuenta: こひ no es コーヒー (おばさん ≠ おばあさん).
const SMALL_V = { 'ゃ': 'a', 'ゅ': 'u', 'ょ': 'o', 'ぁ': 'a', 'ぃ': 'i', 'ぅ': 'u', 'ぇ': 'e', 'ぉ': 'o' };
const VOWEL_OF = ch => { if (SMALL_V[ch]) return SMALL_V[ch]; const r = toRomaji(ch); return /[aiueo]$/.test(r) ? r.slice(-1) : ''; };
const strip = s => s.replace(/[\s。、．，！？!?.,「」『』…・]/g, '');
const clean = s => toHira(strip(s)).replace(/を/g, 'お');
// Forma normalizada: distingue vocales largas, pero acepta las grafías equivalentes (ー = vocal, おう = おお, えい = ええ)
const VKANA = { a: 'あ', i: 'い', u: 'う', e: 'え', o: 'お' };
export function strictKana(s) {
  let out = '', prev = '';
  for (let ch of clean(s)) {
    if (ch === 'ー' && prev) ch = VKANA[prev];
    else if (ch === 'う' && prev === 'o') ch = 'お';
    else if (ch === 'い' && prev === 'e') ch = 'え';
    out += ch; prev = VOWEL_OF(ch) || prev;
  }
  return out;
}
export function toKanaInput(v) {
  return v.replace(/[a-zA-Z'\-]+/g, m => romajiToHira(m));
}
const PRON = { 'は': 'わ', 'へ': 'え', 'を': 'お' };
// Todas las formas aceptables (normalizadas) de un texto tokenizado
export function answerForms(text, norm = strictKana, cap = 4096) {
  const toks = tokenize(text).filter(t => !t.punct && !t.blank);
  let forms = [''];
  for (const t of toks) {
    const kana = t.reading || t.surface;
    const opts = new Set([t.surface, kana]);
    // la misma palabra con kanji: la del diccionario (たべます → 食べます) y las de KANJI_ALT (おもしろくない → 面白くない)
    if (t.entry) for (const w of [t.entry.w, ...(KANJI_ALT[t.entry.id] || '').split(' ')]) opts.add(kanjiSurface(kana, t.entry, w) || kana);
    if (t.entry?.pos === 'prt' && PRON[t.surface]) opts.add(PRON[t.surface]);
    if (t.entry?.pos === 'exp' && t.surface.endsWith('は')) opts.add(t.surface.slice(0, -1) + 'わ');   // こんにちは
    const next = [];
    for (const f of forms) for (const o of opts) next.push(f + o);
    forms = next.length > cap ? next.slice(0, cap) : next;
  }
  return new Set(forms.map(norm));
}
// 'exact' si coincide, false si no
export function checkAnswer(input, texts) {
  const kana = strictKana(toKanaInput(input));
  return !!kana && [].concat(texts).some(t => answerForms(t).has(kana)) && 'exact';
}
export const answerMatches = (input, texts) => !!checkAnswer(input, texts);

// ───── Respuesta libre (paso 'answer') ─────
// Formas en kana que puede tomar una palabra: base y conjugaciones de nivel N5
const A_ROW = { う: 'わ', く: 'か', ぐ: 'が', す: 'さ', つ: 'た', ぬ: 'な', ぶ: 'ば', む: 'ま', る: 'ら' };
const TE = { う: 'って', つ: 'って', る: 'って', む: 'んで', ぶ: 'んで', ぬ: 'んで', く: 'いて', ぐ: 'いで', す: 'して' };
function kanaForms(e) {
  const r = e.r;
  if (e.pos === 'adj-i') {
    const s = r === 'いい' ? 'よ' : r.slice(0, -1);
    return [r, ...['く', 'くない', 'かった', 'くなかった', 'くて', 'くなくて'].map(x => s + x)];
  }
  let i, a, te;
  if (e.pos === 'v1') i = a = r.slice(0, -1), te = i + 'て';
  else if (e.pos === 'v5' && I_ROW[r.at(-1)]) {
    const s = r.slice(0, -1), u = r.at(-1);
    i = s + I_ROW[u]; a = r === 'ある' ? '' : s + A_ROW[u]; te = s + (r.endsWith('いく') ? 'って' : TE[u]);
  } else if (e.pos === 'v3' && r.endsWith('する')) i = a = r.slice(0, -2) + 'し', te = i + 'て';
  else if (e.pos === 'v3' && r.endsWith('くる')) i = r.slice(0, -2) + 'き', a = r.slice(0, -2) + 'こ', te = i + 'て';
  else return [r];
  const ta = te.replace(/て$/, 'た').replace(/で$/, 'だ');
  return [r, i, te, ta, ta + 'り',
    ...['ます', 'ません', 'ました', 'ませんでした', 'ましょう', 'ませんか', 'たい', 'たくない', 'たかった', 'たくなかった'].map(x => i + x),
    ...(a ? ['ない', 'なかった', 'なくて', 'なくても', 'なければ', 'ないで'].map(x => a + x) : [])];
}
let WORDS = null;   // todas las formas (normalizadas) de las palabras del diccionario
function knownWords() {
  if (WORDS) return WORDS;
  WORDS = new Set();
  for (const e of Object.values(ENTRIES)) for (const k of kanaForms(e)) {
    WORDS.add(strictKana(k));
    for (const w of [e.w, ...(KANJI_ALT[e.id] || '').split(' ')].filter(Boolean)) {
      const ks = e.w === '来る' ? '来' + k.slice(1) : kanjiSurface(k, e, w);
      if (ks) WORDS.add(strictKana(ks));
    }
    if (e.pos === 'prt' && PRON[e.w]) WORDS.add(PRON[e.w]);
  }
  return WORDS;
}
// ¿Se puede partir s en palabras? Se aceptan también katakana (nombres, préstamos), cifras y puntuación.
// Devuelve '' si se puede, o el trozo que no se reconoce.
function unknownPart(s, extra) {
  const W = knownWords(), ok = [true], n = s.length;
  const free = /^([ァ-ヶー]+|[0-9０-９]+|[\s。、．，！？!?.,「」『』…・]+)$/;
  for (let i = 0; i < n; i++) if (ok[i]) for (let j = i + 1; j <= Math.min(n, i + 12); j++) {
    const span = s.slice(i, j), k = strictKana(span);
    if (free.test(span) || W.has(k) || extra.has(k)) ok[j] = true;
  }
  if (ok[n]) return '';
  let last = 0; for (let i = 0; i <= n; i++) if (ok[i]) last = i;
  return s.slice(last).replace(/^[\s。、！？]+/, '').slice(0, 6);
}
const YES = /^(はい|うん|ええ)/, NO = /^(いいえ|ううん|いや)/;
const NEG = /ない|なかった|ません|じゃ|だめ|いけ/;
// shortcut: «いいえ + repetir la pregunta» solo se detecta si se repite tal cual su final; ampliar si aparecen casos
export function checkFree(input, pat, question, models = []) {
  // romaji que no forma palabras conocidas = nombre o préstamo: se pasa a katakana
  const raw = input.replace(/[a-zA-Z'\-]+/g, m => { const h = romajiToHira(m); return unknownPart(h, new Set()) ? toKata(h) : h; });
  const forms = new Set([].concat(pat).flatMap(p => [...answerForms(p)]));
  const cuts = [...Array(raw.length).keys()].filter(i => forms.has(strictKana(raw.slice(i))));
  if (!cuts.length) return { ok: false };
  // toda la respuesta debe ser palabras: las del diccionario y las de la pregunta, el patrón y las respuestas modelo
  const extra = new Set([question, ...[].concat(pat), ...models].flatMap(t => tokenize(t).flatMap(tk => [...answerForms(tk.raw)])));
  const bad = unknownPart(raw, extra);
  if (bad) return { ok: false, note: `No reconozco «${bad}» como palabra.` };
  const q = tokenize(question).filter(t => !t.punct && t.surface !== 'か');
  if (NEG.test(q.map(t => t.surface).join(''))) return { ok: true };   // preguntas negativas (〜ませんか): はい/いいえ se usan al revés
  const a = clean(raw), rest = strictKana(a.replace(YES, '').replace(NO, ''));
  if (YES.test(a) && NEG.test(a)) return { ok: false, note: `Empiezas diciendo que sí (${a.match(YES)[0]}), pero lo que sigue está en negativo.` };
  const qForms = answerForms(q.map(t => t.raw).join(' '));
  if (NO.test(a) && rest && [...qForms].some(f => f.endsWith(rest))) return { ok: false, note: `Empiezas diciendo que no (${a.match(NO)[0]}), pero lo que sigue está en afirmativo.` };
  return { ok: true };
}

// Error pequeño: qué parte de lo escrito no calzó con la forma aceptada más parecida.
// → { segs: [[texto, malo]], tips: [frases] }, o null si coincide o si el error es grande
const SMALL = 'ぁぃぅぇぉっゃゅょ';
const base = c => c.normalize('NFD')[0];
const lev = (a, b) => {
  const m = [Array.from({ length: b.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= a.length; i++) {
    m[i] = [i];
    for (let j = 1; j <= b.length; j++) m[i][j] = Math.min(m[i - 1][j] + 1, m[i][j - 1] + 1, m[i - 1][j - 1] + (a[i - 1] !== b[j - 1]));
  }
  return m;
};
function subTip(a, b) {
  const x = toHira(a), y = toHira(b);
  if (x === y) return '';   // misma letra, distinta vocal larga alrededor: basta con el rojo
  if (base(x) === base(y)) return `Revisa el dakuten (゛゜): «${a}» debería ser «${b}».`;
  if (Math.abs(x.charCodeAt(0) - y.charCodeAt(0)) === 1 && (SMALL.includes(x) || SMALL.includes(y))) return `Revisa el tamaño: «${a}» debería ser «${b}».`;
  return `«${a}» debería ser «${b}».`;
}
export function answerDiff(input, texts) {
  // strictKana cambia cada carácter por otro sin quitar ninguno: se compara normalizado y se muestra lo escrito
  const u = [...strip(toKanaInput(input))], su = [...strictKana(u.join(''))];
  let best = null;
  for (const t of [].concat(texts)) for (const raw of answerForms(t, strip)) {
    const sf = [...strictKana(raw)];
    if (Math.abs(sf.length - su.length) > 3) continue;
    const m = lev(su, sf), d = m[su.length][sf.length];
    if (!best || d < best.d) best = { d, m, f: [...raw], sf };
  }
  if (!best || !best.d || best.sf.length < 2 || best.d > Math.max(1, Math.min(3, best.sf.length / 3 | 0))) return null;
  const { m, f, sf } = best, segs = [], tips = [];
  for (let i = su.length, j = sf.length; i || j;) {
    if (i && j && su[i - 1] === sf[j - 1]) { segs.unshift([u[--i], false]); j--; }
    else if (i && j && m[i][j] === m[i - 1][j - 1] + 1) { i--; j--; segs.unshift([u[i], true]); tips.unshift(subTip(u[i], f[j])); }
    else if (i && m[i][j] === m[i - 1][j] + 1) { i--; segs.unshift([u[i], true]); tips.unshift(`Sobra «${u[i]}».`); }
    else { j--; segs.unshift([BLANK, true]); tips.unshift(SMALL.includes(f[j]) ? `Te faltó la «${f[j]}» pequeña.` : `Te faltó «${f[j]}».`); }
  }
  return { segs, tips };
}

// Clave de palabra para seguimiento (los nombres propios y la puntuación no cuentan)
export function wordKey(tok) {
  if (!tok || tok.punct || tok.blank || !tok.entry) return null;
  return tok.entry.id;
}
