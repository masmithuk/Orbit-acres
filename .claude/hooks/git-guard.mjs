// PreToolUse Bash hook: blocks destructive git commands. Exit 2 = block (stderr is shown to Claude).
let input = '';
process.stdin.on('data', (c) => (input += c));
process.stdin.on('end', () => {
  let cmd = '';
  try {
    cmd = JSON.parse(input).tool_input?.command ?? '';
  } catch {
    process.exit(0);
  }
  const rules = [
    [/\bgit\s+push\b[^;&|\n]*(\s--force(-with-lease)?\b|\s-[a-zA-Z]*f[a-zA-Z]*\b|\s\+\S)/, 'git push --force'],
    [/\bgit\s+reset\b[^;&|\n]*--hard\b/, 'git reset --hard'],
    [/\bgit\s+clean\b/, 'git clean'],
    [/\bgit\s+branch\b[^;&|\n]*\s-D\b/, 'git branch -D'],
  ];
  for (const [re, label] of rules) {
    if (re.test(cmd)) {
      console.error(`BLOCKED: ${label} is not allowed in this repo. Ask the user if it is really needed.`);
      process.exit(2);
    }
  }
  process.exit(0);
});
