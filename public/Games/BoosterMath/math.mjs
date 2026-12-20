import { problemLimit } from './jobs.mjs';
import { modes, levels } from './catalog.mjs';
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
export function fraction(n, d) {
  const g = gcd(n, d);
  return d === g ? String(n / g) : n / g + '/' + d / g;
}
export const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];
// Preserve the winning index. Saved rounds replay the player's original button presses.
export function placeValueChoices(options, answer, random) {
  const tens=Math.floor(answer/10);
  let alternatives;
  if(tens>=3){
    // Vary the correct answer's position in a window of nearby tens.
    const below=random(Math.min(3,tens-1)+1);
    alternatives=Array.from({length:4},(_,i)=>answer+10*(i-below)).filter(n=>n!==answer);
    if(answer>=100 && random(2))alternatives[2]=answer+(answer>=200 && random(2)?-100:100);
  }else{
    // Two pairs avoid revealing the correct ones digit on smaller problems.
    const step=tens && random(2)?-10:10;
    const unit=answer%10;
    const neighbor=answer+(unit===9 || (unit>0 && random(2))?-1:1);
    alternatives=[answer+step,neighbor,neighbor+step];
  }
  for(let i=2;i>0;i--){
    const j=random(i+1);
    [alternatives[i],alternatives[j]]=[alternatives[j],alternatives[i]];
  }
  return options.map(n=>n===answer?answer:alternatives.pop());
}

export function currentQuestion(round) {
  return question(round.mode, round.depth, round.seed, round.warmup === true, round.job, round.tried);
}
export function question(mode, depth, seed, warmup = false, job, tried) {
  if (!Object.hasOwn(modes, mode) || !levels[depth] || !Number.isInteger(seed))
    throw Error('Invalid lesson');
  let word = seed >>> 0;
  const rand = (min, max) => {
    word = (Math.imul(1664525, word) + 1013904223) >>> 0;
    return min + Math.floor((word / 4294967296) * (max - min + 1));
  };
  const gentle = depth === 0 && warmup;
  const cap = job && problemLimit(job);
  const limit = cap || (gentle ? 5 : [10, 20, 50, 100, 250][depth]),
    table = cap || (gentle ? 2 : [3, 5, 10, 12, 20][depth]);
  const ops = ['add', 'sub', 'mul', 'div'];
  const kind =
    mode === 'mixed'
      ? depth >= 3 && rand(0, 2) === 0
        ? 'multi'
        : ops[rand(0, gentle ? 1 : 3)]
      : mode;
  let a = rand(1, limit - 1),
    b = rand(1, limit - a),
    value,
    expression,
    hint,
    explanation,
    model = [],
    den = 1;
  if (job && (kind === 'add' || kind === 'sub')) {
    const total = rand(Math.ceil(limit / 2), limit);
    const minimum = total > 5 ? 1 : 0;
    a = kind === 'add' ? rand(minimum, total - minimum) : total;
    b = total - a;
  }
  switch (kind) {
    case 'add':
      value = a + b;
      expression = a + ' + ' + b;
      hint = 'Start at ' + a + ' and count forward ' + b + '.';
      model = [a, b];
      break;
    case 'sub':
      b = rand(job && a > 5 ? 1 : 0, a);
      value = a - b;
      expression = a + ' − ' + b;
      hint = 'Start at ' + a + ' and take away ' + b + '.';
      model = [a, -b];
      break;
    case 'mul':
      a = rand(job && table > 3 ? 2 : 1, table);
      b = rand(job ? Math.ceil(table / 2) : 1, table);
      value = a * b;
      expression = a + ' × ' + b;
      hint = 'Make ' + a + ' equal groups of ' + b + '.';
      model = Array(a).fill(b);
      break;
    case 'div':
      b = rand(job ? 2 : 1, table);
      value = rand(job ? Math.ceil(table / 2) : 1, table);
      a = b * value;
      expression = a + ' ÷ ' + b;
      hint = 'Share ' + a + ' pieces equally among ' + b + ' groups.';
      model = Array(b).fill(value);
      break;
    case 'pattern': {
      b = rand(1, table);
      a = rand(0, table);
      const seq = Array.from({ length: 4 }, (_, i) => a + i * b);
      value = a + 4 * b;
      expression = seq.join(', ') + ', ?';
      hint = 'Compare two neighboring numbers.';
      explanation =
        'Each step adds ' +
        b +
        '. Add ' +
        b +
        ' to ' +
        seq[3] +
        ' to get ' +
        value +
        '.';
      model = seq;
      break;
    }
    case 'missing':
      value = b;
      expression = a + ' + □ = ' + (a + b);
      hint = 'Count up from ' + a + ' to ' + (a + b) + '.';
      explanation =
        'Subtract ' + a + ' from ' + (a + b) + ' to find ' + b + '.';
      model = [a, a + b];
      break;
    case 'fraction': {
      const unit = rand(2, [3, 4, 6, 8, 12][depth]);
      den = unit;
      a = rand(1, den - 1);
      b = rand(1, den - a);
      value = a + b;
      if (depth === 0) {
        value = a;
        expression = 'What fraction is shaded?';
        hint = 'Count the lit pieces, then all equal pieces.';
        model = [a, den];
      } else if (depth >= 3) {
        den = unit * 2;
        value = 2 * a + b;
        expression = a + '/' + unit + ' + ' + b + '/' + den;
        hint = 'Rewrite the first fraction in ' + den + 'ths.';
        model = [2 * a, b, den];
      } else {
        expression = a + '/' + den + ' + ' + b + '/' + den;
        hint = 'Add the shaded pieces. The pieces stay the same size.';
        model = [a, b, den];
      }
      explanation =
        (depth === 0
          ? a + ' of ' + den + ' equal pieces are shaded.'
          : value + ' pieces of size 1/' + den + ' make the sum.') +
        ' That is ' +
        fraction(value, den) +
        '.';
      break;
    }
    case 'multi':
      a = rand(2, table);
      b = rand(2, table);
      {
        const c = rand(1, limit);
        value = a * b + c;
        expression = a + ' × ' + b + ' + ' + c;
        hint = 'Multiply before adding.';
        explanation =
          a +
          ' × ' +
          b +
          ' = ' +
          a * b +
          '. Add ' +
          c +
          ' to get ' +
          value +
          '.';
        model = [a, b, c];
      }
      break;
  }
  const format = (n) => fraction(n, den),
    answer = format(value);
  const choices = new Set([answer]);
  let offset = 1;
  while (choices.size < 4) {
    if (value - offset >= 0) choices.add(format(value - offset));
    if (choices.size < 4) choices.add(format(value + offset));
    offset++;
  }
  const options = [...choices];
  for (let i = 3; i > 0; i--) {
    const j = rand(0, i);
    [options[i], options[j]] = [options[j], options[i]];
  }
  // A pre-update wrong answer must remain valid until this question advances.
  const choicesToShow = den===1 && (value>=10 || /\d{2}/.test(expression))
    ? placeValueChoices(options.map(Number),value,n=>rand(0,n-1)).map(String)
    : options;
  return {
    id: [mode, depth, seed].join('-'),
    seed,
    mode,
    depth,
    kind,
    expression,
    answer,
    options: Array.isArray(tried) && tried.some(v=>!choicesToShow.includes(v)) ? options : choicesToShow,
    hint,
    model,
    explanation: explanation ?? hint + ' ' + expression + ' = ' + answer + '.',
  };
}
