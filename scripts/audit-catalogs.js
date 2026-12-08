const { spawnSync } = require('node:child_process');
const path = require('node:path');

const audits = [
  ['audit-campaign-draft.js'], ['audit-abilities.js', '--check'], ['audit-pokemon-learnsets.js'],
  ...['p1', 'p4', 'p5', 'p6', 'p7', 'p8'].map(phase => [`audit-${phase}.js`]),
  ['audit-roadmap-completion.js']
];

for (const [script, ...args] of audits) {
  process.stdout.write(`\n${script}\n`);
  const result = spawnSync(process.execPath, [path.join(__dirname, script), ...args], { stdio: 'inherit' });
  if (result.error) console.error(result.error);
  if (result.status !== 0) process.exitCode = 1;
}
