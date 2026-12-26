(window.TiraScenes ||= []).push({
  id: "birch",
  title: "A recursion that grows like a tree",
  alt: "A young birch stands on snow in the low light of a misty morning, or in moonlight in the dark theme, and it is the tree of all calls of a recursive function. The function looks for the smallest number of coins with the sum 8, and the coins have the values 1, 4 and 5. At first there is only the trunk with the number 8 and three buds. Then the trunk gets three branches with the numbers 7, 4 and 3. After that the whole tree grows branch by branch, in the order of the calls, until there are 35 branches. The 11 calls for the sum 0 are twigs with a tuft of leaves. Then the four branches for the sum 3 glow, and all four look the same. In the next step the branches of all repeated calls go back into their buds, and the wind takes their leaves. In the end a single stem is left, with the nine sums from 8 down to 0 on it.",
  steps: [
    { say: "We want to pay the sum 8 with as few coins as possible, and there are coins with the values 1, 4 and 5. The first call of the function is the trunk.", hold: 8 },
    { say: "The last coin is a 1, a 4 or a 5, so the function calls itself for the sums 7, 4 and 3. The trunk gets three branches.", hold: 7 },
    { say: "Each of these calls does the same, and a branch ends when the sum is 0. That's a leaf.", hold: 8 },
    { say: "Now look at the branches for the sum 3. There are four of them, they're all the same, and the function has grown each one from the beginning.", hold: 7.5 },
    { say: "So we write down every result that we know. When a sum comes up again, we just look it up, and the whole branch doesn't have to grow.", hold: 8 },
    { say: "What's left is a single stem, because each sum is worked out only once.", hold: 6 },
  ],
});
