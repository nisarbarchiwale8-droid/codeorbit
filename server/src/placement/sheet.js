// The DSA sheet: classic interview problems grouped by topic, easiest first within a topic. Problems link to
// their pages on LeetCode (we do not copy problem statements); CodeOrbit tracks what the student has solved
// and links each topic to the Visualiser or Learning Mode where they help.

const lc = (slug) => `https://leetcode.com/problems/${slug}/`;
const p = (slug, title) => ({ id: slug, title, url: lc(slug) });

export const DSA_SHEET = [
  { id: 'arrays', title: 'Arrays & hashing', learn: null, problems: [
    p('two-sum', 'Two Sum'), p('contains-duplicate', 'Contains Duplicate'), p('best-time-to-buy-and-sell-stock', 'Best Time to Buy and Sell Stock'),
    p('move-zeroes', 'Move Zeroes'), p('maximum-subarray', 'Maximum Subarray'), p('product-of-array-except-self', 'Product of Array Except Self'), p('top-k-frequent-elements', 'Top K Frequent Elements')
  ] },
  { id: 'strings', title: 'Strings', learn: null, problems: [
    p('valid-palindrome', 'Valid Palindrome'), p('valid-anagram', 'Valid Anagram'), p('longest-common-prefix', 'Longest Common Prefix'),
    p('reverse-words-in-a-string', 'Reverse Words in a String'), p('longest-substring-without-repeating-characters', 'Longest Substring Without Repeating Characters')
  ] },
  { id: 'two-pointers', title: 'Two pointers & sliding window', learn: null, problems: [
    p('container-with-most-water', 'Container With Most Water'), p('3sum', '3Sum'), p('minimum-size-subarray-sum', 'Minimum Size Subarray Sum')
  ] },
  { id: 'stacks', title: 'Stacks & queues', learn: { to: '/learn/visualize', label: 'See stacks and queues move' }, problems: [
    p('valid-parentheses', 'Valid Parentheses'), p('implement-queue-using-stacks', 'Implement Queue using Stacks'), p('min-stack', 'Min Stack'), p('daily-temperatures', 'Daily Temperatures')
  ] },
  { id: 'binary-search', title: 'Binary search', learn: { to: '/learn/visualize', label: 'Watch binary search step by step' }, problems: [
    p('binary-search', 'Binary Search'), p('search-insert-position', 'Search Insert Position'),
    p('find-minimum-in-rotated-sorted-array', 'Find Minimum in Rotated Sorted Array'), p('search-in-rotated-sorted-array', 'Search in Rotated Sorted Array')
  ] },
  { id: 'linked-lists', title: 'Linked lists', learn: null, problems: [
    p('reverse-linked-list', 'Reverse Linked List'), p('merge-two-sorted-lists', 'Merge Two Sorted Lists'), p('middle-of-the-linked-list', 'Middle of the Linked List'),
    p('linked-list-cycle', 'Linked List Cycle'), p('remove-nth-node-from-end-of-list', 'Remove Nth Node From End of List')
  ] },
  { id: 'trees', title: 'Trees', learn: { to: '/learn/visualize', label: 'Build a binary search tree' }, problems: [
    p('maximum-depth-of-binary-tree', 'Maximum Depth of Binary Tree'), p('invert-binary-tree', 'Invert Binary Tree'),
    p('binary-tree-level-order-traversal', 'Binary Tree Level Order Traversal'), p('validate-binary-search-tree', 'Validate Binary Search Tree'),
    p('lowest-common-ancestor-of-a-binary-search-tree', 'Lowest Common Ancestor of a BST')
  ] },
  { id: 'graphs', title: 'Graphs', learn: null, problems: [
    p('flood-fill', 'Flood Fill'), p('number-of-islands', 'Number of Islands'), p('clone-graph', 'Clone Graph'), p('course-schedule', 'Course Schedule')
  ] },
  { id: 'recursion', title: 'Recursion & backtracking', learn: null, problems: [
    p('subsets', 'Subsets'), p('permutations', 'Permutations'), p('combination-sum', 'Combination Sum')
  ] },
  { id: 'dp', title: 'Dynamic programming', learn: null, problems: [
    p('climbing-stairs', 'Climbing Stairs'), p('house-robber', 'House Robber'), p('unique-paths', 'Unique Paths'),
    p('coin-change', 'Coin Change'), p('longest-increasing-subsequence', 'Longest Increasing Subsequence')
  ] },
  { id: 'sorting', title: 'Sorting & heaps', learn: { to: '/learn/visualize', label: 'Watch sorting algorithms' }, problems: [
    p('merge-intervals', 'Merge Intervals'), p('kth-largest-element-in-an-array', 'Kth Largest Element in an Array')
  ] }
];

export const DSA_IDS = new Set(DSA_SHEET.flatMap((t) => t.problems.map((x) => x.id)));
