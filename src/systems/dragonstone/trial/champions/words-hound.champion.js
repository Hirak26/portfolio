export default function topWords(text, k) {
  var words = [];
  var counts = [];
  var lower = text.toLowerCase();
  var current = '';
  for (var i = 0; i <= lower.length; i++) {
    var c = i < lower.length ? lower[i] : ' ';
    if (c >= 'a' && c <= 'z') {
      current += c;
      continue;
    }
    if (current !== '') {
      var at = words.indexOf(current);
      if (at === -1) {
        words.push(current);
        counts.push(1);
      } else {
        counts[at]++;
      }
      current = '';
    }
  }

  var result = [];
  while (result.length < k && words.length > 0) {
    var best = 0;
    for (var j = 1; j < words.length; j++) {
      if (counts[j] > counts[best]) best = j;
      else if (counts[j] === counts[best] && words[j] < words[best]) best = j;
    }
    result.push([words[best], counts[best]]);
    words.splice(best, 1);
    counts.splice(best, 1);
  }
  return result;
}
