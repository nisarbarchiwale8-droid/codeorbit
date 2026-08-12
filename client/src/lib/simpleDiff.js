// Naive line diff for display only — finds the common prefix/suffix and shows
// the differing middle. Not a real diff algorithm (no LCS); good enough to show
// an AI-proposed change at a glance, not meant for merging.
export function simpleDiff(before, after) {
  const beforeLines = (before ?? '').split('\n');
  const afterLines = (after ?? '').split('\n');

  let prefixLen = 0;
  while (
    prefixLen < beforeLines.length && prefixLen < afterLines.length &&
    beforeLines[prefixLen] === afterLines[prefixLen]
  ) prefixLen++;

  let suffixLen = 0;
  while (
    suffixLen < beforeLines.length - prefixLen && suffixLen < afterLines.length - prefixLen &&
    beforeLines[beforeLines.length - 1 - suffixLen] === afterLines[afterLines.length - 1 - suffixLen]
  ) suffixLen++;

  return {
    removed: beforeLines.slice(prefixLen, beforeLines.length - suffixLen),
    added: afterLines.slice(prefixLen, afterLines.length - suffixLen)
  };
}
