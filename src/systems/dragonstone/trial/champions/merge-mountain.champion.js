export default function mergeIntervals(intervals) {
  var sorted = [];
  for (var i = 0; i < intervals.length; i++) {
    sorted.push([intervals[i][0], intervals[i][1]]);
  }
  sorted.sort(function (a, b) {
    if (a[0] < b[0]) return -1;
    if (a[0] > b[0]) return 1;
    return 0;
  });

  var result = [];
  for (var j = 0; j < sorted.length; j++) {
    var current = sorted[j];
    if (result.length === 0) {
      result.push(current);
      continue;
    }
    var previous = result[result.length - 1];
    if (current[0] <= previous[1]) {
      if (current[1] > previous[1]) {
        previous[1] = current[1];
      }
    } else {
      result.push(current);
    }
  }
  return result;
}
