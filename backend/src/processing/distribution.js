const BIN_COUNT = 8;

export function distribution(partitions, rowCount) {
  let min = Infinity;
  let max = -Infinity;
  let count = 0;
  for (const { entries } of partitions) {
    for (const value of entries) {
      min = Math.min(min, value);
      max = Math.max(max, value);
      count++;
    }
  }
  if (count === 0) {
    return { count, missing: rowCount, min: null, max: null, mean: null, bins: [] };
  }

  // Scale before subtracting to keep the range finite for very large values.
  const scale = Math.max(Math.abs(min), Math.abs(max)) || 1;
  const start = min / scale;
  const width = (max / scale - start) / BIN_COUNT;
  const bins = width === 0
    ? [{ lower: min, upper: max, count }]
    : Array.from({ length: BIN_COUNT }, (_, i) => ({
      lower: i === 0 ? min : (start + i * width) * scale,
      upper: i === BIN_COUNT - 1 ? max : (start + (i + 1) * width) * scale,
      count: 0,
    }));
  let values_processed = 0;
  let mean = 0;
  for (const { entries } of partitions) {
    for (const value of entries) {
      const scaled_value = value / scale;
      mean += (scaled_value - mean) / ++values_processed;
      if (width > 0) {
        // The maximum can sit exactly on the last bin's upper boundary.
        const bin_index = Math.max(0, Math.min(BIN_COUNT - 1, Math.floor((scaled_value - start) / width)));
        bins[bin_index].count++;
      }
    }
  }
  return { count, missing: rowCount - count, min, max, mean: mean * scale, bins };
}
